//! v263: 把「Yue Link Drop」扩展落盘到本地，并引导用户加载它。
//!
//! 为什么这里没有「写 Chrome 企业策略一键装」：Chrome 157 在**非企业纳管**的机器上
//! 会直接拒绝非商店来源的 force-install。chrome://policy 里那条会显示成
//! [BLOCKED]mofhflbfonjfncfijeaoocfdgmkakbji;https://...updates.xml，并给出警告：
//! 「系统检测到，此计算机不是由企业管理，因此政策只能自动安装 Chrome 应用商店中的
//! 扩展程序。」实测另外两条老路（HKCU\Software\Google\Chrome\Extensions 的外置扩展
//! 注册表、chrome.exe --load-extension）在 157 上也都不再生效。
//!
//! 所以真正可行的只有三条，本模块负责其中不需要任何账号的第三条：
//!   1) 上架 Chrome 应用商店（unlisted 即可）→ 商店 URL 才被允许策略强装；
//!   2) 把机器纳入 Chrome 企业云管理（CBCM）→ 自托管更新源才会被放行；
//!   3) 引导用户「加载已解压的扩展程序」一次 —— 本模块把扩展落到固定目录、
//!      打开 chrome://extensions，用户点三下就好。
//!
//! 扩展文件由 build.rs 生成 include_bytes! 表**编进 exe**（便携版把 exe 单独搬到别处也还能铺），
//! 运行时写到本地固定目录；落盘位置优先 %USERPROFILE%\AppData\LocalLow\com.yue.launcher，
//! 写不进时退到 app_local_data_dir 与临时目录（启动器常态运行在 Low Integrity，Roaming 写不进）。

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command as StdCommand;

use tauri::{AppHandle, Manager};

/// 扩展在 Chrome 里的固定 id（由签名私钥的 SPKI 派生，换密钥就会变）。
pub const EXTENSION_ID: &str = "mofhflbfonjfncfijeaoocfdgmkakbji";
/// 自托管更新源（已经部署在 Cloudflare Pages 上，商店路线之外留着备用）。
pub const PUBLIC_UPDATE_URL: &str = "https://yue-link-drop.pages.dev/updates.xml";
/// 落到本地后，用户在「加载已解压」里要选的那个目录名。
const STAGE_DIR_NAME: &str = "link-drop-extension";

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionStatus {
    pub extension_id: String,
    pub update_url: String,
    /// 扩展文件已经落到本地的目录；没落过就是 None。
    pub staged_path: Option<String>,
    /// 本地这份的 manifest 版本。
    pub staged_version: Option<String>,
    /// 随启动器打包的那份 manifest 版本（拿来判断要不要刷新本地副本）。
    pub bundled_version: Option<String>,
    /// 本地副本是否落后于打包版本。
    pub needs_refresh: bool,
    /// Chrome 是否装在这台机器上（决定「打开扩展页」按钮能不能用）。
    pub chrome_installed: bool,
    /// 一句话说明为什么不是一键：给前端展示，别让用户以为按钮坏了。
    pub policy_blocked_reason: String,
}

/// 依次尝试「LocalLow -> 本地数据目录 -> 临时目录」，取第一个真能写的。
/// LocalLow 放最前：启动器常态跑在 Low Integrity，Roaming 写入是「拒绝访问」；
/// 而且这个目录与 link-drop.json 的兜底落点是同一个（link_hub::store_candidates 也用它）。
fn resolve_base_dir(app: &AppHandle) -> PathBuf {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(profile) = std::env::var("USERPROFILE") {
        candidates.push(
            PathBuf::from(&profile)
                .join("AppData")
                .join("LocalLow")
                .join("com.yue.launcher"),
        );
    }
    if let Ok(dir) = app.path().app_local_data_dir() {
        if !candidates.contains(&dir) {
            candidates.push(dir);
        }
    }
    candidates.push(std::env::temp_dir().join("com.yue.launcher"));
    for dir in &candidates {
        if dir_is_writable(dir) {
            return dir.clone();
        }
    }
    candidates.pop().unwrap_or_else(std::env::temp_dir)
}

