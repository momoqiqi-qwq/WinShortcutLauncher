//! GitHub Contents API backup for the launcher configuration.
//!
//! The PAT never crosses the frontend boundary. On Windows it is protected with DPAPI and
//! stored beside the other application settings as `github-token.dpapi`.

use base64::{engine::general_purpose, Engine as _};
use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{env, fs, path::PathBuf, time::{SystemTime, UNIX_EPOCH}};
use tauri::{AppHandle, Manager};

const TOKEN_FILE: &str = "github-token.dpapi";
const API_ROOT: &str = "https://api.github.com";
const USER_AGENT: &str = "Yue-launcher-github-backup";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubBackupStatus {
  pub connected: bool,
  pub repository: String,
  pub branch: String,
  pub device_name: String,
  pub token_stored: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubBackupEntry {
  pub name: String,
  pub path: String,
  pub sha: String,
  pub size: u64,
  pub download_url: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubBackupInput {
  pub repository: String,
  pub branch: Option<String>,
  pub device_name: Option<String>,
  pub token: Option<String>,
  pub config: String,
}

fn config_dir(app: &AppHandle) -> Result<PathBuf, String> {
  let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
  fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  Ok(dir)
}

fn token_path(app: &AppHandle) -> Result<PathBuf, String> {
  Ok(config_dir(app)?.join(TOKEN_FILE))
}

#[cfg(target_os = "windows")]
fn protect_token(token: &str) -> Result<Vec<u8>, String> {
  use windows_sys::Win32::{
    Foundation::LocalFree,
    Security::Cryptography::{CryptProtectData, CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN},
  };
  let bytes = token.as_bytes();
  let input = CRYPT_INTEGER_BLOB { cbData: bytes.len() as u32, pbData: bytes.as_ptr() as *mut u8 };
  let mut output = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
  let ok = unsafe { CryptProtectData(&input, std::ptr::null(), std::ptr::null(), std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output) };
  if ok == 0 || output.pbData.is_null() { return Err("Windows DPAPI 加密令牌失败".into()); }
  let result = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec() };
  unsafe { LocalFree(output.pbData as *mut core::ffi::c_void); }
  Ok(result)
}

#[cfg(not(target_os = "windows"))]
fn protect_token(token: &str) -> Result<Vec<u8>, String> { Ok(token.as_bytes().to_vec()) }

#[cfg(target_os = "windows")]
fn unprotect_token(data: &[u8]) -> Result<String, String> {
  use windows_sys::Win32::{
    Foundation::LocalFree,
    Security::Cryptography::{CryptUnprotectData, CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN},
  };
  let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
  let mut output = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
  let ok = unsafe { CryptUnprotectData(&input, std::ptr::null_mut(), std::ptr::null(), std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output) };
  if ok == 0 || output.pbData.is_null() { return Err("Windows DPAPI 解密令牌失败".into()); }
  let result = String::from_utf8(unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec() }).map_err(|_| "令牌不是有效 UTF-8".to_string());
  unsafe { LocalFree(output.pbData as *mut core::ffi::c_void); }
  result
}

#[cfg(not(target_os = "windows"))]
fn unprotect_token(data: &[u8]) -> Result<String, String> { String::from_utf8(data.to_vec()).map_err(|_| "令牌不是有效 UTF-8".into()) }

fn read_token(app: &AppHandle) -> Result<String, String> {
  let path = token_path(app)?;
  let bytes = fs::read(path).map_err(|_| "尚未保存 GitHub PAT".to_string())?;
  unprotect_token(&bytes)
}

fn save_token(app: &AppHandle, token: &str) -> Result<(), String> {
  let token = token.trim();
  if token.is_empty() { return Err("GitHub PAT 不能为空".into()); }
  fs::write(token_path(app)?, protect_token(token)?).map_err(|e| e.to_string())
}

fn default_device_name() -> String {
  env::var("COMPUTERNAME").ok().filter(|v| !v.trim().is_empty()).unwrap_or_else(|| "yue-launcher".into())
}

fn parse_repository(raw: &str) -> Result<(String, String, String), String> {
  let mut value = raw.trim().trim_end_matches('/').to_string();
  if let Some(rest) = value.strip_prefix("git@github.com:") { value = format!("https://github.com/{rest}"); }
  let url = reqwest::Url::parse(&value).map_err(|_| "仓库地址无效".to_string())?;
  if url.host_str() != Some("github.com") { return Err("仓库地址必须是 github.com".into()); }
  let mut parts = url.path_segments().ok_or_else(|| "仓库地址无效".to_string())?.filter(|p| !p.is_empty());
  let owner = parts.next().ok_or_else(|| "仓库地址缺少 owner".to_string())?;
  let repo = parts.next().ok_or_else(|| "仓库地址缺少 repo".to_string())?.trim_end_matches(".git");
  if parts.next().is_some() || owner.is_empty() || repo.is_empty() { return Err("仓库地址无效".into()); }
  Ok((owner.into(), repo.into(), format!("https://github.com/{owner}/{repo}.git")))
}

