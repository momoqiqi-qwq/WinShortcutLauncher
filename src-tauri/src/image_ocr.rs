//! v199: 图片预览里的「提取文字」。
//!
//! 走 Windows 自带的 OCR 引擎（`Windows.Media.Ocr`）—— 不打包模型、不联网，
//! 能识别哪种语言完全看这台机器装了哪些 OCR 语言包（中文系统一般自带 zh-Hans）。
//!
//! 为什么解码放在 Rust 而不是前端 canvas：图片卡片走 `asset://` 协议，
//! 页面与它不同源，canvas 一旦画上去就被污染，`toDataURL` 直接抛 SecurityError。
//! 所以前端只把「路径 / URL / data URL」交过来，由这边读字节、解码、缩图，
//! 再把 BGRA 像素喂给 WinRT。
//!
//! 缩图不是可选优化：系统 OCR 对大图又慢又容易把整段文字识别成空白，
//! 长边压到 `OCR_MAX_EDGE` 之后既快又准，识别结果里会回传是否缩过。

use std::path::PathBuf;
use std::time::Duration;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::Serialize;

#[path = "ocr_spacing.rs"]
mod spacing;

/// 送进 OCR 引擎前的最长边（像素）。原图更大就等比缩小。
const OCR_MAX_EDGE: u32 = 2600;

/// 网络图片的下载超时。
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(20);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrOutcome {
  /// 按识别顺序拼好的整段文字（行间换行）。
  pub text: String,
  /// 逐行结果，前端用来做「点一行复制一行」。
  pub lines: Vec<String>,
  /// 词级包围盒，坐标是送进引擎那张图的像素（配合 `width`/`height` 归一化成百分比）。
  /// 前端靠它画高亮块、做「框选一段就只复制这一段」。
  pub words: Vec<OcrWordBox>,
  /// v205: 逐字包围盒 —— 前端「取字」用它做「拖到哪选到哪」。
  /// 内置引擎拿的是 CTC 时间步算出来的真框；系统引擎只给词框，这里按字数均分。
  pub chars: Vec<OcrCharBox>,
  /// 引擎实际使用的语言标签，例如 `zh-Hans-CN`；读不到就是空串。
  pub language: String,
  /// 真正送进引擎的像素尺寸（缩过图就是缩小后的）。
  pub width: u32,
  pub height: u32,
  /// 原图太大、识别前被缩过。
  pub downscaled: bool,
}

/// 一个识别出来的词（中文没有空格，所以通常是一两个字的片段）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrWordBox {
  pub text: String,
  pub x: f32,
  pub y: f32,
  pub width: f32,
  pub height: f32,
  /// 属于第几行（对应 `OcrOutcome::lines` 的下标）。
  pub line: usize,
}

/// v205: 一个字符的包围盒。
///
/// 只给「有框的字」：识别引擎没算到位置的字（空格、被门限滤掉的低置信字）
/// 仍然留在 `lines`/`text` 里，只是不能单独点选 —— 与前端的手机截图取字模型一致。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrCharBox {
  pub text: String,
  pub x: f32,
  pub y: f32,
  pub width: f32,
  pub height: f32,
  /// 属于第几行（对应 `OcrOutcome::lines` 的下标）。
  pub line: usize,
}

/// 没有逐字框的引擎（系统 OCR 只给词框）：按字数把词框横向均分。
///
/// 精度不如 CTC 时间步（数字、标点会偏宽），但足够「选到哪复制到哪」。
fn split_word_chars(text: &str, x: f32, y: f32, width: f32, height: f32, line: usize) -> Vec<OcrCharBox> {
  let visible: Vec<char> = text.chars().filter(|item| !item.is_whitespace()).collect();
  if visible.is_empty() || width <= 0.0 || height <= 0.0 {
    return Vec::new();
  }
  let step = width / visible.len() as f32;
  visible
    .into_iter()
    .enumerate()
    .map(|(index, item)| OcrCharBox {
      text: item.to_string(),
      x: x + step * index as f32,
      y,
      width: step,
      height,
      line,
    })
    .collect()
}

/// 提取图片里的文字。
///
/// `source` 接受三种形态：本地文件路径、`http(s)://` 网址、`data:image/...;base64,...`。
#[tauri::command]
pub async fn ocr_image(source: String) -> Result<OcrOutcome, String> {
  crate::blocking::offload(move || recognize_source(&source)).await
}

