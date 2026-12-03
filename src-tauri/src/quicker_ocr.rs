//! v232: 可选的外部取字后端 —— 走 Quicker 的本地 HTTP API。
//!
//! Quicker 的 HTTP API（见 docs.getquicker.net「HTTP / WebSocket服务」）只接受
//! copy / paste / inputtext / input / open / action 这几种 operation，**没有 ocr**。
//! 所以取字得绕一步：调用一个「装了识字步骤」的 Quicker 动作（operation=action），
//! 把图片路径当参数传进去，动作结束时把识别文本作为返回值带出来。
//!
//! 前端只管配置和文案（`src/lib/quickerOcr.ts`），真正的请求在这里 ——
//! 走 reqwest 而不是 WebView 的 fetch，省掉跨域和对 `127-0-0-1.lan.quicker.cc` 证书的纠结。

use serde::Serialize;
use serde_json::{json, Value};
use std::time::{Duration, Instant};

/// 文档里的默认端口。
const DEFAULT_PORT: u16 = 668;
/// 正文上限（字节）。我们只发一个文件路径，正常远小于这个数。
const MAX_BODY_BYTES: usize = 32_000;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickerOcrOutcome {
  pub text: String,
  pub line_count: usize,
  pub elapsed_ms: u64,
  pub endpoint: String,
}

fn endpoint(port: u16, secure: bool) -> String {
  let port = if port == 0 { DEFAULT_PORT } else { port };
  if secure {
    // 安全连接时 Quicker 用的是自己的域名（证书按它签的），不是 127.0.0.1。
    format!("https://127-0-0-1.lan.quicker.cc:{port}/api/exec")
  } else {
    format!("http://127.0.0.1:{port}/api/exec")
  }
}

fn build_client(timeout: Duration, secure: bool) -> Result<reqwest::blocking::Client, String> {
  let builder = reqwest::blocking::Client::builder().timeout(timeout);
  // 安全连接可能撞上本机自签/域名证书不合规的情况，这里放行 ——
  // 连接目标只可能是本机的 Quicker，不存在中间人问题。
  let builder = if secure {
    builder.danger_accept_invalid_certs(true)
  } else {
    builder
  };
  builder
    .build()
    .map_err(|error| format!("创建 HTTP 客户端失败：{error}"))
}

/// 把回包翻译成错误信息。成败只看 JSON 里的 `ok`（HTTP 200 也可能是失败）。
fn describe_failure(status: u16, payload: Option<&Value>) -> String {
  if let Some(error) = payload.and_then(|value| value.get("error")) {
    let code = error
      .get("code")
      .and_then(Value::as_str)
      .unwrap_or_default()
      .to_string();
    let message = error
      .get("message")
      .and_then(Value::as_str)
      .unwrap_or_default()
      .to_string();
    if code == "WAIT_TIMEOUT" {
      return "Quicker 动作超时：把「最长等待」调大，或检查动作里是不是停在确认框上".to_string();
    }
    if !message.is_empty() {
      return if code.is_empty() {
        message
      } else {
        format!("{message}（{code}）")
      };
    }
    if !code.is_empty() {
      return code;
    }
  }
  match status {
    400 => "Quicker 拒绝了请求（400）：动作 ID 或参数不对".to_string(),
    401 => "令牌不对（401）：回 Quicker 设置里重新生成并粘贴".to_string(),
    403 => "Quicker 只允许本机访问（403）：把「允许其他设备访问」关掉".to_string(),
    404 => "HTTP API 没开或地址不对（404）：检查是否已启用并点了「应用设置」".to_string(),
    405 => "只接受 POST（405）".to_string(),
    413 => "请求正文超过 32KB（413）".to_string(),
    429 => "Quicker 正忙（429）：稍等一下再试".to_string(),
    503 => "Quicker 服务退出了（503）：确认 Quicker 还在运行".to_string(),
    _ => format!("Quicker 请求失败（HTTP {status}）"),
  }
}

fn read_text(payload: &Value) -> Option<(String, usize)> {
  if payload.get("ok").and_then(Value::as_bool) != Some(true) {
    return None;
  }
  let data = payload.get("result")?.get("data")?;
  let text = match data {
    Value::String(value) => value.clone(),
    Value::Array(items) => items
      .iter()
      .filter_map(Value::as_str)
      .collect::<Vec<_>>()
      .join("\n"),
    _ => return None,
  };
  let text = text.replace("\r\n", "\n");
  let text = text.trim().to_string();
  if text.is_empty() {
    return None;
  }
  let line_count = text
    .lines()
    .filter(|line| !line.trim().is_empty())
    .count();
  Some((text, line_count))
}