fn dir_is_writable(dir: &Path) -> bool {
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(".link-drop-write-test");
    match fs::write(&probe, b"1") {
        Ok(()) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

fn staged_dir(app: &AppHandle) -> PathBuf {
    resolve_base_dir(app).join(STAGE_DIR_NAME)
}

include!(concat!(env!("OUT_DIR"), "/bundled_extension.rs"));

/// 随 exe 一起编进去的那份 manifest 版本。
fn embedded_version() -> Option<String> {
    let (_, bytes) = BUNDLED_EXTENSION.iter().find(|(path, _)| *path == "manifest.json")?;
    let value: serde_json::Value = serde_json::from_slice(bytes).ok()?;
    value.get("version").and_then(|v| v.as_str()).map(|v| v.to_string())
}

fn read_manifest_version(dir: &Path) -> Option<String> {
    let raw = fs::read_to_string(dir.join("manifest.json")).ok()?;
    let value: serde_json::Value = serde_json::from_str(&raw).ok()?;
    value.get("version").and_then(|v| v.as_str()).map(|v| v.to_string())
}

/// 把编进 exe 的扩展文件写到目标目录，返回文件数。
fn write_tree(dst: &Path) -> Result<u64, String> {
    let mut written = 0u64;
    for (rel, bytes) in BUNDLED_EXTENSION {
        let target = dst.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|error| format!("建目录失败：{error}"))?;
        }
        fs::write(&target, bytes).map_err(|error| format!("写文件失败（{rel}）：{error}"))?;
        written += 1;
    }
    Ok(written)
}


/// 把编进 exe 的扩展铺到本地固定目录；返回（目录, 文件数, 版本）。
pub fn stage(app: &AppHandle) -> Result<(PathBuf, u64, String), String> {
    let dst = staged_dir(app);
    if dst.exists() {
        // Chrome 正把这份目录当「已解压的扩展」加载着时可能删不掉，尽力而为：删不完就覆盖写。
        if let Err(error) = fs::remove_dir_all(&dst) {
            eprintln!("[link-drop] 清理旧扩展副本失败（继续覆盖）：{error}");
        }
    }
    fs::create_dir_all(&dst).map_err(|error| format!("建目录失败：{error}"))?;
    let files = write_tree(&dst)?;
    let version = read_manifest_version(&dst)
        .or_else(embedded_version)
        .unwrap_or_else(|| "0.0.0".to_string());
    Ok((dst, files, version))
}

fn chrome_path() -> Option<PathBuf> {
    let output = StdCommand::new("reg")
        .args([
            "query",
            r"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe",
            "/ve",
        ])
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    for line in text.lines() {
        if let Some(index) = line.find("REG_SZ") {
            let path = line[index + "REG_SZ".len()..].trim().trim_matches('"');
            if !path.is_empty() && Path::new(path).is_file() {
                return Some(PathBuf::from(path));
            }
        }
    }
    let fallback = Path::new(r"C:\Program Files\Google\Chrome\Application\chrome.exe");
    if fallback.is_file() {
        return Some(fallback.to_path_buf());
    }
    None
}

fn current_status(app: &AppHandle) -> ExtensionStatus {
    let dst = staged_dir(app);
    let staged_path = if dst.join("manifest.json").is_file() {
        Some(dst.to_string_lossy().to_string())
    } else {
        None
    };
    let staged_version = read_manifest_version(&dst);
    let bundled_version = embedded_version();
    let needs_refresh = match (&staged_version, &bundled_version) {
        (Some(staged), Some(bundled)) => staged != bundled,
        (None, Some(_)) => true,
        _ => false,
    };
    ExtensionStatus {
        extension_id: EXTENSION_ID.to_string(),
        update_url: PUBLIC_UPDATE_URL.to_string(),
        staged_path,
        staged_version,
        bundled_version,
        needs_refresh,
        chrome_installed: chrome_path().is_some(),
        policy_blocked_reason: "Chrome 只在这台机器被企业纳管时，才允许用策略强装商店之外的扩展；本机没有纳管，所以策略那条走不通。".to_string(),
    }
}