fn recognize_source(raw: &str) -> Result<OcrOutcome, String> {
  let (rgba, width, height, downscaled) = load_pixels(raw)?;
  let bgra = rgba_to_bgra(&rgba);
  let (text, lines, words, chars, language) = recognize_bgra(&bgra, width, height)?;
  Ok(OcrOutcome {
    text,
    lines,
    words,
    chars,
    language,
    width,
    height,
    downscaled,
  })
}

/// 内置 PP-OCR 引擎（RapidOCR 的同款 PP-OCRv3 模型，随程序打包、不联网）。
///
/// 与系统引擎的分工：中文小字、竖排、艺术字更稳；代价是每次识别都要跑两遍
/// ONNX 推理，比 WinRT 慢，所以放在设置里当可选开关，默认仍走系统引擎。
#[tauri::command]
pub async fn ocr_image_builtin(source: String) -> Result<OcrOutcome, String> {
  crate::blocking::offload(move || recognize_source_builtin(&source)).await
}

#[tauri::command]
pub async fn ocr_image_high(source: String) -> Result<OcrOutcome, String> {
  crate::blocking::offload(move || recognize_source_high(&source)).await
}

#[cfg(feature = "lite-ocr")]
fn recognize_source_high(raw: &str) -> Result<OcrOutcome, String> {
  // The IPC interface and selectable text layer remain available offline.
  // Report the actual engine instead of advertising the absent high-accuracy model.
  let mut outcome = recognize_source_builtin(raw)?;
  outcome.language = "PP-OCR（轻量版内置）".to_string();
  Ok(outcome)
}

#[cfg(not(feature = "lite-ocr"))]
fn recognize_source_high(raw: &str) -> Result<OcrOutcome, String> {
  let (rgba, width, height, downscaled) = load_pixels(raw)?;
  let recognized = crate::ppocr_high::recognize(&rgba, width, height)?;
  assemble_recognized(recognized, width, height, downscaled, "PP-OCRv6 Medium（高精度）")
}

fn recognize_source_builtin(raw: &str) -> Result<OcrOutcome, String> {
  let (rgba, width, height, downscaled) = load_pixels(raw)?;
  let recognized = crate::ppocr::recognize(&rgba, width, height)?;
  assemble_recognized(recognized, width, height, downscaled, "PP-OCR（内置）")
}

fn assemble_recognized(
  recognized: Vec<crate::ppocr::LineResult>,
  width: u32,
  height: u32,
  downscaled: bool,
  language: &str,
) -> Result<OcrOutcome, String> {
  let mut lines = Vec::with_capacity(recognized.len());
  let mut words = Vec::new();
  let mut chars = Vec::new();
  for (index, line) in recognized.iter().enumerate() {
    lines.push(line.text.clone());
    // ppocr 给的是「行内分段」的框，正好当一个词用 —— 前端框选就细到半句。
    for (text, area) in &line.boxes {
      let value = text.trim();
      if value.is_empty() {
        continue;
      }
      words.push(OcrWordBox {
        text: value.to_string(),
        x: area.x,
        y: area.y,
        width: area.width,
        height: area.height,
        line: index,
      });
    }
    // v205: 逐字框（由 CTC 时间步算出），前端「取字」靠它逐字选中。
    for item in &line.chars {
      chars.push(OcrCharBox {
        text: item.text.clone(),
        x: item.area.x,
        y: item.area.y,
        width: item.area.width,
        height: item.area.height,
        line: index,
      });
    }
  }
  if lines.is_empty() {
    return Err("没识别到文字".to_string());
  }
  Ok(OcrOutcome {
    text: lines.join("\n"),
    lines,
    words,
    chars,
    language: language.to_string(),
    width,
    height,
    downscaled,
  })
}

// ---------------------------------------------------------------- 取图 + 解码

fn load_pixels(raw: &str) -> Result<(Vec<u8>, u32, u32, bool), String> {
  let bytes = read_bytes(raw)?;
  let decoded = image::load_from_memory(&bytes)
    .map_err(|error| format!("图片解码失败：{error}"))?;
  let mut rgba = decoded.to_rgba8();
  let mut width = rgba.width();
  let mut height = rgba.height();
  if width == 0 || height == 0 {
    return Err("图片尺寸为 0，没法识别".to_string());
  }

  let longest = width.max(height);
  let mut downscaled = false;
  if longest > OCR_MAX_EDGE {
    let scale = OCR_MAX_EDGE as f32 / longest as f32;
    let next_width = ((width as f32 * scale).round() as u32).max(1);
    let next_height = ((height as f32 * scale).round() as u32).max(1);
    rgba = image::imageops::resize(
      &rgba,
      next_width,
      next_height,
      image::imageops::FilterType::Triangle,
    );
    width = next_width;
    height = next_height;
    downscaled = true;
  }

  Ok((rgba.into_raw(), width, height, downscaled))
}

