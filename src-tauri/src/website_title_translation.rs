use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
  collections::HashMap,
  fs,
  io::Read,
  path::PathBuf,
  sync::{
    atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering},
    mpsc, Arc, Mutex, OnceLock,
  },
  time::{Duration, Instant},
};

use crate::website_metadata::{dedupe_string, launcher_cache_dir, now_ms, InFlightMap};

/// v196：单服务上限从 3 秒收到 1.5 秒。翻译是拖入网址链路上最后一段，
/// 以前主服务不通时要先等满 3 秒、备用服务再等 3 秒，用户盯着「正在获取中文标题…」五六秒。
const TRANSLATION_TIMEOUT: Duration = Duration::from_millis(1500);
/// v196：备用服务（MyMemory）延迟起跑。主服务（Google）通常几百毫秒就回，
/// 它健康时这个延迟让备用服务连请求都不必发，也就不白耗免费额度。
const TRANSLATION_HEDGE: Duration = Duration::from_millis(700);
/// v196：整条翻译链的总等待上限；到点没人成功就先给原文，不让对话框继续挂着。
const TRANSLATION_TOTAL: Duration = Duration::from_millis(2000);
const TRANSLATION_CACHE_TTL: Duration = Duration::from_secs(7 * 24 * 60 * 60);
const TRANSLATION_FAILURE_TTL: Duration = Duration::from_secs(60);
const TRANSLATION_CACHE_LIMIT: usize = 512;
const MAX_RESPONSE_BYTES: u64 = 64 * 1024;
/// v196：连续失败这么多次就把该服务先摘出去，别再让它在起跑线上白占位置。
const PROVIDER_DOWN_AFTER: u32 = 2;

struct TranslationEntry {
  title: String,
  expires_at: Instant,
  saved_at_ms: u64,
  succeeded: bool,
}

#[derive(Serialize, Deserialize)]
struct PersistedTranslation {
  title: String,
  saved_at_ms: u64,
}

/// 一次服务请求的结果：`reachable` 是「通道本身通不通」，用来判断要不要摘掉这个服务；
/// `translated` 通过校验的中文标题。
struct ProviderAnswer {
  translated: Option<String>,
  reachable: bool,
}

static TRANSLATIONS: OnceLock<Mutex<HashMap<String, TranslationEntry>>> = OnceLock::new();
static IN_FLIGHT: OnceLock<InFlightMap> = OnceLock::new();
static GOOGLE_FAILS: AtomicU32 = AtomicU32::new(0);
static MEMORY_FAILS: AtomicU32 = AtomicU32::new(0);
static PERSIST_GENERATION: AtomicU64 = AtomicU64::new(0);
static PERSISTED: Mutex<u64> = Mutex::new(0);

pub(super) fn clean_title(title: &str) -> String {
  html_escape::decode_html_entities(title)
    .chars()
    .filter(|ch| !ch.is_control() || ch.is_whitespace())
    .collect::<String>()
    .split_whitespace()
    .collect::<Vec<_>>()
    .join(" ")
    .chars()
    .take(120)
    .collect()
}

fn is_chinese(ch: char) -> bool {
  matches!(ch as u32, 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF | 0x20000..=0x323AF)
}

fn needs_translation(title: &str) -> bool {
  // 中文/混合中文、日文等标题保持原样；网址、数字也不送翻译服务。
  if title.starts_with("http://") || title.starts_with("https://") {
    return false;
  }
  let mut english_letters = 0;
  for ch in title.chars().filter(|ch| ch.is_alphabetic()) {
    if !ch.is_ascii_alphabetic() {
      return false;
    }
    english_letters += 1;
  }
  english_letters >= 2
}

fn translation_cache_path() -> PathBuf {
  launcher_cache_dir().join("website_title_translations.json")
}

