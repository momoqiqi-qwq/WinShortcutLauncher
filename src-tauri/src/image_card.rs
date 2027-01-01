//! v188: 图片卡片的预览授权。
//!
//! 图片卡片不用 `read_icon_as_data_url` 那种整文件 base64 —— 几 MB 的原图直接塞进
//! data URL 会吃掉内存和 localStorage 额度。卡片的 `<img>` 走 asset 协议
//! （前端 `convertFileSrc`），由 WebView 自己解码、按卡片尺寸缩放。
//!
//! 但 asset 协议的作用域里只写了 `$APPDATA/**/*`，用户随便挑的一张图是读不到的，
//! 所以每次渲染图片卡片前都要把这张图（或它所在的文件夹）加进运行时作用域。
//! 这和 `html_folder::allow_html_preview` 是同一套做法，重复 add 幂等。

use std::{fs, io::{Read, Write}, path::{Path, PathBuf}};

use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};
use tempfile::NamedTempFile;

#[tauri::command]
pub async fn save_image_card_copy(app: AppHandle, path: String) -> Result<String, String> {
  crate::blocking::offload(move || {
    let source = resolve_file(&path)?;
    let directory = app.path().app_data_dir().map_err(|error| error.to_string())?.join("image-cards");
    let saved = save_copy(&source, &directory).map_err(|error| format!("保存图片副本失败：{error}"))?;
    Ok(saved.to_string_lossy().into_owned())
  }).await
}

fn save_copy(source: &Path, directory: &Path) -> std::io::Result<PathBuf> {
  use std::io::{Error, ErrorKind};
  let extension = source.extension().and_then(|value| value.to_str()).unwrap_or_default().to_ascii_lowercase();
  // 图片浏览器还允许添加 TIFF 文件，保存时原样复制，不转码。
  if !matches!(extension.as_str(), "png" | "apng" | "jpg" | "jpeg" | "jfif" | "webp" | "gif" | "bmp" | "avif" | "svg" | "ico" | "tif" | "tiff") {
    return Err(Error::new(ErrorKind::InvalidInput, "请选择图片文件"));
  }
  let mut input = fs::File::open(source)?;
  let metadata = input.metadata()?;
  if !metadata.is_file() || metadata.len() == 0 || metadata.len() > 256 * 1024 * 1024 {
    return Err(Error::new(ErrorKind::InvalidInput, "图片为空或超过 256 MB"));
  }
  fs::create_dir_all(directory)?;
  let mut temporary = NamedTempFile::new_in(directory)?;
  let mut hash = Sha256::new();
  let mut buffer = [0u8; 64 * 1024];
  let mut copied = 0;
  loop {
    let count = input.read(&mut buffer)?;
    if count == 0 { break; }
    copied += count as u64;
    if copied > metadata.len() { break; }
    hash.update(&buffer[..count]);
    temporary.write_all(&buffer[..count])?;
  }
  if copied != metadata.len() || metadata.modified().ok() != input.metadata()?.modified().ok() {
    return Err(Error::new(ErrorKind::InvalidData, "保存时原图发生变化，请重试"));
  }
  let digest = hash.finalize();
  let destination = directory.join(format!("{digest:x}.{extension}"));
  if let Err(error) = temporary.persist_noclobber(&destination) {
    if error.error.kind() != ErrorKind::AlreadyExists { return Err(error.error); }
    let mut existing = fs::File::open(&destination)?;
    let mut existing_hash = Sha256::new();
    std::io::copy(&mut existing, &mut existing_hash)?;
    if existing_hash.finalize() != digest {
      return Err(Error::new(ErrorKind::InvalidData, "已有副本内容不一致，未覆盖"));
    }
  }
  Ok(destination)
}

/// 把一张图片加进 asset 协议作用域，返回解析后的绝对路径。
#[tauri::command]
pub async fn allow_image_preview(app: AppHandle, path: String) -> Result<String, String> {
  crate::blocking::offload(move || {
    let file = resolve_file(&path)?;
    let scope = app.asset_protocol_scope();
    // 先只放开这一个文件（最小权限）；个别路径形态 scope 不收时，
    // 退一步放开它所在的文件夹（非递归），预览能看就行。
    if scope.allow_file(&file).is_err() {
      let parent = file
        .parent()
        .map(PathBuf::from)
        .ok_or_else(|| format!("找不到图片所在文件夹：{}", file.to_string_lossy()))?;
      scope
        .allow_directory(&parent, false)
        .map_err(|error| format!("图片预览授权失败：{error}"))?;
    }
    Ok(file.to_string_lossy().to_string())
  })
  .await
}