fn client(_token: &str) -> Result<reqwest::blocking::Client, String> {
  reqwest::blocking::Client::builder().timeout(std::time::Duration::from_secs(30)).build().map_err(|e| e.to_string())
}

fn request(client: &reqwest::blocking::Client, token: &str, method: reqwest::Method, url: &str) -> reqwest::blocking::RequestBuilder {
  client.request(method, url).bearer_auth(token).header(reqwest::header::USER_AGENT, USER_AGENT).header(reqwest::header::ACCEPT, "application/vnd.github+json").header("X-GitHub-Api-Version", "2022-11-28")
}

fn ensure_success(response: reqwest::blocking::Response, action: &str) -> Result<Value, String> {
  let status = response.status();
  let text = response.text().unwrap_or_default();
  if !status.is_success() { return Err(format!("{action}失败：HTTP {status}")); }
  serde_json::from_str(&text).map_err(|e| format!("{action}响应解析失败：{e}"))
}

fn encode_path_segment(value: &str) -> String {
  value.bytes().fold(String::new(), |mut output, byte| {
    if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
      output.push(byte as char);
    } else {
      output.push_str(&format!("%{byte:02X}"));
    }
    output
  })
}

fn encode_path(value: &str) -> String {
  value.split('/').map(encode_path_segment).collect::<Vec<_>>().join("/")
}

fn encode_query(value: &str) -> String { encode_path_segment(value) }

pub fn status(app: &AppHandle, repository: &str, branch: &str, device_name: &str) -> GithubBackupStatus {
  GithubBackupStatus { connected: !repository.trim().is_empty(), repository: repository.to_string(), branch: if branch.trim().is_empty() { "main".into() } else { branch.into() }, device_name: if device_name.trim().is_empty() { default_device_name() } else { device_name.into() }, token_stored: token_path(app).map(|p| p.is_file()).unwrap_or(false) }
}

#[tauri::command]
pub async fn github_backup_connect(app: AppHandle, input: GithubBackupInput) -> Result<GithubBackupStatus, String> {
  crate::blocking::offload(move || {
    let token = input.token.as_deref().map(str::trim).filter(|v| !v.is_empty()).map(str::to_string).unwrap_or(read_token(&app)?);
    let (owner, repo, canonical) = parse_repository(&input.repository)?;
    let branch = input.branch.as_deref().unwrap_or("main").trim().to_string();
    let device = input.device_name.as_deref().unwrap_or("").trim().to_string();
    let http = client(&token)?;
    let url = format!("{API_ROOT}/repos/{owner}/{repo}");
    let payload = ensure_success(request(&http, &token, reqwest::Method::GET, &url).send().map_err(|e| e.to_string())?, "连接 GitHub 仓库")?;
    let default_branch = payload.get("default_branch").and_then(Value::as_str).unwrap_or("main");
    save_token(&app, &token)?;
    Ok(status(&app, &canonical, if branch.is_empty() { default_branch } else { &branch }, &device))
  }).await
}

#[tauri::command]
pub async fn github_backup_create_repository(app: AppHandle, token: String, app_name: Option<String>) -> Result<GithubBackupStatus, String> {
  crate::blocking::offload(move || {
    let token = token.trim().to_string();
    if token.is_empty() { return Err("GitHub PAT 不能为空".into()); }
    let suffix = app_name.unwrap_or_else(|| "YueLauncher".into()).chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').collect::<String>();
    let repo_name = format!("Backup-{}", if suffix.is_empty() { "YueLauncher" } else { &suffix });
    let http = client(&token)?;
    let body = serde_json::to_vec(&json!({ "name": repo_name, "private": true, "description": "Private Yue launcher configuration backups" })).map_err(|e| e.to_string())?;
    let response = request(&http, &token, reqwest::Method::POST, &format!("{API_ROOT}/user/repos")).header(reqwest::header::CONTENT_TYPE, "application/json").body(body).send().map_err(|e| e.to_string())?;
    let payload = if response.status().is_success() {
      ensure_success(response, "创建 GitHub 私有仓库")?
    } else if response.status().as_u16() == 422 {
      // GitHub reports an existing same-name repository as a validation error. Reuse it instead
      // of creating a duplicate or silently switching to a public repository.
      let user = ensure_success(request(&http, &token, reqwest::Method::GET, &format!("{API_ROOT}/user")).send().map_err(|e| e.to_string())?, "读取 GitHub 用户")?;
      let login = user.get("login").and_then(Value::as_str).ok_or_else(|| "GitHub 未返回用户名称".to_string())?;
      ensure_success(request(&http, &token, reqwest::Method::GET, &format!("{API_ROOT}/repos/{login}/{repo_name}")).send().map_err(|e| e.to_string())?, "复用已有 GitHub 仓库")?
    } else {
      return Err(format!("创建 GitHub 私有仓库失败：HTTP {}", response.status()));
    };
    let html = payload.get("html_url").and_then(Value::as_str).ok_or_else(|| "GitHub 未返回仓库地址".to_string())?;
    let branch = payload.get("default_branch").and_then(Value::as_str).unwrap_or("main");
    save_token(&app, &token)?;
    Ok(status(&app, &format!("{html}.git"), branch, &default_device_name()))
  }).await
}