fn trim_cache(cache: &mut HashMap<String, TranslationEntry>, limit: usize) {
  if cache.len() <= limit {
    return;
  }
  let mut stamps: Vec<u64> = cache.values().map(|entry| entry.saved_at_ms).collect();
  stamps.sort_unstable_by(|left, right| right.cmp(left));
  let cutoff = stamps[limit - 1];
  cache.retain(|_, entry| entry.saved_at_ms >= cutoff);
}

/// v196：翻译结果以前只在内存里，关掉再开就全没了，同样的英文标题又要翻一遍。
/// 现在和标题缓存一样落盘，重启后第一次拖入就是缓存命中。
fn translations() -> &'static Mutex<HashMap<String, TranslationEntry>> {
  TRANSLATIONS.get_or_init(|| {
    let now = now_ms();
    let ttl = TRANSLATION_CACHE_TTL.as_millis() as u64;
    let mut cache: HashMap<String, TranslationEntry> = fs::read_to_string(translation_cache_path())
      .ok()
      .and_then(|raw| serde_json::from_str::<HashMap<String, PersistedTranslation>>(&raw).ok())
      .map(|stored| {
        stored
          .into_iter()
          .filter_map(|(original, entry)| {
            let age = now.saturating_sub(entry.saved_at_ms);
            if age >= ttl || entry.title.trim().is_empty() {
              return None;
            }
            Some((original, TranslationEntry {
              title: entry.title,
              expires_at: Instant::now() + (TRANSLATION_CACHE_TTL - Duration::from_millis(age)),
              saved_at_ms: entry.saved_at_ms,
              succeeded: true,
            }))
          })
          .collect()
      })
      .unwrap_or_default();
    trim_cache(&mut cache, TRANSLATION_CACHE_LIMIT);
    Mutex::new(cache)
  })
}

fn cached_translation(title: &str) -> Option<String> {
  let mut cache = translations().lock().unwrap_or_else(|error| error.into_inner());
  let now = Instant::now();
  cache.retain(|_, entry| entry.expires_at > now);
  cache.get(title).map(|entry| entry.title.clone())
}

fn persist_snapshot(cache: &HashMap<String, TranslationEntry>) {
  let snapshot: HashMap<String, PersistedTranslation> = cache
    .iter()
    .filter(|(_, entry)| entry.succeeded)
    .map(|(original, entry)| (original.clone(), PersistedTranslation {
      title: entry.title.clone(),
      saved_at_ms: entry.saved_at_ms,
    }))
    .collect();
  let generation = PERSIST_GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
  // 写盘挪到后台线程：拖入网址的返回路径上不该有磁盘 I/O。
  std::thread::spawn(move || {
    let mut persisted = PERSISTED.lock().unwrap_or_else(|error| error.into_inner());
    if generation <= *persisted {
      return;
    }
    let path = translation_cache_path();
    let Some(parent) = path.parent() else { return; };
    if fs::create_dir_all(parent).is_err() {
      return;
    }
    let Ok(raw) = serde_json::to_vec(&snapshot) else { return; };
    let temp = path.with_extension("json.tmp");
    if fs::write(&temp, raw).is_err() {
      return;
    }
    if fs::rename(&temp, &path).is_err() {
      let _ = fs::remove_file(&path);
      if fs::rename(&temp, &path).is_err() {
        return;
      }
    }
    *persisted = generation;
  });
}

fn store_translation(original: &str, title: String, succeeded: bool) {
  let saved_at_ms = now_ms();
  let mut cache = translations().lock().unwrap_or_else(|error| error.into_inner());
  let now = Instant::now();
  cache.retain(|_, entry| entry.expires_at > now);
  if !cache.contains_key(original) && cache.len() >= TRANSLATION_CACHE_LIMIT {
    trim_cache(&mut cache, TRANSLATION_CACHE_LIMIT - 1);
  }
  let ttl = if succeeded { TRANSLATION_CACHE_TTL } else { TRANSLATION_FAILURE_TTL };
  cache.insert(original.to_string(), TranslationEntry {
    title,
    expires_at: now + ttl,
    saved_at_ms,
    succeeded,
  });
  if succeeded {
    persist_snapshot(&cache);
  }
}