#[tauri::command]
pub fn link_drop_extension_status(app: AppHandle) -> Result<ExtensionStatus, String> {
    Ok(current_status(&app))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StageResult {
    pub path: String,
    pub version: String,
    pub files: u64,
}

/// 重新把扩展铺到本地固定目录，返回路径给前端展示 / 复制。
#[tauri::command]
pub fn link_drop_extension_prepare(app: AppHandle) -> Result<StageResult, String> {
    let (dir, files, version) = stage(&app)?;
    eprintln!(
        "[link-drop] extension staged: {} (v{}, {} files)",
        dir.display(),
        version,
        files
    );
    Ok(StageResult {
        path: dir.to_string_lossy().to_string(),
        version,
        files,
    })
}

/// 用 Chrome 打开 chrome://extensions。shell 的 open 认不出 chrome:// 协议，得直接起 chrome.exe。
#[tauri::command]
pub fn link_drop_extension_open_page() -> Result<String, String> {
    let chrome = chrome_path()
        .ok_or_else(|| "没找到 Chrome，手动打开 chrome://extensions 就行。".to_string())?;
    StdCommand::new(&chrome)
        .arg("chrome://extensions")
        .spawn()
        .map_err(|error| format!("启动 Chrome 失败：{error}"))?;
    Ok(chrome.to_string_lossy().to_string())
}

/// 用资源管理器打开「已解压扩展」的那个文件夹；还没铺过就先铺一份。
#[tauri::command]
pub fn link_drop_extension_open_folder(app: AppHandle) -> Result<String, String> {
    let dir = staged_dir(&app);
    if !dir.join("manifest.json").is_file() {
        stage(&app)?;
    }
    StdCommand::new("explorer.exe")
        .arg(dir.as_os_str())
        .spawn()
        .map_err(|error| format!("打开文件夹失败：{error}"))?;
    Ok(dir.to_string_lossy().to_string())
}

// ---------------------------------------------------------------------------
// 强制安装：往 Chrome 企业策略里写 ExtensionInstallForcelist
// ---------------------------------------------------------------------------
//
// 两个键都写：HKCU 不需要管理员（当前用户生效），HKLM 需要提权（整机生效）。
// 需要如实说明的一点：Chrome 137+ 在**未被企业管理**的机器上会把「非商店」条目
// 直接丢掉（157 实测：写进去后连一次更新请求都不发，chrome://policy 显示 [BLOCKED]）。
// 所以这条策略只有把 update_url 指到商店地址后才真生效 —— 扩展上架后改
// PUBLIC_UPDATE_URL 即可，前端会根据 takes_effect 自动换成「已生效」的文案。

const POLICY_KEY_USER: &str = r"HKCU\Software\Policies\Google\Chrome\ExtensionInstallForcelist";
const POLICY_KEY_MACHINE: &str = r"HKLM\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist";
const STORE_UPDATE_PREFIX: &str = "https://clients2.google.com";

fn reg_values(key: &str) -> Vec<(String, String)> {
    let output = match StdCommand::new("reg").args(["query", key]).output() {
        Ok(output) => output,
        Err(_) => return Vec::new(),
    };
    if !output.status.success() {
        return Vec::new();
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let mut values = Vec::new();
    for line in text.lines().skip(1) {
        let tokens: Vec<&str> = line.split_whitespace().collect();
        if tokens.len() < 3 {
            continue;
        }
        let kind = tokens[1];
        if !kind.eq_ignore_ascii_case("REG_SZ") && !kind.eq_ignore_ascii_case("REG_EXPAND_SZ") {
            continue;
        }
        values.push((tokens[0].to_string(), tokens[2..].join(" ")));
    }
    values
}

/// 在这个键里找与扩展 id 相关的那一条（名字 + 值）。
fn find_entry(key: &str) -> Option<(String, String)> {
    reg_values(key)
        .into_iter()
        .find(|(_, value)| value.starts_with(EXTENSION_ID))
}

/// 找一个没被占用的槽位名（Chrome 要求值是递增编号，从 1 开始）。
fn free_slot(values: &[(String, String)]) -> String {
    for index in 1..=200u32 {
        let name = index.to_string();
        if !values.iter().any(|(existing, _)| *existing == name) {
            return name;
        }
    }
    "999".to_string()
}

fn reg_write(key: &str, name: &str, value: &str) -> Result<(), String> {
    let output = StdCommand::new("reg")
        .args(["add", key, "/v", name, "/t", "REG_SZ", "/d", value, "/f"])
        .output()
        .map_err(|error| format!("调用 reg 失败：{error}"))?;
    if output.status.success() {
        return Ok(());
    }
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    Err(if stderr.is_empty() {
        "reg add 失败（可能是权限不足）".to_string()
    } else {
        stderr
    })
}

fn reg_delete(key: &str, name: &str) -> Result<(), String> {
    let output = StdCommand::new("reg")
        .args(["delete", key, "/v", name, "/f"])
        .output()
        .map_err(|error| format!("调用 reg 失败：{error}"))?;
    if output.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PolicyStatus {
    pub extension_id: String,
    /// 写进注册表的那串值：<扩展id>;<更新地址>。
    pub entry: String,
    pub update_url: String,
    /// 用户级（HKCU）里那一项的值名；没写就是 None。
    pub user_value_name: Option<String>,
    /// 机器级（HKLM）里那一项的值名。
    pub machine_value_name: Option<String>,
    /// 有没有写过（任意一级）。
    pub applied: bool,
    /// 这条策略在当前更新地址下会不会真生效（只有商店地址才会）。
    pub takes_effect: bool,
    /// 给前端直接显示的一句话结论。
    pub note: String,
    /// 机器级写入失败时的原因（没失败就是 None）。
    pub machine_error: Option<String>,
}

fn policy_status(machine_error: Option<String>) -> PolicyStatus {
    let user = find_entry(POLICY_KEY_USER);
    let machine = find_entry(POLICY_KEY_MACHINE);
    let takes_effect = PUBLIC_UPDATE_URL.starts_with(STORE_UPDATE_PREFIX);
    let applied = user.is_some() || machine.is_some();
    let note = if takes_effect {
        "已写入策略：Chrome 下次启动会自动装上，所有配置文件和新装的浏览器都带，用户卸不掉。"
    } else if applied {
        "已写进注册表，但 Chrome 157 在未纳管的机器上会把「非商店」条目静默丢掉（实测：新 profile 启动后一个扩展都没装，连更新请求都不发）。扩展上商店、更新地址换成商店地址后才会真生效。"
    } else {
        "写一条 Chrome 企业策略（ExtensionInstallForcelist），让所有配置文件与新装的 Chrome 都强制安装；只有更新地址指向应用商店时 Chrome 才会采纳。"
    };
    PolicyStatus {
        extension_id: EXTENSION_ID.to_string(),
        entry: format!("{};{}", EXTENSION_ID, PUBLIC_UPDATE_URL),
        update_url: PUBLIC_UPDATE_URL.to_string(),
        user_value_name: user.map(|(name, _)| name),
        machine_value_name: machine.map(|(name, _)| name),
        applied,
        takes_effect,
        note: note.to_string(),
        machine_error,
    }
}

#[tauri::command]
pub fn link_drop_extension_policy_status() -> Result<PolicyStatus, String> {
    Ok(policy_status(None))
}

#[tauri::command]
pub fn link_drop_extension_policy_apply() -> Result<PolicyStatus, String> {
    let entry = format!("{};{}", EXTENSION_ID, PUBLIC_UPDATE_URL);

    // 用户级：不需要管理员，先保证这一级一定成功。
    let user_name = find_entry(POLICY_KEY_USER)
        .map(|(name, _)| name)
        .unwrap_or_else(|| free_slot(&reg_values(POLICY_KEY_USER)));
    reg_write(POLICY_KEY_USER, &user_name, &entry)?;

    // 机器级：低完整性进程写不进 HKLM，失败不影响用户级，只把原因带回去。
    let machine_error = match find_entry(POLICY_KEY_MACHINE) {
        Some((name, _)) => reg_write(POLICY_KEY_MACHINE, &name, &entry).err(),
        None => reg_write(
            POLICY_KEY_MACHINE,
            &free_slot(&reg_values(POLICY_KEY_MACHINE)),
            &entry,
        )
        .err(),
    };

    eprintln!(
        "[link-drop] policy written: user={} machine_error={:?}",
        user_name, machine_error
    );
    Ok(policy_status(machine_error))
}

#[tauri::command]
pub fn link_drop_extension_policy_remove() -> Result<PolicyStatus, String> {
    if let Some((name, _)) = find_entry(POLICY_KEY_USER) {
        let _ = reg_delete(POLICY_KEY_USER, &name);
    }
    if let Some((name, _)) = find_entry(POLICY_KEY_MACHINE) {
        let _ = reg_delete(POLICY_KEY_MACHINE, &name);
    }
    Ok(policy_status(None))
}