/// 校验并规整前端传来的路径：去掉首尾空白与包裹的引号，确认它真的是个文件。
fn resolve_file(raw: &str) -> Result<PathBuf, String> {
  let trimmed = raw.trim().trim_matches('"');
  if trimmed.is_empty() {
    return Err("图片路径为空".to_string());
  }
  let candidate = PathBuf::from(trimmed);
  if !candidate.exists() {
    return Err(format!("图片不存在：{trimmed}"));
  }
  if candidate.is_dir() {
    return Err(format!("这不是图片文件：{trimmed}"));
  }
  Ok(candidate)
}

#[cfg(test)]
mod tests {
  use super::{fs, resolve_file, save_copy};

  #[test]
  fn independent_copy_survives_source_move_and_deletion() {
    let sandbox = tempfile::tempdir().unwrap();
    let source = sandbox.path().join("原图.PNG");
    let directory = sandbox.path().join("copies");
    let bytes = include_bytes!("../icons/32x32.png");
    fs::write(&source, bytes).unwrap();
    let saved = save_copy(&source, &directory).unwrap();
    let moved = sandbox.path().join("moved.png");
    fs::rename(&source, &moved).unwrap();
    assert!(resolve_file(&source.to_string_lossy()).is_err());
    assert_eq!(save_copy(&moved, &directory).unwrap(), saved);
    assert_eq!(fs::read_dir(&directory).unwrap().count(), 1);
    fs::remove_file(&moved).unwrap();
    assert_eq!(fs::read(&saved).unwrap(), bytes);
  }

  #[test]
  fn editing_the_original_creates_a_new_copy_without_changing_the_first() {
    let sandbox = tempfile::tempdir().unwrap();
    let source = sandbox.path().join("图.png");
    let directory = sandbox.path().join("copies");
    let bytes = include_bytes!("../icons/32x32.png");
    fs::write(&source, bytes).unwrap();
    let first = save_copy(&source, &directory).unwrap();
    fs::write(&source, include_bytes!("../icons/128x128.png")).unwrap();
    let second = save_copy(&source, &directory).unwrap();
    assert_ne!(first, second);
    assert_eq!(fs::read(&first).unwrap(), bytes);
    assert_eq!(fs::read(&second).unwrap(), fs::read(&source).unwrap());
    assert_eq!(save_copy(&first, &directory).unwrap(), first);
    assert_eq!(fs::read_dir(&directory).unwrap().count(), 2);
  }

  #[test]
  fn rejects_invalid_sources_and_never_overwrites_an_existing_copy() {
    let sandbox = tempfile::tempdir().unwrap();
    let directory = sandbox.path().join("copies");
    let source = sandbox.path().join("doc.txt");
    fs::write(&source, b"text").unwrap();
    assert!(save_copy(&source, &directory).is_err());
    let image = sandbox.path().join("image.png");
    fs::write(&image, []).unwrap();
    assert!(save_copy(&image, &directory).is_err());
    fs::write(&image, include_bytes!("../icons/32x32.png")).unwrap();
    let saved = save_copy(&image, &directory).unwrap();
    fs::write(&saved, b"user edit").unwrap();
    assert!(save_copy(&image, &directory).is_err());
    assert_eq!(fs::read(&saved).unwrap(), b"user edit");
    assert_eq!(fs::read_dir(&directory).unwrap().count(), 1);
  }

  #[test]
  fn rejects_blank_path() {
    assert!(resolve_file("   ").is_err());
  }

  #[test]
  fn trims_quotes_and_spaces() {
    let dir = std::env::temp_dir();
    let file = dir.join("yue-image-card-test.txt");
    std::fs::write(&file, b"x").expect("write fixture");
    let raw = format!("  \"{}\"  ", file.to_string_lossy());
    let resolved = resolve_file(&raw).expect("resolve");
    assert_eq!(resolved, file);
    assert!(resolve_file(&dir.to_string_lossy()).is_err());
    let _ = std::fs::remove_file(&file);
  }
}