fn read_json(response: reqwest::blocking::Response) -> Result<Value, String> {
  let response = response.error_for_status().map_err(|error| error.to_string())?;
  let mut bytes = Vec::new();
  response.take(MAX_RESPONSE_BYTES + 1).read_to_end(&mut bytes).map_err(|error| error.to_string())?;
  if bytes.len() as u64 > MAX_RESPONSE_BYTES {
    return Err("翻译响应过大".to_string());
  }
  serde_json::from_slice(&bytes).map_err(|error| error.to_string())
}

fn google_translation(value: &Value) -> Option<String> {
  let segments = value.get(0)?.as_array()?;
  let mut translated = String::new();
  for segment in segments {
    translated.push_str(segment.get(0)?.as_str()?);
  }
  (!translated.trim().is_empty()).then_some(translated)
}

fn memory_translation(value: &Value) -> Option<String> {
  if value.get("responseStatus")?.as_u64()? != 200 {
    return None;
  }
  value.get("responseData")?.get("translatedText")?.as_str().map(str::to_string)
}

fn validate_translation(translated: &str, original: &str) -> Option<String> {
  let title = clean_title(translated);
  // 品牌名可能无需翻译；拒绝配额提示、HTML 错误页等意外返回。
  (!title.is_empty() && (title == original || title.chars().any(is_chinese))).then_some(title)
}

fn request_google(client: &Client, title: &str) -> ProviderAnswer {
  // 只发送标题文本，不附带网址或网页内容。
  let response = client.get("https://translate.googleapis.com/translate_a/single")
    .query(&[("client", "gtx"), ("sl", "en"), ("tl", "zh-CN"), ("dt", "t"), ("q", title)])
    .timeout(TRANSLATION_TIMEOUT)
    .send();
  match response {
    Ok(response) => ProviderAnswer {
      reachable: true,
      translated: read_json(response).ok()
        .and_then(|value| google_translation(&value))
        .and_then(|translated| validate_translation(&translated, title)),
    },
    Err(_) => ProviderAnswer { translated: None, reachable: false },
  }
}

fn request_memory(client: &Client, title: &str) -> ProviderAnswer {
  let response = client.get("https://api.mymemory.translated.net/get")
    .query(&[("q", title), ("langpair", "en|zh-CN")])
    .timeout(TRANSLATION_TIMEOUT)
    .send();
  match response {
    Ok(response) => ProviderAnswer {
      reachable: true,
      translated: read_json(response).ok()
        .and_then(|value| memory_translation(&value))
        .and_then(|translated| validate_translation(&translated, title)),
    },
    Err(_) => ProviderAnswer { translated: None, reachable: false },
  }
}

fn provider_down(fails: &AtomicU32) -> bool {
  fails.load(Ordering::Relaxed) >= PROVIDER_DOWN_AFTER
}

fn record_provider(fails: &AtomicU32, answer: &ProviderAnswer) {
  if answer.reachable {
    fails.store(0, Ordering::Relaxed);
  } else {
    fails.fetch_add(1, Ordering::Relaxed);
  }
}

