//! Link Drop 接收端（v260）：本地 WebSocket 服务，收 Chrome 扩展「Yue Link Drop」发来的标签页 / 书签。
//!
//! 设计取舍：
//! - 只监听 127.0.0.1，不引第三方 WS crate —— 握手（RFC 6455）和帧编解码都在本文件里，
//!   SHA-1 也自己实现一份，避免为一个本地回环服务带进 crypto 依赖树。
//! - 收到的条目落在 app_data_dir/link-drop.json，按 url 去重（同一链接既是标签页又是书签时只留一条），
//!   上限 500 条，超出丢最老的。
//! - 前端通过 Tauri 事件 link-drop:state 拿全量快照（数据量小，比增量 diff 简单可靠）。

use std::io::{ErrorKind, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use tauri::{AppHandle, Emitter, Manager};

pub const DEFAULT_PORT: u16 = 8790;
const STORE_FILE: &str = "link-drop.json";
const MAX_ITEMS: usize = 500;
const WS_GUID: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
/// 前端订阅的事件名。
pub const STATE_EVENT: &str = "link-drop:state";

static HUB: OnceLock<Arc<LinkDropHub>> = OnceLock::new();
static ID_SEQ: AtomicU64 = AtomicU64::new(1);

fn now_ms() -> i64 {
  SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|d| d.as_millis() as i64)
    .unwrap_or(0)
}

fn next_id() -> String {
  format!("ld-{}-{}", now_ms(), ID_SEQ.fetch_add(1, Ordering::Relaxed))
}

// ---------------------------------------------------------------- 数据模型

/// v267: 这条链接要落到哪个配置的哪个父目录的哪个子目录。
///
/// 名字字段是「发送那一刻的快照」——配置 / 目录后来改名或删掉时，
/// 收件箱里仍然看得出它原本想去哪儿，落不了地也有据可查。
#[derive(Clone, Debug, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkDropTarget {
  /// 配置档案 id；空串表示「当前配置」。
  #[serde(default)]
  pub profile_id: String,
  #[serde(default)]
  pub profile_name: String,
  #[serde(default)]
  pub group_id: String,
  #[serde(default)]
  pub group_name: String,
  #[serde(default)]
  pub directory_id: String,
  #[serde(default)]
  pub directory_name: String,
}

impl LinkDropTarget {
  fn is_empty(&self) -> bool {
    self.group_id.trim().is_empty() || self.directory_id.trim().is_empty()
  }
}