fn read_bytes(raw: &str) -> Result<Vec<u8>, String> {
  let trimmed = raw.trim();
  if trimmed.is_empty() {
    return Err("没有可识别的图片".to_string());
  }

  if trimmed.starts_with("data:") {
    let payload = trimmed
      .split_once("base64,")
      .map(|(_, rest)| rest)
      .ok_or_else(|| "不支持的 data URL（只认 base64）".to_string())?;
    return BASE64
      .decode(payload.trim())
      .map_err(|error| format!("图片数据解码失败：{error}"));
  }

  if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
    let client = reqwest::blocking::Client::builder()
      .timeout(DOWNLOAD_TIMEOUT)
      .build()
      .map_err(|error| format!("创建下载器失败：{error}"))?;
    let response = client
      .get(trimmed)
      .send()
      .map_err(|error| format!("下载图片失败：{error}"))?;
    if !response.status().is_success() {
      return Err(format!("下载图片失败：HTTP {}", response.status()));
    }
    let bytes = response
      .bytes()
      .map_err(|error| format!("读取图片数据失败：{error}"))?;
    return Ok(bytes.to_vec());
  }

  let file = PathBuf::from(trimmed.trim_matches('"').trim());
  if !file.exists() {
    return Err(format!("图片不存在：{}", file.to_string_lossy()));
  }
  if file.is_dir() {
    return Err(format!("这不是图片文件：{}", file.to_string_lossy()));
  }
  std::fs::read(&file).map_err(|error| format!("读取图片失败：{error}"))
}

/// RGBA8 → BGRA8（WinRT 只吃这个顺序），顺便把 alpha 拉满。
///
/// 预览里的图不靠透明度表达信息，而 `SoftwareBitmap::CreateCopyFromBuffer`
/// 默认按预乘 alpha 解释；统一置 255 就同时避开了「半透明变暗」这类坑。
fn rgba_to_bgra(rgba: &[u8]) -> Vec<u8> {
  let mut out = Vec::with_capacity(rgba.len());
  for pixel in rgba.chunks_exact(4) {
    out.push(pixel[2]);
    out.push(pixel[1]);
    out.push(pixel[0]);
    out.push(255);
  }
  out
}

// ---------------------------------------------------------------- Windows OCR