fn post_action(
  source: &str,
  port: u16,
  secure: bool,
  token: &str,
  action: &str,
  max_wait_ms: u64,
) -> Result<(String, u16, Option<Value>), String> {
  let token = token.trim();
  let action = action.trim();
  if token.is_empty() {
    return Err("还没填 Quicker 令牌：设置 → 连接 → HTTP / WebSocket服务 → 生成令牌".to_string());
  }
  if action.is_empty() {
    return Err("还没填 Quicker 动作 ID：填动作库里那个 OCR 动作的 ID".to_string());
  }

  let wait = max_wait_ms.clamp(1_000, 60_000);
  let body = json!({
    "operation": "action",
    "action": action,
    "data": source,
    "wait": true,
    "maxWaitMs": wait,
    "dataType": "text",
    "source": "yue-launcher",
  });
  let encoded = serde_json::to_string(&body).map_err(|error| format!("拼请求失败：{error}"))?;
  if encoded.len() > MAX_BODY_BYTES {
    return Err(format!(
      "请求正文 {} 字节，超过 Quicker 的 {} 字节上限",
      encoded.len(),
      MAX_BODY_BYTES
    ));
  }

  let url = endpoint(port, secure);
  let client = build_client(Duration::from_millis(wait + 15_000), secure)?;
  let response = client
    .post(&url)
    .header("Authorization", format!("Bearer {token}"))
    .header("Content-Type", "application/json")
    .body(encoded)
    .send()
    .map_err(|error| format!("连不上 Quicker（{url}）：{error}"))?;

  let status = response.status().as_u16();
  let raw = response
    .text()
    .map_err(|error| format!("读取 Quicker 回包失败：{error}"))?;
  let parsed: Option<Value> = serde_json::from_str(&raw).ok();
  Ok((url, status, parsed))
}

fn run_ocr(
  source: &str,
  port: u16,
  secure: bool,
  token: &str,
  action: &str,
  max_wait_ms: u64,
) -> Result<QuickerOcrOutcome, String> {
  let started = Instant::now();
  let (url, status, parsed) = post_action(source, port, secure, token, action, max_wait_ms)?;

  let (text, line_count) = match parsed.as_ref().and_then(read_text) {
    Some(result) => result,
    None => {
      let detail = parsed
        .as_ref()
        .map(|value| describe_failure(status, Some(value)))
        .unwrap_or_else(|| {
          if status >= 400 {
            describe_failure(status, None)
          } else {
            "Quicker 动作跑完了，但没带回文字 —— 检查动作里是否把识别结果设为返回值".to_string()
          }
        });
      return Err(detail);
    }
  };

  Ok(QuickerOcrOutcome {
    text,
    line_count,
    elapsed_ms: started.elapsed().as_millis() as u64,
    endpoint: url,
  })
}

/// v233：只要动作跑通，不要求它把文字带回来。
///
/// 「剪贴板取回」模式用它 —— 图已经由前端放进剪贴板，动作库里现成的 OCR 动作
/// 自己去读剪贴板、把识别结果再复制回剪贴板；文字由前端读，这里只保证动作确实跑完了。
fn run_action_only(
  source: &str,
  port: u16,
  secure: bool,
  token: &str,
  action: &str,
  max_wait_ms: u64,
) -> Result<String, String> {
  let started = Instant::now();
  let (url, status, parsed) = post_action(source, port, secure, token, action, max_wait_ms)?;
  let ok = parsed
    .as_ref()
    .and_then(|value| value.get("ok").and_then(Value::as_bool))
    .unwrap_or(false);
  if !ok {
    return Err(match parsed.as_ref() {
      Some(value) => describe_failure(status, Some(value)),
      None => describe_failure(status, None),
    });
  }
  Ok(format!(
    "动作跑完了（{} ms，{url}）",
    started.elapsed().as_millis()
  ))
}

#[tauri::command]
pub async fn quicker_ocr(
  source: String,
  port: u16,
  secure: bool,
  token: String,
  action: String,
  max_wait_ms: u64,
) -> Result<QuickerOcrOutcome, String> {
  crate::blocking::offload(move || {
    run_ocr(&source, port, secure, &token, &action, max_wait_ms)
  })
  .await
}

/// v233：剪贴板取回模式 —— 只跑动作，不看返回值。
/// 文字由前端从剪贴板读（Quicker 的现成 OCR 动作几乎都会把结果复制到剪贴板）。
#[tauri::command]
pub async fn quicker_action(
  source: String,
  port: u16,
  secure: bool,
  token: String,
  action: String,
  max_wait_ms: u64,
) -> Result<String, String> {
  crate::blocking::offload(move || {
    run_action_only(&source, port, secure, &token, &action, max_wait_ms)
  })
  .await
}

/// 连通性自检：故意发一个空正文。
/// 400 = 服务通了、令牌也过了（只是缺必填字段）；401/404 才是真问题。
/// 这样测一次不会去动剪贴板、也不会真的触发一次识字。
#[tauri::command]
pub async fn quicker_ocr_probe(port: u16, secure: bool, token: String) -> Result<String, String> {
  crate::blocking::offload(move || {
    let token = token.trim().to_string();
    if token.is_empty() {
      return Err("还没填 Quicker 令牌".to_string());
    }
    let url = endpoint(port, secure);
    let client = build_client(Duration::from_secs(10), secure)?;
    let response = client
      .post(&url)
      .header("Authorization", format!("Bearer {token}"))
      .header("Content-Type", "application/json")
      .body("{}")
      .send()
      .map_err(|error| format!("连不上 Quicker（{url}）：{error}"))?;
    let status = response.status().as_u16();
    let raw = response.text().unwrap_or_default();
    let parsed: Option<Value> = serde_json::from_str(&raw).ok();
    match status {
      400 => Ok(format!("服务通了，令牌有效（{url}）")),
      _ => {
        if let Some(value) = parsed.as_ref() {
          let has_error = value.get("error").is_some();
          if !has_error && value.get("ok").and_then(Value::as_bool) == Some(true) {
            return Ok(format!("服务通了（{url}）"));
          }
        }
        Err(describe_failure(status, parsed.as_ref()))
      }
    }
  })
  .await
}