#[tauri::command]
pub async fn github_backup_save(app: AppHandle, input: GithubBackupInput) -> Result<GithubBackupEntry, String> {
  crate::blocking::offload(move || {
    let token = read_token(&app)?;
    let (owner, repo, _) = parse_repository(&input.repository)?;
    let branch = input.branch.as_deref().unwrap_or("main").trim().to_string();
    let device = input.device_name.as_deref().filter(|v| !v.trim().is_empty()).unwrap_or_else(|| "yue-launcher");
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    let name = format!("{}.yuebackup", now);
    let path = format!(".yue-launcher/backups/{}/{}", device.replace(['/', '\\'], "_"), name);
    let raw = serde_json::to_vec_pretty(&json!({ "format": "yue-launcher-backup", "version": 1, "createdAt": now, "config": serde_json::from_str::<Value>(&input.config).map_err(|_| "配置 JSON 无效")? })).map_err(|e| e.to_string())?;
    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    std::io::Write::write_all(&mut encoder, &raw).map_err(|e| e.to_string())?;
    let bytes = encoder.finish().map_err(|e| e.to_string())?;
    let url = format!("{API_ROOT}/repos/{owner}/{repo}/contents/{}", encode_path(&path));
    let payload = ensure_success(request(&client(&token)?, &token, reqwest::Method::PUT, &url).header(reqwest::header::CONTENT_TYPE, "application/json").body(serde_json::to_vec(&json!({ "message": format!("Backup Yue launcher configuration {now}"), "content": general_purpose::STANDARD.encode(&bytes), "branch": branch })).map_err(|e| e.to_string())?).send().map_err(|e| e.to_string())?, "上传配置备份")?;
    let content = payload.get("content").unwrap_or(&payload);
    Ok(GithubBackupEntry { name, path, sha: content.get("sha").and_then(Value::as_str).unwrap_or_default().into(), size: bytes.len() as u64, download_url: content.get("download_url").and_then(Value::as_str).unwrap_or_default().into() })
  }).await
}

#[tauri::command]
pub async fn github_backup_list(app: AppHandle, repository: String, branch: String, device_name: String) -> Result<Vec<GithubBackupEntry>, String> {
  crate::blocking::offload(move || {
    let token = read_token(&app)?; let (owner, repo, _) = parse_repository(&repository)?; let device = device_name.replace(['/', '\\'], "_");
    let url = format!("{API_ROOT}/repos/{owner}/{repo}/contents/.yue-launcher/backups/{}?ref={}", encode_path(&device), encode_query(if branch.trim().is_empty() { "main" } else { &branch }));
    let value = ensure_success(request(&client(&token)?, &token, reqwest::Method::GET, &url).send().map_err(|e| e.to_string())?, "读取备份历史")?;
    Ok(value.as_array().unwrap_or(&Vec::new()).iter().filter_map(|item| Some(GithubBackupEntry { name: item.get("name")?.as_str()?.into(), path: item.get("path")?.as_str()?.into(), sha: item.get("sha").and_then(Value::as_str).unwrap_or_default().into(), size: item.get("size").and_then(Value::as_u64).unwrap_or(0), download_url: item.get("download_url").and_then(Value::as_str).unwrap_or_default().into() })).collect())
  }).await
}

#[tauri::command]
pub async fn github_backup_restore(app: AppHandle, repository: String, branch: String, path: String) -> Result<String, String> {
  crate::blocking::offload(move || {
    let token = read_token(&app)?; let (owner, repo, _) = parse_repository(&repository)?;
    let url = format!("{API_ROOT}/repos/{owner}/{repo}/contents/{}?ref={}", encode_path(&path), encode_query(if branch.trim().is_empty() { "main" } else { &branch }));
    let value = ensure_success(request(&client(&token)?, &token, reqwest::Method::GET, &url).send().map_err(|e| e.to_string())?, "下载配置备份")?;
    let encoded = value.get("content").and_then(Value::as_str).ok_or_else(|| "备份内容为空".to_string())?.replace('\n', "");
    let bytes = general_purpose::STANDARD.decode(encoded).map_err(|e| e.to_string())?;
    let mut decoder = GzDecoder::new(bytes.as_slice());
    let mut raw = Vec::new();
    std::io::Read::read_to_end(&mut decoder, &mut raw).map_err(|e| e.to_string())?;
    let envelope: Value = serde_json::from_slice(&raw).map_err(|e| format!("备份格式无效：{e}"))?;
    serde_json::to_string_pretty(envelope.get("config").ok_or_else(|| "备份不包含配置".to_string())?).map_err(|e| e.to_string())
  }).await
}

#[tauri::command]
pub fn github_backup_disconnect(app: AppHandle) -> Result<(), String> {
  let path = token_path(&app)?;
  if path.exists() { fs::remove_file(path).map_err(|e| e.to_string())?; }
  Ok(())
}