/// 扩展选目标用的目录树：配置 → 父目录 · 子目录。
/// 树由前端推上来（配置档案存在 WebView 的 IndexedDB 里，Rust 侧读不到）。
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkTargetDirectory {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub count: usize,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkTargetGroup {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub directories: Vec<LinkTargetDirectory>,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkTargetProfile {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub groups: Vec<LinkTargetGroup>,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkDropItem {
  pub id: String,
  pub url: String,
  pub title: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub favicon: Option<String>,
  /// tab | bookmark
  #[serde(default)]
  pub source_type: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub source_label: Option<String>,
  #[serde(default)]
  pub captured_at: String,
  #[serde(default)]
  pub received_at: i64,
  #[serde(default)]
  pub read: bool,
  /// v267: 发送时选定的落点；没有就是「只进收件箱」。
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub target: Option<LinkDropTarget>,
  /// v267: 前端真的把它写进目标子目录之后回填的时间戳。
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub landed_at: Option<i64>,
}

#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkDropSnapshot {
  pub running: bool,
  pub port: u16,
  pub clients: usize,
  pub items: Vec<LinkDropItem>,
  pub unread: usize,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub last_error: Option<String>,
  pub store_path: String,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub connected_at: Option<i64>,
  /// v267: 前端推上来的可落点配置数量（>0 表示扩展可以弹三级选择）。
  pub target_profiles: usize,
}

impl Default for LinkDropSnapshot {
  fn default() -> Self {
    Self {
      running: false,
      port: DEFAULT_PORT,
      clients: 0,
      items: Vec::new(),
      unread: 0,
      last_error: None,
      store_path: String::new(),
      connected_at: None,
      target_profiles: 0,
    }
  }
}

#[derive(Debug, Default, serde::Serialize, serde::Deserialize)]
struct StoreFile {
  #[serde(default)]
  items: Vec<LinkDropItem>,
  #[serde(default)]
  updated_at: i64,
}

/// 扩展发来的帧（只用到 type / id / items 三个字段）。
#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct IncomingFrame {
  #[serde(rename = "type", default)]
  kind: String,
  #[serde(default)]
  id: Option<String>,
  #[serde(default)]
  items: Vec<IncomingItem>,
}

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct IncomingItem {
  #[serde(default)]
  url: String,
  #[serde(default)]
  title: String,
  #[serde(default)]
  favicon: Option<String>,
  #[serde(default)]
  source_type: String,
  #[serde(default)]
  bookmark_path: Option<String>,
  #[serde(default)]
  captured_at: Option<String>,
  /// v267: 扩展选好落点时带上它；不带就是只进收件箱。
  #[serde(default)]
  target: Option<LinkDropTarget>,
}

// ---------------------------------------------------------------- Hub

pub struct LinkDropHub {
  /// 有 Tauri 运行时才能向前端发事件；测试里是 None。
  app: Option<AppHandle>,
  port: u16,
  items: Mutex<Vec<LinkDropItem>>,
  /// v267: 扩展选目标用的树（配置 → 父目录 · 子目录），由前端推上来。
  targets: Mutex<Vec<LinkTargetProfile>>,
  store_path: Mutex<PathBuf>,
  clients: AtomicUsize,
  connected_at: Mutex<Option<i64>>,
  last_error: Mutex<Option<String>>,
  running: AtomicBool,
}

impl LinkDropHub {
  fn snapshot(&self) -> LinkDropSnapshot {
    let items = self.items.lock().map(|g| g.clone()).unwrap_or_default();
    let unread = items.iter().filter(|i| !i.read).count();
    LinkDropSnapshot {
      running: self.running.load(Ordering::SeqCst),
      port: self.port,
      clients: self.clients.load(Ordering::SeqCst),
      items,
      unread,
      last_error: self.last_error.lock().ok().and_then(|g| g.clone()),
      store_path: self
        .store_path
        .lock()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default(),
      connected_at: self.connected_at.lock().ok().and_then(|g| *g),
      target_profiles: self.targets.lock().map(|g| g.len()).unwrap_or(0),
    }
  }

  fn publish(&self) {
    if let Some(app) = &self.app {
      let _ = app.emit(STATE_EVENT, self.snapshot());
    }
  }

  fn set_error(&self, message: Option<String>) {
    if let Ok(mut slot) = self.last_error.lock() {
      *slot = message;
    }
  }

  fn save(&self) {
    let items = self.items.lock().map(|g| g.clone()).unwrap_or_default();
    let payload = StoreFile { items, updated_at: now_ms() };
    let Ok(text) = serde_json::to_string_pretty(&payload) else { return; };
    let current = match self.store_path.lock() {
      Ok(p) => p.clone(),
      Err(_) => return,
    };
    // 依次尝试：当前路径 → Roaming → LocalLow → 同目录 → LOCALAPPDATA → 临时目录。
    // 启动器跑在 Low IL，Roaming 写不进去，所以必须能降级落盘。
    let mut tried: Vec<PathBuf> = Vec::new();
    for path in std::iter::once(current).chain(store_candidates(self.app.as_ref())) {
      if tried.contains(&path) {
        continue;
      }
      tried.push(path.clone());
      if write_store_file(&path, text.as_bytes()) {
        if let Ok(mut slot) = self.store_path.lock() {
          *slot = path.clone();
        }
        if cfg!(debug_assertions) {
          eprintln!("[link-drop] saved {} items -> {}", payload.items.len(), path.display());
        }
        return;
      }
    }
    if cfg!(debug_assertions) {
      eprintln!("[link-drop] every candidate store path was denied");
    }
  }

  /// 合并一批条目，返回真正入库的条数。
  fn merge(&self, incoming: Vec<IncomingItem>) -> usize {
    let mut accepted = 0usize;
    let mut items = match self.items.lock() {
      Ok(g) => g,
      Err(_) => return 0,
    };
    for item in incoming {
      let url = item.url.trim().to_string();
      if url.is_empty() {
        continue;
      }
      let title = if item.title.trim().is_empty() {
        url.clone()
      } else {
        item.title.trim().to_string()
      };
      if let Some(existing) = items.iter_mut().find(|x| x.url == url) {
        existing.title = title;
        if item.favicon.is_some() {
          existing.favicon = item.favicon.clone();
        }
        if !item.source_type.is_empty() {
          existing.source_type = item.source_type.clone();
        }
        if item.bookmark_path.is_some() {
          existing.source_label = item.bookmark_path.clone();
        }
        existing.received_at = now_ms();
        existing.read = false;
        if let Some(captured) = item.captured_at.clone() {
          existing.captured_at = captured;
        }
        // v267: 重新发送时如果又带了落点，就以这次为准，并且重新等待落地
        // （landed_at 清空 —— 目标目录可能换了，前端会再写一次，写不进去也没关系）。
        if let Some(target) = item.target.clone() {
          if !target.is_empty() {
            existing.target = Some(target);
            existing.landed_at = None;
          }
        }
      } else {
        items.push(LinkDropItem {
          id: next_id(),
          url,
          title,
          favicon: item.favicon.clone(),
          source_type: if item.source_type.is_empty() {
            "tab".to_string()
          } else {
            item.source_type.clone()
          },
          source_label: item.bookmark_path.clone(),
          captured_at: item.captured_at.clone().unwrap_or_default(),
          received_at: now_ms(),
          read: false,
          target: item
            .target
            .clone()
            .filter(|target| !target.is_empty()),
          landed_at: None,
        });
      }
      accepted += 1;
    }
    if items.len() > MAX_ITEMS {
      let excess = items.len() - MAX_ITEMS;
      items.drain(0..excess);
    }
    drop(items);
    if accepted > 0 {
      self.save();
      self.publish();
    }
    accepted
  }

  fn mark_read(&self, ids: Option<&[String]>) {
    if let Ok(mut items) = self.items.lock() {
      for item in items.iter_mut() {
        let hit = match ids {
          Some(list) => list.iter().any(|id| id == &item.id),
          None => true,
        };
        if hit {
          item.read = true;
        }
      }
    }
    self.save();
    self.publish();
  }

  fn remove(&self, ids: &[String]) {
    if let Ok(mut items) = self.items.lock() {
      items.retain(|item| !ids.iter().any(|id| id == &item.id));
    }
    self.save();
    self.publish();
  }

  fn clear(&self) {
    if let Ok(mut items) = self.items.lock() {
      items.clear();
    }
    self.save();
    self.publish();
  }

  /// v267: 收下前端推来的目录树（整棵树替换，前端才是唯一真源）。
  fn set_targets(&self, profiles: Vec<LinkTargetProfile>) -> usize {
    let count = profiles.len();
    if let Ok(mut slot) = self.targets.lock() {
      *slot = profiles;
    }
    self.publish();
    count
  }

  fn targets_json(&self) -> Vec<LinkTargetProfile> {
    self.targets.lock().map(|g| g.clone()).unwrap_or_default()
  }

  /// v267: 前端把这些条目真的写进子目录之后回来打勾。
  fn mark_landed(&self, ids: &[String]) -> usize {
    let mut changed = 0usize;
    if let Ok(mut items) = self.items.lock() {
      for item in items.iter_mut() {
        if ids.iter().any(|id| id == &item.id) && item.landed_at.is_none() {
          item.landed_at = Some(now_ms());
          item.read = true;
          changed += 1;
        }
      }
    }
    if changed > 0 {
      self.save();
      self.publish();
    }
    changed
  }
}

// ---------------------------------------------------------------- 启动

/// 收件箱的候选落盘位置，按优先级排列。
/// 启动器按设计跑在 Low IL，Roaming 对它只读（实测 os error 5），
/// 所以要把低完整性进程能写的 LocalLow 放在 Roaming 后面兜底。
fn store_candidates(app: Option<&AppHandle>) -> Vec<PathBuf> {
  let mut out: Vec<PathBuf> = Vec::new();
  let mut push = |p: PathBuf| {
    if !p.as_os_str().is_empty() && !out.contains(&p) {
      out.push(p);
    }
  };
  if let Some(app) = app {
    if let Ok(dir) = app.path().app_data_dir() {
      push(dir.join(STORE_FILE));
    }
  }
  if let Ok(profile) = std::env::var("USERPROFILE") {
    push(
      PathBuf::from(&profile)
        .join("AppData")
        .join("LocalLow")
        .join("com.yue.launcher")
        .join(STORE_FILE),
    );
  }
  if let Ok(exe) = std::env::current_exe() {
    if let Some(dir) = exe.parent() {
      push(dir.join(STORE_FILE));
    }
  }
  if let Ok(local) = std::env::var("LOCALAPPDATA") {
    push(PathBuf::from(local).join("YueLauncher").join(STORE_FILE));
  }
  push(std::env::temp_dir().join(STORE_FILE));
  out
}

/// 目录里能不能真的写出文件。启动器可能把自己降到 Low IL 运行，
/// 那时 Roaming 看得见、写得进却是「拒绝访问」——只判断存在会选中读得到写不了的落点，
/// 结果是每次启动读到旧文件、每次保存又落到别处（数据看起来像丢了）。
fn path_is_writable(path: &Path) -> bool {
  if let Some(parent) = path.parent() {
    let _ = std::fs::create_dir_all(parent);
  }
  let probe = path.with_extension("wtest");
  let ok = std::fs::OpenOptions::new()
    .create(true)
    .write(true)
    .truncate(true)
    .open(&probe)
    .is_ok();
  let _ = std::fs::remove_file(&probe);
  ok
}

/// 启动时选落点：优先「已经有收件箱文件且写得进」的候选（重启后接着上次数据），
/// 其次第一个写得进的候选，都不行再退回第一个（保存时还会再逐个试）。
fn resolve_store_path(app: &AppHandle) -> PathBuf {
  let candidates = store_candidates(Some(app));
  if let Some(found) = candidates.iter().find(|p| p.is_file() && path_is_writable(p)) {
    return found.clone();
  }
  if let Some(found) = candidates.iter().find(|p| path_is_writable(p)) {
    return found.clone();
  }
  candidates
    .into_iter()
    .next()
    .unwrap_or_else(|| std::env::temp_dir().join(STORE_FILE))
}

fn write_store_file(path: &Path, bytes: &[u8]) -> bool {
  if let Some(parent) = path.parent() {
    let _ = std::fs::create_dir_all(parent);
  }
  let mut tmp = path.as_os_str().to_os_string();
  tmp.push(".tmp");
  let tmp = PathBuf::from(tmp);
  let first = std::fs::write(&tmp, bytes).and_then(|()| std::fs::rename(&tmp, path));
  if first.is_ok() {
    return true;
  }
  let direct = std::fs::write(path, bytes);
  if cfg!(debug_assertions) {
    eprintln!(
      "[link-drop] candidate {} tmp/rename={:?} direct={:?}",
      path.display(),
      first.as_ref().err().map(|e| e.to_string()),
      direct.as_ref().err().map(|e| e.to_string())
    );
  }
  let _ = std::fs::remove_file(&tmp);
  direct.is_ok()
}

fn load_store(path: &PathBuf) -> Vec<LinkDropItem> {
  let Ok(text) = std::fs::read_to_string(path) else { return Vec::new(); };
  let Ok(store) = serde_json::from_str::<StoreFile>(&text) else { return Vec::new(); };
  store.items
}

/// 端口默认 8790；联调 / 自动化测试时用 `YUE_LINK_DROP_PORT` 覆盖，
/// 免得端口被用户正在运行的那份实例占着（被占时这边会直接放弃监听）。
fn configured_port() -> u16 {
  std::env::var("YUE_LINK_DROP_PORT")
    .ok()
    .and_then(|raw| raw.trim().parse::<u16>().ok())
    .filter(|port| *port > 0)
    .unwrap_or(DEFAULT_PORT)
}

/// 起本地 WebSocket 服务。重复调用是幂等的（只起一次）。
pub fn start(app: AppHandle) -> Arc<LinkDropHub> {
  if let Some(hub) = HUB.get() {
    return hub.clone();
  }
  let store_path = resolve_store_path(&app);
  let items = load_store(&store_path);
  let hub = Arc::new(LinkDropHub {
    app: Some(app.clone()),
    port: configured_port(),
    items: Mutex::new(items),
    targets: Mutex::new(Vec::new()),
    store_path: Mutex::new(store_path),
    clients: AtomicUsize::new(0),
    connected_at: Mutex::new(None),
    last_error: Mutex::new(None),
    running: AtomicBool::new(false),
  });
  let _ = HUB.set(hub.clone());

  let worker = hub.clone();
  std::thread::Builder::new()
    .name("link-drop-ws".into())
    .spawn(move || accept_loop(worker))
    .ok();
  hub
}

fn accept_loop(hub: Arc<LinkDropHub>) {
  let addr = format!("127.0.0.1:{}", hub.port);
  loop {
    let listener = match TcpListener::bind(&addr) {
      Ok(l) => l,
      Err(err) => {
        hub.running.store(false, Ordering::SeqCst);
        hub.set_error(Some(format!("端口 {} 被占用或无法绑定：{}", hub.port, err)));
        hub.publish();
        std::thread::sleep(Duration::from_secs(5));
        continue;
      }
    };
    hub.running.store(true, Ordering::SeqCst);
    hub.set_error(None);
    hub.publish();
    for incoming in listener.incoming() {
      match incoming {
        Ok(stream) => {
          let client_hub = hub.clone();
          let _ = std::thread::Builder::new()
            .name("link-drop-client".into())
            .spawn(move || handle_client(client_hub, stream));
        }
        Err(_) => break,
      }
    }
    hub.running.store(false, Ordering::SeqCst);
    hub.publish();
    std::thread::sleep(Duration::from_secs(1));
  }
}

fn handle_client(hub: Arc<LinkDropHub>, mut stream: TcpStream) {
  let _ = stream.set_nodelay(true);
  let _ = stream.set_read_timeout(Some(Duration::from_secs(300)));
  let Some(key) = read_handshake(&mut stream) else { return; };
  let accept = B64.encode(sha1(format!("{key}{WS_GUID}").as_bytes()));
  let response = format!(
    "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n"
  );
  if stream.write_all(response.as_bytes()).is_err() {
    return;
  }
  hub.clients.fetch_add(1, Ordering::SeqCst);
  if let Ok(mut slot) = hub.connected_at.lock() {
    *slot = Some(now_ms());
  }
  hub.publish();

  loop {
    match read_frame(&mut stream) {
      Ok(Some((opcode, payload))) => match opcode {
        0x1 => {
          if let Ok(text) = String::from_utf8(payload) {
            if !handle_text(&hub, &mut stream, &text) {
              break;
            }
          }
        }
        0x8 => {
          // 回一个 close 帧再断，客户端才会认为是正常关闭（否则是 1006 abnormal）。
          let _ = write_frame(&mut stream, 0x8, &payload);
          // 关闭握手要走完：写完 close 立刻断 TCP，客户端仍可能把这次关闭判成异常（1006）。
          // 所以把读超时压到 200ms，读到客户端 FIN（Ok(0)）或最多 600ms 再断。
          let _ = stream.set_read_timeout(Some(Duration::from_millis(200)));
          let mut sink = [0u8; 1024];
          let deadline = std::time::Instant::now() + Duration::from_millis(600);
          while std::time::Instant::now() < deadline {
            match stream.read(&mut sink) {
              Ok(0) => break,
              Ok(_) => {}
              Err(_) => break,
            }
          }
          break;
        }
        0x9 => {
          let _ = write_frame(&mut stream, 0xA, &payload);
        }
        _ => {}
      },
      // 读超时 / 半帧：连接已经不可用，断开让扩展重连，别在错位的帧边界上继续读。
      Ok(None) => break,
      Err(_) => break,
    }
  }

  hub.clients.fetch_sub(1, Ordering::SeqCst);
  hub.publish();
}

/// 处理一条文本帧；返回 false 表示连接该关了。
fn handle_text(hub: &Arc<LinkDropHub>, stream: &mut TcpStream, text: &str) -> bool {
  let trimmed = text.trim();
  if trimmed.is_empty() {
    return true;
  }
  let frame = match serde_json::from_str::<IncomingFrame>(trimmed) {
    Ok(f) => f,
    Err(err) => {
      let body = serde_json::json!({ "type": "link-drop.error", "message": format!("帧解析失败：{err}") });
      let _ = write_frame(stream, 0x1, body.to_string().as_bytes());
      return true;
    }
  };
  match frame.kind.as_str() {
    "link-drop.hello" => {
      // v267: targets 让扩展知道这一版支持「选配置 / 父目录 / 子目录」。
      let body = serde_json::json!({
        "type": "link-drop.hello.ok",
        "server": "yue-launcher",
        "version": env!("CARGO_PKG_VERSION"),
        "port": hub.port,
        "targets": true,
      });
      let _ = write_frame(stream, 0x1, body.to_string().as_bytes());
    }
    // v267: 扩展点「发送到 Link Hub」时拉一次目录树。
    "link-drop.targets" => {
      let body = serde_json::json!({
        "type": "link-drop.targets.ok",
        "id": frame.id,
        "profiles": hub.targets_json(),
      });
      let _ = write_frame(stream, 0x1, body.to_string().as_bytes());
    }
    "link-drop.ping" => {
      let body = serde_json::json!({ "type": "link-drop.pong", "id": frame.id });
      let _ = write_frame(stream, 0x1, body.to_string().as_bytes());
    }
    "link-drop.items" => {
      let accepted = hub.merge(frame.items);
      // 扩展的 flushQueue 会等这条 ack（3 秒超时）才敢从队列里删条目。
      let body = serde_json::json!({
        "type": "link-drop.ack",
        "id": frame.id,
        "accepted": accepted,
      });
      let _ = write_frame(stream, 0x1, body.to_string().as_bytes());
    }
    _ => {}
  }
  true
}

// ---------------------------------------------------------------- WebSocket 实现

fn read_handshake(stream: &mut TcpStream) -> Option<String> {
  let mut buf: Vec<u8> = Vec::new();
  let mut chunk = [0u8; 1024];
  loop {
    match stream.read(&mut chunk) {
      Ok(0) => return None,
      Ok(n) => {
        buf.extend_from_slice(&chunk[..n]);
        if buf.windows(4).any(|w| w == b"\r\n\r\n") {
          break;
        }
        if buf.len() > 16 * 1024 {
          return None;
        }
      }
      Err(err) if err.kind() == ErrorKind::Interrupted => continue,
      Err(_) => return None,
    }
  }
  let text = String::from_utf8_lossy(&buf).to_string();
  text.lines().find_map(|line| {
    let (name, value) = line.split_once(':')?;
    if name.trim().eq_ignore_ascii_case("sec-websocket-key") {
      Some(value.trim().to_string())
    } else {
      None
    }
  })
}

fn read_frame(stream: &mut TcpStream) -> std::io::Result<Option<(u8, Vec<u8>)>> {
  let mut head = [0u8; 2];
  match stream.read_exact(&mut head) {
    Ok(()) => {}
    Err(err) if matches!(err.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => return Ok(None),
    Err(err) => return Err(err),
  }
  let opcode = head[0] & 0x0f;
  let masked = head[1] & 0x80 != 0;
  let mut len = (head[1] & 0x7f) as usize;
  if len == 126 {
    let mut ext = [0u8; 2];
    stream.read_exact(&mut ext)?;
    len = u16::from_be_bytes(ext) as usize;
  } else if len == 127 {
    let mut ext = [0u8; 8];
    stream.read_exact(&mut ext)?;
    len = u64::from_be_bytes(ext) as usize;
  }
  if len > 8 * 1024 * 1024 {
    return Err(std::io::Error::new(ErrorKind::InvalidData, "帧过大"));
  }
  let mut mask = [0u8; 4];
  if masked {
    stream.read_exact(&mut mask)?;
  }
  let mut payload = vec![0u8; len];
  if len > 0 {
    stream.read_exact(&mut payload)?;
  }
  if masked {
    for (index, byte) in payload.iter_mut().enumerate() {
      *byte ^= mask[index % 4];
    }
  }
  Ok(Some((opcode, payload)))
}

fn write_frame(stream: &mut TcpStream, opcode: u8, payload: &[u8]) -> std::io::Result<()> {
  let mut frame: Vec<u8> = Vec::with_capacity(payload.len() + 10);
  frame.push(0x80 | (opcode & 0x0f));
  let len = payload.len();
  if len < 126 {
    frame.push(len as u8);
  } else if len <= u16::MAX as usize {
    frame.push(126);
    frame.extend_from_slice(&(len as u16).to_be_bytes());
  } else {
    frame.push(127);
    frame.extend_from_slice(&(len as u64).to_be_bytes());
  }
  frame.extend_from_slice(payload);
  stream.write_all(&frame)?;
  stream.flush()
}

/// RFC 3174 SHA-1 —— 只为算握手的 Sec-WebSocket-Accept。
fn sha1(data: &[u8]) -> [u8; 20] {
  let mut h: [u32; 5] = [0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0];
  let mut message = data.to_vec();
  let bit_len = (data.len() as u64) * 8;
  message.push(0x80);
  while message.len() % 64 != 56 {
    message.push(0);
  }
  message.extend_from_slice(&bit_len.to_be_bytes());

  for block in message.chunks_exact(64) {
    let mut w = [0u32; 80];
    for i in 0..16 {
      w[i] = u32::from_be_bytes([block[i * 4], block[i * 4 + 1], block[i * 4 + 2], block[i * 4 + 3]]);
    }
    for i in 16..80 {
      w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
    }
    let (mut a, mut b, mut c, mut d, mut e) = (h[0], h[1], h[2], h[3], h[4]);
    for (i, word) in w.iter().enumerate() {
      let (f, k) = match i {
        0..=19 => ((b & c) | ((!b) & d), 0x5A827999u32),
        20..=39 => (b ^ c ^ d, 0x6ED9EBA1),
        40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDC),
        _ => (b ^ c ^ d, 0xCA62C1D6),
      };
      let temp = a
        .rotate_left(5)
        .wrapping_add(f)
        .wrapping_add(e)
        .wrapping_add(k)
        .wrapping_add(*word);
      e = d;
      d = c;
      c = b.rotate_left(30);
      b = a;
      a = temp;
    }
    h[0] = h[0].wrapping_add(a);
    h[1] = h[1].wrapping_add(b);
    h[2] = h[2].wrapping_add(c);
    h[3] = h[3].wrapping_add(d);
    h[4] = h[4].wrapping_add(e);
  }

  let mut out = [0u8; 20];
  for (index, word) in h.iter().enumerate() {
    out[index * 4..index * 4 + 4].copy_from_slice(&word.to_be_bytes());
  }
  out
}

// ---------------------------------------------------------------- 前端命令

#[tauri::command]
pub fn link_drop_state() -> LinkDropSnapshot {
  match HUB.get() {
    Some(hub) => hub.snapshot(),
    None => LinkDropSnapshot::default(),
  }
}

#[tauri::command]
pub fn link_drop_mark_read(ids: Vec<String>) {
  if let Some(hub) = HUB.get() {
    hub.mark_read(Some(&ids));
  }
}

#[tauri::command]
pub fn link_drop_mark_all_read() {
  if let Some(hub) = HUB.get() {
    hub.mark_read(None);
  }
}

#[tauri::command]
pub fn link_drop_remove(ids: Vec<String>) {
  if let Some(hub) = HUB.get() {
    hub.remove(&ids);
  }
}

#[tauri::command]
pub fn link_drop_clear() {
  if let Some(hub) = HUB.get() {
    hub.clear();
  }
}

/// v267: 前端把「配置 → 父目录 · 子目录」树推给接收端，扩展选目标时来取。
/// 配置档案存在 WebView 的 IndexedDB 里，Rust 侧读不到，所以只能前端推。
#[tauri::command]
pub fn link_drop_set_targets(profiles: Vec<LinkTargetProfile>) -> usize {
  match HUB.get() {
    Some(hub) => hub.set_targets(profiles),
    None => 0,
  }
}

/// v267: 条目已经写进目标子目录，回填「已落地」并标为已读。
#[tauri::command]
pub fn link_drop_mark_landed(ids: Vec<String>) -> usize {
  match HUB.get() {
    Some(hub) => hub.mark_landed(&ids),
    None => 0,
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn sha1_matches_known_vector() {
    let digest = sha1(b"abc");
    let hex: String = digest.iter().map(|b| format!("{b:02x}")).collect();
    assert_eq!(hex, "a9993e364706816aba3e25717850c26c9cd0d89d");
  }

  #[test]
  fn sha1_handshake_key_is_stable() {
    let accept = B64.encode(sha1(format!("dGhlIHNhbXBsZSBub25jZQ=={WS_GUID}").as_bytes()));
    assert_eq!(accept, "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
  }

  /// 没有 Tauri 运行时的 hub：事件不往外发，其余逻辑与线上完全一致。
  fn test_hub(port: u16, store: PathBuf) -> Arc<LinkDropHub> {
    Arc::new(LinkDropHub {
      app: None,
      port,
      items: Mutex::new(Vec::new()),
      targets: Mutex::new(Vec::new()),
      store_path: Mutex::new(store),
      clients: AtomicUsize::new(0),
      connected_at: Mutex::new(None),
      last_error: Mutex::new(None),
      running: AtomicBool::new(false),
    })
  }

  /// 客户端帧必须带掩码；这里顺手把 126 扩展长度分支也覆盖到。
  fn masked_text_frame(text: &str) -> Vec<u8> {
    let payload = text.as_bytes();
    let mask = [0x12u8, 0x34, 0x56, 0x78];
    let mut frame = vec![0x81u8];
    let len = payload.len();
    if len < 126 {
      frame.push(0x80 | len as u8);
    } else if len <= u16::MAX as usize {
      frame.push(0x80 | 126);
      frame.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
      frame.push(0x80 | 127);
      frame.extend_from_slice(&(len as u64).to_be_bytes());
    }
    frame.extend_from_slice(&mask);
    frame.extend(payload.iter().enumerate().map(|(i, b)| b ^ mask[i % 4]));
    frame
  }

  /// 端到端：真握手 → hello → items → ack → 去重 → 落盘 → 已读/删除/清空。
  #[test]
  fn handshake_and_items_roundtrip() {
    let dir = std::env::temp_dir().join(format!("yue-link-drop-test-{}", now_ms()));
    let _ = std::fs::create_dir_all(&dir);
    let store = dir.join("link-drop.json");
    let port = 18_790u16;
    let hub = test_hub(port, store.clone());
    let worker = hub.clone();
    std::thread::spawn(move || accept_loop(worker));

    let mut stream = None;
    for _ in 0..100 {
      if let Ok(s) = TcpStream::connect(("127.0.0.1", port)) {
        stream = Some(s);
        break;
      }
      std::thread::sleep(Duration::from_millis(50));
    }
    let mut stream = stream.expect("listener 没起来");
    stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();

    let request = "GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n";
    stream.write_all(request.as_bytes()).unwrap();

    let mut head = Vec::new();
    let mut chunk = [0u8; 512];
    loop {
      let n = stream.read(&mut chunk).unwrap();
      assert!(n > 0, "握手响应中途断了");
      head.extend_from_slice(&chunk[..n]);
      if head.windows(4).any(|w| w == b"\r\n\r\n") {
        break;
      }
    }
    let head = String::from_utf8_lossy(&head).to_string();
    assert!(head.starts_with("HTTP/1.1 101"), "握手失败：{head}");
    assert!(head.contains("s3pPLMBiTxaQ9kYGzzhZRbK+xOo="), "accept 不对：{head}");

    stream
      .write_all(&masked_text_frame(r#"{"type":"link-drop.hello","id":"h1","client":"probe"}"#))
      .unwrap();
    let (opcode, payload) = read_frame(&mut stream).unwrap().expect("没收到 hello.ok");
    assert_eq!(opcode, 0x1);
    let hello = String::from_utf8_lossy(&payload).to_string();
    assert!(hello.contains("yue-launcher"), "hello.ok 不对：{hello}");
    assert!(hello.contains("\"targets\":true"), "hello.ok 没声明支持落点：{hello}");

    // v267: 扩展点「发送到 Link Hub」时先拉目录树。
    hub.set_targets(vec![LinkTargetProfile {
      id: "p1".into(),
      name: "工作".into(),
      groups: vec![LinkTargetGroup {
        id: "g1".into(),
        name: "开发".into(),
        directories: vec![LinkTargetDirectory { id: "d1".into(), name: "工具".into(), count: 3 }],
      }],
    }]);
    stream
      .write_all(&masked_text_frame(r#"{"type":"link-drop.targets","id":"t1"}"#))
      .unwrap();
    let (_, tree) = read_frame(&mut stream).unwrap().expect("没收到 targets.ok");
    let tree = String::from_utf8_lossy(&tree).to_string();
    assert!(tree.contains("link-drop.targets.ok"), "targets.ok 类型不对：{tree}");
    assert!(tree.contains("\"t1\""), "targets.ok 没回带请求 id：{tree}");
    assert!(tree.contains("开发") && tree.contains("工具"), "目录树没带上来：{tree}");

    let items = r#"{"type":"link-drop.items","version":1,"id":"m1","sentAt":"2026-11-21T00:00:00.000Z","items":[{"id":"a1","url":"https://example.com/a","title":"A","sourceType":"tab","capturedAt":"2026-11-21T00:00:00.000Z"},{"id":"a2","url":"https://example.com/b","title":"B","favicon":"data:image/png;base64,AA==","sourceType":"bookmark","bookmarkPath":"书签栏 / 设计","capturedAt":"2026-11-21T00:00:01.000Z"}]}"#;
    stream.write_all(&masked_text_frame(items)).unwrap();
    let (_, ack) = read_frame(&mut stream).unwrap().expect("没收到 ack");
    let ack = String::from_utf8_lossy(&ack).to_string();
    assert!(ack.contains("link-drop.ack"), "ack 类型不对：{ack}");
    assert!(ack.contains("\"m1\""), "ack 没回带批次 id：{ack}");
    assert!(ack.contains("\"accepted\":2"), "ack accepted 不对：{ack}");

    // 再发一遍同样的两条：按 url 去重，条目数不该涨。
    stream.write_all(&masked_text_frame(items)).unwrap();
    let _ = read_frame(&mut stream).unwrap().expect("第二批没 ack");

    let snapshot = hub.snapshot();
    assert_eq!(snapshot.items.len(), 2, "应去重成 2 条：{:?}", snapshot.items);
    assert_eq!(snapshot.unread, 2);
    assert_eq!(snapshot.clients, 1, "连接数应为 1");
    assert_eq!(snapshot.items[0].source_type, "tab");
    assert_eq!(snapshot.items[1].source_label.as_deref(), Some("书签栏 / 设计"));

    let saved = std::fs::read_to_string(&store).expect("没收成 store 文件");
    assert!(saved.contains("example.com/a"), "store 内容不对：{saved}");

    hub.mark_read(None);
    assert_eq!(hub.snapshot().unread, 0);
    let first_id = hub.snapshot().items[0].id.clone();
    hub.remove(&[first_id]);
    assert_eq!(hub.snapshot().items.len(), 1);
    hub.clear();
    assert!(hub.snapshot().items.is_empty());

    let _ = std::fs::remove_dir_all(&dir);
  }

  /// v267: 落点三件套 —— 条目记住目标、重新发送会重置「已落地」、落地回填时间戳。
  #[test]
  fn target_lands_on_item() {
    let dir = std::env::temp_dir().join(format!("yue-link-drop-target-{}", now_ms()));
    let _ = std::fs::create_dir_all(&dir);
    let hub = test_hub(19_791, dir.join("link-drop.json"));

    let target = LinkDropTarget {
      profile_id: "p1".into(),
      profile_name: "工作".into(),
      group_id: "g1".into(),
      group_name: "开发".into(),
      directory_id: "d1".into(),
      directory_name: "工具".into(),
    };
    hub.merge(vec![IncomingItem {
      url: "https://example.com/x".into(),
      title: "X".into(),
      favicon: None,
      source_type: "tab".into(),
      bookmark_path: None,
      captured_at: None,
      target: Some(target.clone()),
    }]);
    let items = hub.snapshot().items;
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].target.as_ref().map(|t| t.directory_name.as_str()), Some("工具"));
    assert!(items[0].landed_at.is_none(), "刚落地的条目不该已经有 landed_at");

    let id = items[0].id.clone();
    assert_eq!(hub.mark_landed(&[id.clone()]), 1, "第一次落地应该算改动");
    let item = hub.snapshot().items.into_iter().next().unwrap();
    assert!(item.landed_at.is_some(), "落地后应回填 landedAt");
    assert!(item.read, "落地后应顺手标已读");
    assert_eq!(hub.mark_landed(&[id]), 0, "重复落地不算改动");

    // 再发一遍同 url 又带落点：目标以这次为准，并重新等待落地。
    let other = LinkDropTarget { directory_id: "d2".into(), directory_name: "文档".into(), ..target };
    hub.merge(vec![IncomingItem {
      url: "https://example.com/x".into(),
      title: "X2".into(),
      favicon: None,
      source_type: "tab".into(),
      bookmark_path: None,
      captured_at: None,
      target: Some(other),
    }]);
    let item = hub.snapshot().items.into_iter().next().unwrap();
    assert_eq!(item.title, "X2");
    assert_eq!(item.target.as_ref().map(|t| t.directory_name.as_str()), Some("文档"));
    assert!(item.landed_at.is_none(), "换目标后应重新等待落地");

    // 空目标（只有 url 没有 group/directory）不算落点，别塞进 target 里。
    hub.merge(vec![IncomingItem {
      url: "https://example.com/y".into(),
      title: "Y".into(),
      favicon: None,
      source_type: "tab".into(),
      bookmark_path: None,
      captured_at: None,
      target: Some(LinkDropTarget::default()),
    }]);
    let y = hub.snapshot().items.into_iter().find(|i| i.url.ends_with("/y")).unwrap();
    assert!(y.target.is_none(), "空目标不该被当成落点：{:?}", y.target);

    let _ = std::fs::remove_dir_all(&dir);
  }
}