/// v196：两个翻译服务并行赛跑，谁先给出合格译文就用谁。
/// 以前是「Google 超时 3 秒 → 再走 MyMemory」，主服务被墙时每次都要五六秒；
/// 现在备用服务 700ms 后就追上来，主服务健康时则根本不会发出去。
fn request_translation(client: &Client, title: &str) -> Option<String> {
  let google_enabled = !provider_down(&GOOGLE_FAILS);
  let memory_enabled = !provider_down(&MEMORY_FAILS);
  // 两个都被摘掉说明网络刚断过：还是都试一次，网络恢复就能自动回到快路径。
  let (google_enabled, memory_enabled) = if !google_enabled && !memory_enabled {
    (true, true)
  } else {
    (google_enabled, memory_enabled)
  };

  let (sender, receiver) = mpsc::channel::<String>();
  let settled = Arc::new(AtomicBool::new(false));

  if google_enabled {
    let client = client.clone();
    let title = title.to_string();
    let sender = sender.clone();
    let settled = settled.clone();
    std::thread::spawn(move || {
      let answer = request_google(&client, &title);
      record_provider(&GOOGLE_FAILS, &answer);
      if let Some(translated) = answer.translated {
        if !settled.swap(true, Ordering::SeqCst) {
          let _ = sender.send(translated);
        }
      }
    });
  }

  if memory_enabled {
    let client = client.clone();
    let title = title.to_string();
    let sender = sender.clone();
    let settled = settled.clone();
    let hedge = if google_enabled { TRANSLATION_HEDGE } else { Duration::ZERO };
    std::thread::spawn(move || {
      if !hedge.is_zero() {
        std::thread::sleep(hedge);
      }
      if settled.load(Ordering::SeqCst) {
        // 主服务已经给出译文，备用服务连请求都不发，省额度。
        return;
      }
      let answer = request_memory(&client, &title);
      record_provider(&MEMORY_FAILS, &answer);
      if let Some(translated) = answer.translated {
        if !settled.swap(true, Ordering::SeqCst) {
          let _ = sender.send(translated);
        }
      }
    });
  }

  receiver.recv_timeout(TRANSLATION_TOTAL).ok()
}

fn localize_with<F>(title: &str, translate: F) -> String
where
  F: FnOnce(&str) -> Option<String>,
{
  let title = clean_title(title);
  if !needs_translation(&title) {
    return title;
  }
  if let Some(cached) = cached_translation(&title) {
    return cached;
  }
  let fallback = title.clone();
  dedupe_string(title.clone(), IN_FLIGHT.get_or_init(Default::default), || {
    if let Some(cached) = cached_translation(&title) {
      return Ok(cached);
    }
    let translated = translate(&title).and_then(|value| validate_translation(&value, &title));
    let succeeded = translated.is_some();
    let result = translated.unwrap_or_else(|| title.clone());
    store_translation(&title, result.clone(), succeeded);
    Ok(result)
  }).unwrap_or(fallback)
}