#[cfg(target_os = "windows")]
fn recognize_bgra(
  bgra: &[u8],
  width: u32,
  height: u32,
) -> Result<(String, Vec<String>, Vec<OcrWordBox>, Vec<OcrCharBox>, String), String> {
  use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
  use windows::Media::Ocr::OcrEngine;
  use windows::Storage::Streams::DataWriter;
  use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

  unsafe {
    // 阻塞线程池的线程没有 COM 公寓；用 MTA。文案识别是纯 WinRT 异步调用，
    // 不需要 STA 的消息泵。已有公寓时这里返回 RPC_E_CHANGED_MODE，忽略即可。
    let _ = CoInitializeEx(None, COINIT_MULTITHREADED);

    let engine = OcrEngine::TryCreateFromUserProfileLanguages().map_err(|error| {
      format!("这台电脑没有可用的 Windows OCR 引擎（可能没装识别语言包）：{error}")
    })?;

    let writer = DataWriter::new().map_err(|error| format!("准备像素缓冲失败：{error}"))?;
    writer
      .WriteBytes(bgra)
      .map_err(|error| format!("写入像素失败：{error}"))?;
    let buffer = writer
      .DetachBuffer()
      .map_err(|error| format!("提交像素缓冲失败：{error}"))?;

    let bitmap = SoftwareBitmap::CreateCopyFromBuffer(
      &buffer,
      BitmapPixelFormat::Bgra8,
      width as i32,
      height as i32,
    )
    .map_err(|error| format!("创建位图失败：{error}"))?;

    let result = engine
      .RecognizeAsync(&bitmap)
      .map_err(|error| format!("OCR 调用失败：{error}"))?
      .get()
      .map_err(|error| format!("OCR 识别失败：{error}"))?;

    let collection = result
      .Lines()
      .map_err(|error| format!("读取识别结果失败：{error}"))?;
    let count = collection.Size().unwrap_or(0);
    let mut lines = Vec::new();
    let mut words = Vec::new();
    let mut chars = Vec::new();
    for index in 0..count {
      let Ok(line) = collection.GetAt(index) else { continue };
      let Ok(text) = line.Text() else { continue };
      let value = text.to_string_lossy().trim().to_string();
      if value.is_empty() {
        continue;
      }
      let line_index = lines.len();
      lines.push(value);

      // 词级包围盒：前端拿它画可框选的高亮块。取不到就算，别让整次识别失败。
      let Ok(line_words) = line.Words() else { continue };
      let word_count = line_words.Size().unwrap_or(0);
      for word_index in 0..word_count {
        let Ok(word) = line_words.GetAt(word_index) else { continue };
        let Ok(word_text) = word.Text() else { continue };
        let word_value = word_text.to_string_lossy().trim().to_string();
        if word_value.is_empty() {
          continue;
        }
        let Ok(rect) = word.BoundingRect() else { continue };
        words.push(OcrWordBox {
          text: word_value.clone(),
          x: rect.X,
          y: rect.Y,
          width: rect.Width,
          height: rect.Height,
          line: line_index,
        });
        // v205: 系统引擎只给词框 → 按字数均分，前端照样能逐字选。
        chars.extend(split_word_chars(
          &word_value,
          rect.X,
          rect.Y,
          rect.Width,
          rect.Height,
          line_index,
        ));
      }
      let spans = words.iter().filter(|word| word.line == line_index).map(|word| spacing::WordSpan {
        text: &word.text, x: word.x, y: word.y, width: word.width, height: word.height,
      }).collect::<Vec<_>>();
      lines[line_index] = spacing::normalize_line(&lines[line_index], &spans);
    }

    let language = engine
      .RecognizerLanguage()
      .ok()
      .and_then(|value| value.LanguageTag().ok())
      .map(|value| value.to_string_lossy())
      .unwrap_or_default();

    Ok((lines.join("\n"), lines, words, chars, language))
  }
}

#[cfg(not(target_os = "windows"))]
fn recognize_bgra(
  _bgra: &[u8],
  _width: u32,
  _height: u32,
) -> Result<(String, Vec<String>, Vec<OcrWordBox>, Vec<OcrCharBox>, String), String> {
  Err("图片文字识别目前只在 Windows 上可用".to_string())
}

#[cfg(test)]
mod tests {
  use super::{rgba_to_bgra, split_word_chars, OCR_MAX_EDGE};

  #[test]
  fn word_chars_split_evenly() {
    let chars = split_word_chars("你好", 10.0, 20.0, 40.0, 16.0, 3);
    assert_eq!(chars.len(), 2);
    assert!((chars[0].x - 10.0).abs() < 1e-6);
    assert!((chars[0].width - 20.0).abs() < 1e-6);
    assert!((chars[1].x - 30.0).abs() < 1e-6);
    assert!((chars[1].height - 16.0).abs() < 1e-6);
    assert_eq!(chars[0].line, 3);
  }

  #[test]
  fn word_chars_skip_spaces() {
    let chars = split_word_chars("a b", 0.0, 0.0, 30.0, 10.0, 0);
    assert_eq!(chars.len(), 2);
    assert_eq!(chars[0].text, "a");
    assert_eq!(chars[1].text, "b");
  }

  #[test]
  fn word_chars_need_size_and_text() {
    assert!(split_word_chars("你好", 0.0, 0.0, 0.0, 10.0, 0).is_empty());
    assert!(split_word_chars("   ", 0.0, 0.0, 10.0, 10.0, 0).is_empty());
  }

  #[test]
  fn converts_rgba_to_bgra_with_full_alpha() {
    let rgba = [10u8, 20, 30, 0, 200, 100, 50, 128];
    let bgra = rgba_to_bgra(&rgba);
    assert_eq!(bgra, vec![30, 20, 10, 255, 50, 100, 200, 255]);
  }

  #[test]
  fn keeps_pixel_count() {
    let rgba = vec![0u8; 4 * 17];
    assert_eq!(rgba_to_bgra(&rgba).len(), 4 * 17);
  }

  #[test]
  fn max_edge_is_sane_for_system_ocr() {
    // 系统 OCR 对超大图又慢又容易识别不出内容，这个上限不能再往上抬。
    assert!((1200..=4000).contains(&OCR_MAX_EDGE));
  }
}
