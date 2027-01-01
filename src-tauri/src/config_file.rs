//! Local config export: never truncate an existing backup before its replacement is complete.
use std::{fs, io::{self, Read, Write}, path::{Path, PathBuf}};
use tempfile::NamedTempFile;

pub(crate) fn write_config_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
  // Match the previous fs::write behavior for existing symlinks rather than
  // replacing the symlink entry itself. A broken symlink is an error.
  let destination: PathBuf = match fs::symlink_metadata(path) {
    Ok(metadata) if metadata.file_type().is_symlink() => fs::canonicalize(path)?,
    Ok(_) => path.to_owned(),
    Err(error) if error.kind() == io::ErrorKind::NotFound => path.to_owned(),
    Err(error) => return Err(error),
  };
  let parent = destination.parent()
    .filter(|path| !path.as_os_str().is_empty())
    .unwrap_or_else(|| Path::new("."));
  let mut temporary = NamedTempFile::new_in(parent)?;
  temporary.write_all(bytes)?;
  temporary.as_file().sync_all()?;
  // Same directory => same filesystem; persist atomically replaces the target.
  // If the target cannot be replaced, the error owns and cleans up the temp file.
  temporary.persist(destination).map_err(|error| error.error)?;
  Ok(())
}

/// Compare bytes without retaining another full copy in the frontend or in Rust.
/// A missing, truncated, or externally edited backup is never skipped.
fn same_file_contents(path: &Path, bytes: &[u8]) -> io::Result<bool> {
  let mut file = match fs::File::open(path) {
    Ok(file) => file,
    Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(false),
    Err(error) => return Err(error),
  };
  let metadata = file.metadata()?;
  if !metadata.is_file() || metadata.len() != bytes.len() as u64 {
    return Ok(false);
  }
  let mut buffer = [0u8; 64 * 1024];
  for part in bytes.chunks(buffer.len()) {
    match file.read_exact(&mut buffer[..part.len()]) {
      Ok(()) => {}
      Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(false),
      Err(error) => return Err(error),
    }
    if buffer[..part.len()] != *part {
      return Ok(false);
    }
  }
  // Catch concurrent extension of the file between metadata and comparison.
  Ok(file.read(&mut buffer[..1])? == 0)
}

pub(crate) fn save_config_if_needed(path: &Path, bytes: &[u8], skip_if_unchanged: bool) -> io::Result<bool> {
  if skip_if_unchanged && same_file_contents(path, bytes)? {
    return Ok(false);
  }
  write_config_atomic(path, bytes)?;
  Ok(true)
}

pub(crate) fn write_verified_update(path: &Path, bytes: &[u8]) -> io::Result<()> {
  let parent = path.parent().ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "no backup directory"))?;
  fs::create_dir_all(parent)?;
  write_config_atomic(path, bytes)?;
  if !same_file_contents(path, bytes)? {
    return Err(io::Error::other("更新前备份回读校验失败"));
  }
  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn staged_update_is_durable_and_isolated_from_config_exports() {
    let tmp = tempfile::tempdir().unwrap();
    let path = tmp.path().join("config-recovery").join("before-1.2.3.json");
    let automatic = tmp.path().join("settings.json");
    fs::write(&automatic, b"user-selected autosave").unwrap();
    write_verified_update(&path, b"first capture").unwrap();
    write_verified_update(&path, b"updated capture").unwrap();
    assert_eq!(fs::read(&path).unwrap(), b"updated capture");
    assert_eq!(fs::read(&automatic).unwrap(), b"user-selected autosave");
    assert!(write_verified_update(&automatic.join("not-a-folder"), b"bad").is_err());
    assert_eq!(fs::read(&automatic).unwrap(), b"user-selected autosave");
  }

  #[test]
  fn unchanged_file_is_skipped_but_deleted_backup_is_recreated() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("config.json");
    assert!(save_config_if_needed(&path, b"original", true).unwrap());
    assert!(!save_config_if_needed(&path, b"original", true).unwrap());
    fs::remove_file(&path).unwrap();
    assert!(save_config_if_needed(&path, b"original", true).unwrap());
    assert_eq!(fs::read(&path).unwrap(), b"original");
  }

  #[test]
  fn external_equal_length_edit_is_restored_and_manual_save_is_forced() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("config.json");
    fs::write(&path, b"changed!").unwrap();
    assert!(save_config_if_needed(&path, b"original", true).unwrap());
    assert_eq!(fs::read(&path).unwrap(), b"original");
    assert!(!save_config_if_needed(&path, b"original", true).unwrap());
    assert!(save_config_if_needed(&path, b"original", false).unwrap());
  }

  #[test]
  fn content_comparison_crosses_chunk_boundaries() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("config.json");
    let original = vec![b'a'; 130_000];
    let mut changed = original.clone();
    changed[65_536] = b'b';
    write_config_atomic(&path, &changed).unwrap();
    assert!(save_config_if_needed(&path, &original, true).unwrap());
    assert_eq!(fs::read(&path).unwrap(), original);
    assert!(!save_config_if_needed(&path, &original, true).unwrap());
  }

  #[test]
  fn creates_and_replaces_complete_config() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("config.json");
    write_config_atomic(&path, br#"{"old":true}"#).unwrap();
    assert_eq!(fs::read(&path).unwrap(), br#"{"old":true}"#);
    write_config_atomic(&path, br#"{"new":true,"payload":"complete"}"#).unwrap();
    assert_eq!(fs::read(&path).unwrap(), br#"{"new":true,"payload":"complete"}"#);
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
  }

  #[test]
  fn failed_replace_leaves_existing_directory_and_no_temporary_file() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("config.json");
    fs::create_dir(&path).unwrap();
    let marker = path.join("keep");
    fs::write(&marker, b"unchanged").unwrap();
    assert!(write_config_atomic(&path, b"new").is_err());
    assert_eq!(fs::read(marker).unwrap(), b"unchanged");
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
  }

  #[cfg(target_os = "windows")]
  #[test]
  fn locked_existing_file_is_not_truncated() {
    use std::os::windows::fs::OpenOptionsExt;
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("config.json");
    fs::write(&path, b"original").unwrap();
    let lock = fs::OpenOptions::new().read(true).share_mode(0).open(&path).unwrap();
    assert!(write_config_atomic(&path, b"replacement").is_err());
    drop(lock);
    assert_eq!(fs::read(&path).unwrap(), b"original");
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
  }
}