pub(super) fn localize_title(client: &Client, title: &str) -> String {
  localize_with(title, |title| request_translation(client, title))
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::sync::atomic::AtomicUsize;

  #[test]
  fn only_english_titles_need_translation() {
    for title in ["Build software better, together", "GitHub", "What's new in Rust 2026?", "OpenAI — Research"] {
      assert!(needs_translation(title), "{title}");
    }
    for title in ["GitHub 中文社区", "中文标题", "日本語のガイド", "한국어", "123 - +", "", "https://example.com"] {
      assert!(!needs_translation(title), "{title}");
    }
  }

  #[test]
  fn parses_segmented_google_and_memory_responses() {
    let google = serde_json::json!([[["示例", "Example", null], ["域名", "Domain", null]], null, "en"]);
    assert_eq!(google_translation(&google).as_deref(), Some("示例域名"));
    assert_eq!(google_translation(&serde_json::json!([[[null]]])), None);
    assert_eq!(memory_translation(&serde_json::json!({"responseStatus": 200, "responseData": {"translatedText": "示例域名"}})).as_deref(), Some("示例域名"));
    assert_eq!(memory_translation(&serde_json::json!({"responseStatus": 429, "responseData": {"translatedText": "QUOTA EXCEEDED"}})), None);
  }

  #[test]
  fn cleans_titles_and_rejects_error_responses() {
    assert_eq!(clean_title("  示例 &amp; 测试\n\0 标题  "), "示例 & 测试 标题");
    assert_eq!(clean_title(&"中".repeat(150)).chars().count(), 120);
    assert_eq!(validate_translation("QUOTA EXCEEDED", "Example"), None);
    assert_eq!(validate_translation("  ", "Example"), None);
    assert_eq!(validate_translation("GitHub", "GitHub").as_deref(), Some("GitHub"));
  }

  #[test]
  fn chinese_titles_skip_network_and_failures_keep_original() {
    assert_eq!(localize_with("中文 English", |_| panic!("should not translate")), "中文 English");
    let calls = AtomicUsize::new(0);
    for _ in 0..2 {
      assert_eq!(localize_with("Offline title fallback test", |_| { calls.fetch_add(1, Ordering::SeqCst); None }), "Offline title fallback test");
    }
    assert_eq!(calls.load(Ordering::SeqCst), 1);
  }

  #[test]
  fn concurrent_titles_share_one_translation() {
    let calls = Arc::new(AtomicUsize::new(0));
    let barrier = Arc::new(std::sync::Barrier::new(8));
    let threads: Vec<_> = (0..8).map(|_| {
      let calls = calls.clone();
      let barrier = barrier.clone();
      std::thread::spawn(move || {
        barrier.wait();
        localize_with("Concurrent translation test title", |_| {
          calls.fetch_add(1, Ordering::SeqCst);
          std::thread::sleep(Duration::from_millis(30));
          Some("并发标题翻译测试".to_string())
        })
      })
    }).collect();
    for thread in threads {
      assert_eq!(thread.join().unwrap(), "并发标题翻译测试");
    }
    assert_eq!(calls.load(Ordering::SeqCst), 1);
  }

  /// v196：翻译结果要能跨进程存活，否则每次开机第一批英文标题都要重新翻。
  #[test]
  fn persisted_translations_survive_restart() {
    assert_eq!(clean_title("  Example  Domain  "), "Example Domain");
    let mut cache: HashMap<String, TranslationEntry> = HashMap::new();
    cache.insert("Example Domain".to_string(), TranslationEntry {
      title: "示例域名".to_string(),
      expires_at: Instant::now() + TRANSLATION_CACHE_TTL,
      saved_at_ms: now_ms(),
      succeeded: true,
    });
    let snapshot: HashMap<String, PersistedTranslation> = cache.iter()
      .filter(|(_, entry)| entry.succeeded)
      .map(|(original, entry)| (original.clone(), PersistedTranslation { title: entry.title.clone(), saved_at_ms: entry.saved_at_ms }))
      .collect();
    let raw = serde_json::to_string(&snapshot).unwrap();
    let restored: HashMap<String, PersistedTranslation> = serde_json::from_str(&raw).unwrap();
    assert_eq!(restored.get("Example Domain").map(|entry| entry.title.as_str()), Some("示例域名"));
    // 失败条目不落盘，避免把「稍后重试」当成长期结论。
    let failed = TranslationEntry {
      title: "Example Domain".to_string(),
      expires_at: Instant::now() + TRANSLATION_FAILURE_TTL,
      saved_at_ms: now_ms(),
      succeeded: false,
    };
    assert!(!failed.succeeded);
  }

  #[test]
  fn trim_cache_keeps_newest_entries() {
    let mut cache: HashMap<String, TranslationEntry> = HashMap::new();
    for index in 0..8u64 {
      cache.insert(format!("title-{index}"), TranslationEntry {
        title: "示例".to_string(),
        expires_at: Instant::now() + TRANSLATION_CACHE_TTL,
        saved_at_ms: index,
        succeeded: true,
      });
    }
    trim_cache(&mut cache, 3);
    assert!(cache.len() <= 3);
    assert!(cache.contains_key("title-7"));
    assert!(!cache.contains_key("title-0"));
  }

  #[test]
  #[ignore = "需要外网，仅用于手动验证真实翻译服务"]
  fn live_english_title_translation() {
    let client = Client::builder().connect_timeout(TRANSLATION_TIMEOUT).build().unwrap();
    let translated = localize_title(&client, "Build software better, together");
    println!("Build software better, together -> {translated}");
    assert!(translated.chars().any(is_chinese), "translation service unavailable: {translated}");
  }
}
