//! v200: 内置 PP-OCR 识别引擎（PaddleOCR 的检测 + 识别两个 ONNX）。
//!
//! 为什么要它：系统 OCR（`Windows.Media.Ocr`）零体积，但精度天花板由系统语言包决定 ——
//! 小字、暗底白字、艺术字容易掉。这里换成 PaddleOCR 的中文模型，模型直接编进 exe，
//! 依旧不联网、不带 dll。
//!
//! 流程：原图 → det（DBNet 概率图）→ 二值化 + 连通域 + 行合并 → 逐行裁图 → rec → CTC 解码。
//! 为了让「框选复制」有字级粒度，行的识别文本会按垂直投影切出的小段宽度再分配回去。

mod decode;
mod postprocess;

pub use decode::CharTable;
pub use postprocess::TextBox;

use std::sync::{Mutex, OnceLock};

use tract_onnx::prelude::*;

/// PaddleOCR PP-OCRv3 的中文检测模型。
const DET_MODEL: &[u8] = include_bytes!("../../models/ppocr_det.onnx");
/// PaddleOCR PP-OCRv3 的中文识别模型。
const REC_MODEL: &[u8] = include_bytes!("../../models/ppocr_rec.onnx");
/// 识别模型的字符表（从 rec 模型的 metadata 里取出，一行一个字符）。
const REC_KEYS: &str = include_str!("../../models/ppocr_keys.txt");

/// 送进 det 的短边目标（PaddleOCR 的 `limit_side_len`，`limit_type: min`）。
const DET_LIMIT_SIDE: u32 = 736;
/// 长边上限：再大就按长边缩，免得一张 4K 截图把 CPU 拖住。
const DET_MAX_SIDE: u32 = 1600;
/// 概率图二值化阈值（PaddleOCR 默认 0.3）。
const DET_THRESHOLD: f32 = 0.3;
/// 连通块至少这么多像素才算字（滤掉噪点）。
const DET_MIN_AREA: usize = 6;
/// 同行两段的间隙容忍度，按行高算 —— 超过就当成两个独立文本块。
// 英文单词间距（≈1.7×行高）也要合进同一行，1.2 会把 Yue Launcher 拆成两行。
const LINE_GAP_RATIO: f32 = 2.2;
/// rec 输入宽度：固定 320（PaddleOCR 的单张默认宽度）。
/// 固定的好处是 rec 计划只需编译一次；内容按比例缩进左侧，右侧补 0，
/// 多出来的帧解出来是 blank / 空格，`trim` 掉就行。
const REC_WIDTH: u32 = 320;
/// rec 输入高度固定 48。
const REC_HEIGHT: u32 = 48;
/// rec 内容最窄也要留 8 像素，否则缩成一条线识别不出东西。
const REC_MIN_WIDTH: u32 = 8;

/// 一次识别出来的一行字。
#[derive(Debug, Clone)]
pub struct LineResult {
  pub text: String,
  /// 行内的小段（文字 + 原图像素坐标），前端用它做「框选只复制这一段」。
  pub boxes: Vec<(String, TextBox)>,
  /// v205: 逐字框（文字 + 原图像素坐标），前端「取字」靠它做到拖到哪选到哪。
  pub chars: Vec<CharBox>,
}

/// 一个字符在原图上的包围盒。
#[derive(Debug, Clone)]
pub struct CharBox {
  pub text: String,
  pub area: TextBox,
}

/// 一次 rec 的完整结果：文本 + 每字落在第几帧 + 帧总数 + 内容实际占的输入宽度。
///
/// 后三项专门给逐字框用：`(frame + 0.5) / frames` 就是字在行内的相对横向位置，
/// 再乘 `REC_WIDTH / content_width` 折回内容区（右侧补 0 的那部分是 blank）。
struct PieceResult {
  text: String,
  char_steps: Vec<usize>,
  frames: usize,
  content_width: u32,
}

type Plan = SimplePlan<TypedFact, Box<dyn TypedOp>, TypedModel>;

struct Engine {
  /// det 的输入尺寸跟着图片走，所以按「当前尺寸」缓存一份编译好的图；
  /// 尺寸变了就重建（det 只有 2.4 MB，重建比维护符号维省心）。
  det: Option<(u32, u32, Plan)>,
  rec: Plan,
  table: CharTable,
}

impl Engine {
  fn ensure_det(&mut self, width: u32, height: u32) -> Result<(), String> {
    if let Some((cached_width, cached_height, _)) = &self.det {
      if *cached_width == width && *cached_height == height {
        return Ok(());
      }
    }
    let plan = build_plan(DET_MODEL, "检测模型", width, height)?;
    self.det = Some((width, height, plan));
    Ok(())
  }

  fn det_plan(&self) -> Result<&Plan, String> {
    self
      .det
      .as_ref()
      .map(|(_, _, plan)| plan)
      .ok_or_else(|| "检测模型还没准备好".to_string())
  }
}

fn engine() -> Result<&'static Mutex<Engine>, String> {
  static ENGINE: OnceLock<Result<Mutex<Engine>, String>> = OnceLock::new();
  ENGINE
    .get_or_init(|| {
      let rec = build_plan(REC_MODEL, "识别模型", REC_WIDTH, REC_HEIGHT)?;
      let table = CharTable::from_keys(REC_KEYS);
      if table.is_empty() {
        return Err("识别模型的字符表是空的".to_string());
      }
      Ok(Mutex::new(Engine {
        det: None,
        rec,
        table,
      }))
    })
    .as_ref()
    .map_err(|error| error.clone())
}

fn build_plan(model: &[u8], label: &str, width: u32, height: u32) -> Result<Plan, String> {
  let mut cursor = std::io::Cursor::new(model);
  let parsed = tract_onnx::onnx()
    .model_for_read(&mut cursor)
    .map_err(|error| format!("加载{label}失败：{error}"))?;
  let shaped = parsed
    .with_input_fact(
      0,
      f32::fact([1, 3, height as usize, width as usize]).into(),
    )
    .map_err(|error| format!("设置{label}输入尺寸失败：{error}"))?;
  let optimized = shaped
    .into_optimized()
    .map_err(|error| format!("优化{label}失败：{error}"))?;
  optimized
    .into_runnable()
    .map_err(|error| format!("准备{label}失败：{error}"))
}

/// 识别整张图。`rgba` 是 RGBA8 像素，`width`/`height` 是它的尺寸。
pub fn recognize(rgba: &[u8], width: u32, height: u32) -> Result<Vec<LineResult>, String> {
  if width == 0 || height == 0 || rgba.len() < (width as usize * height as usize * 4) {
    return Err("图片像素数据不完整".to_string());
  }

  let holder = engine()?;
  let mut guard = holder
    .lock()
    .map_err(|_| "识别引擎被占用后异常退出，重开一次预览再试".to_string())?;
  let engine = &mut *guard;

  let (det_data, det_width, det_height, scale) = det_input(rgba, width, height);
  engine.ensure_det(det_width, det_height)?;
  let det_tensor = Tensor::from_shape(
    &[1, 3, det_height as usize, det_width as usize],
    &det_data,
  )
  .map_err(|error| format!("准备检测输入失败：{error}"))?;
  let det_outputs = engine
    .det_plan()?
    .run(tvec!(det_tensor.into()))
    .map_err(|error| format!("文字检测失败：{error}"))?;
  let prob = det_outputs
    .first()
    .ok_or_else(|| "文字检测没有输出".to_string())?
    .to_array_view::<f32>()
    .map_err(|error| format!("读取检测结果失败：{error}"))?
    .iter()
    .copied()
    .collect::<Vec<f32>>();

  let mask = postprocess::binarize(&prob, DET_THRESHOLD);
  let blocks = postprocess::connected_boxes(
    &mask,
    det_width as usize,
    det_height as usize,
    DET_MIN_AREA,
  );
  let lines = postprocess::group_lines(blocks, LINE_GAP_RATIO);

  let mut results = Vec::new();
  for line in lines {
    // det 坐标 → 原图坐标。
    let scaled = TextBox::new(
      line.x / scale,
      line.y / scale,
      line.width / scale,
      line.height / scale,
    );
    let padded = scaled.expand(1.6, width as usize, height as usize);
    let Some((crop, crop_x, crop_y, crop_width, crop_height)) =
      crop_rgba(rgba, width, height, &padded)
    else {
      continue;
    };
    let piece = recognize_piece(engine, &crop, crop_width, crop_height)?;
    let trimmed = piece.text.trim();
    if trimmed.is_empty() {
      continue;
    }

    // 行内按投影切段，再把整行文本按宽度分配 —— 这样框选能细到半个句子。
    let det_box = TextBox::new(
      (padded.x * scale).max(0.0),
      (padded.y * scale).max(0.0),
      (padded.width * scale).max(1.0),
      (padded.height * scale).max(1.0),
    );
    let segments = postprocess::split_segments(
      &mask,
      det_width as usize,
      det_height as usize,
      &det_box,
    );
    let scaled_segments: Vec<TextBox> = segments
      .iter()
      .map(|segment| {
        TextBox::new(
          segment.x / scale,
          segment.y / scale,
          segment.width / scale,
          segment.height / scale,
        )
      })
      .collect();
    let parts = decode::distribute_text(trimmed, &scaled_segments);
    let boxes = scaled_segments
      .iter()
      .zip(parts.iter())
      .filter(|(_, part)| !part.trim().is_empty())
      .map(|(segment, part)| (part.to_string(), *segment))
      .collect::<Vec<_>>();

    // v205: 逐字框 —— 一行就是一次 rec，CTC 的帧能换算成每个字的左右边界。
    let line_box = TextBox::new(
      crop_x as f32,
      crop_y as f32,
      crop_width as f32,
      crop_height as f32,
    );
    let chars = line_chars(&piece, line_box);

    results.push(LineResult {
      text: trimmed.to_string(),
      boxes,
      chars,
    });
  }

  Ok(results)
}

/// 把一行 rec 结果摊成逐字框（坐标落在 `crop` 这块原图区域里）。
fn line_chars(piece: &PieceResult, crop: TextBox) -> Vec<CharBox> {
  if piece.frames == 0 || piece.content_width == 0 || crop.width <= 0.0 || crop.height <= 0.0 {
    return Vec::new();
  }
  let decoded: Vec<char> = piece.text.chars().collect();
  let lead = decoded.iter().take_while(|item| item.is_whitespace()).count();
  let trail = decoded.iter().rev().take_while(|item| item.is_whitespace()).count();
  let end = decoded.len().saturating_sub(trail);
  if lead >= end || piece.char_steps.len() < end {
    return Vec::new();
  }

  // 右侧补进去的 0 会解成 blank / 空格，所以帧位置要按「内容实际占的宽度」折回来。
  let width_scale = REC_WIDTH as f32 / piece.content_width as f32;
  let centers: Vec<f32> = (lead..end)
    .map(|index| {
      let position = (piece.char_steps[index] as f32 + 0.5) / piece.frames as f32;
      (position * width_scale).clamp(0.0, 1.0)
    })
    .collect();
  let edges = decode::char_edges(&centers, crop.height / crop.width);

  decoded[lead..end]
    .iter()
    .zip(edges.iter())
    .map(|(item, (left, right))| CharBox {
      text: item.to_string(),
      area: TextBox::new(
        crop.x + left * crop.width,
        crop.y,
        ((right - left) * crop.width).max(1.0),
        crop.height,
      ),
    })
    .collect()
}

/// 原图 → det 输入：短边抬到 736（长边封顶 1600）、补齐到 32 的倍数、归一化成 CHW。
fn det_input(rgba: &[u8], width: u32, height: u32) -> (Vec<f32>, u32, u32, f32) {
  let short = width.min(height) as f32;
  let long = width.max(height) as f32;
  let mut scale = if short < DET_LIMIT_SIDE as f32 {
    DET_LIMIT_SIDE as f32 / short
  } else {
    1.0
  };
  if long * scale > DET_MAX_SIDE as f32 {
    scale = DET_MAX_SIDE as f32 / long;
  }

  let scaled_width = ((width as f32 * scale).round() as u32).max(1);
  let scaled_height = ((height as f32 * scale).round() as u32).max(1);
  let target_width = round_up_32(scaled_width);
  let target_height = round_up_32(scaled_height);

  // 先缩到 scaled_*，其余补 0（与 PaddleOCR 的 pad 一致）。
  let resized = if scaled_width != width || scaled_height != height {
    image::imageops::resize(
      &image::RgbaImage::from_raw(width, height, rgba.to_vec())
        .unwrap_or_else(|| image::RgbaImage::new(width, height)),
      scaled_width,
      scaled_height,
      image::imageops::FilterType::Triangle,
    )
  } else {
    image::RgbaImage::from_raw(width, height, rgba.to_vec())
      .unwrap_or_else(|| image::RgbaImage::new(width, height))
  };

  const MEAN: [f32; 3] = [0.485, 0.456, 0.406];
  const STD: [f32; 3] = [0.229, 0.224, 0.225];
  let plane = (target_width as usize) * (target_height as usize);
  let mut data = vec![0f32; plane * 3];
  for y in 0..scaled_height as usize {
    for x in 0..scaled_width as usize {
      let pixel = resized.get_pixel(x as u32, y as u32).0;
      let index = y * target_width as usize + x;
      for channel in 0..3 {
        let value = pixel[channel] as f32 / 255.0;
        data[channel * plane + index] = (value - MEAN[channel]) / STD[channel];
      }
    }
  }

  (data, target_width, target_height, scale)
}

fn round_up_32(value: u32) -> u32 {
  let remainder = value % 32;
  if remainder == 0 {
    value.max(32)
  } else {
    value + (32 - remainder)
  }
}

/// 从原图裁一块出来（坐标按像素夹紧）。
fn crop_rgba(
  rgba: &[u8],
  width: u32,
  height: u32,
  area: &TextBox,
) -> Option<(Vec<u8>, u32, u32, u32, u32)> {
  let x0 = (area.x.floor().max(0.0) as u32).min(width.saturating_sub(1));
  let y0 = (area.y.floor().max(0.0) as u32).min(height.saturating_sub(1));
  let x1 = (area.right().ceil() as u32).clamp(x0 + 1, width);
  let y1 = (area.bottom().ceil() as u32).clamp(y0 + 1, height);
  let crop_width = x1 - x0;
  let crop_height = y1 - y0;
  if crop_width < 4 || crop_height < 4 {
    return None;
  }

  let mut out = Vec::with_capacity((crop_width * crop_height * 4) as usize);
  for y in y0..y1 {
    let start = ((y * width + x0) * 4) as usize;
    let end = start + (crop_width * 4) as usize;
    out.extend_from_slice(&rgba[start..end]);
  }
  Some((out, x0, y0, crop_width, crop_height))
}

/// 识别一块图：缩到高 48、右补 0 到 320、归一化、CTC 解码。
///
/// 试过把长行切块分别识别再拼起来：切块会把字切断、也丢了上下文，
/// 中文字反而更糊，所以仍然整行压进 320 —— PP-OCRv3 训练时就是这个输入尺寸。
fn recognize_piece(
  engine: &mut Engine,
  crop: &[u8],
  crop_width: u32,
  crop_height: u32,
) -> Result<PieceResult, String> {
  let ratio = crop_width as f32 / crop_height.max(1) as f32;
  let content_width = ((REC_HEIGHT as f32 * ratio).ceil() as u32)
    .clamp(REC_MIN_WIDTH, REC_WIDTH);

  let source = image::RgbaImage::from_raw(crop_width, crop_height, crop.to_vec())
    .ok_or_else(|| "裁出来的图片数据不对".to_string())?;
  let resized = image::imageops::resize(
    &source,
    content_width,
    REC_HEIGHT,
    image::imageops::FilterType::Triangle,
  );

  let plane = (REC_HEIGHT * REC_WIDTH) as usize;
  let mut data = vec![0f32; plane * 3];
  for y in 0..REC_HEIGHT as usize {
    for x in 0..content_width as usize {
      let pixel = resized.get_pixel(x as u32, y as u32).0;
      let index = y * REC_WIDTH as usize + x;
      for channel in 0..3 {
        data[channel * plane + index] = (pixel[channel] as f32 / 255.0 - 0.5) / 0.5;
      }
    }
  }

  let tensor = Tensor::from_shape(
    &[1, 3, REC_HEIGHT as usize, REC_WIDTH as usize],
    &data,
  )
  .map_err(|error| format!("准备识别输入失败：{error}"))?;
  let outputs = engine
    .rec
    .run(tvec!(tensor.into()))
    .map_err(|error| format!("文字识别失败：{error}"))?;
  let view = outputs
    .first()
    .ok_or_else(|| "文字识别没有输出".to_string())?
    .to_array_view::<f32>()
    .map_err(|error| format!("读取识别结果失败：{error}"))?;
  let shape = view.shape().to_vec();
  if shape.len() != 3 {
    return Err(format!("识别输出形状不认识：{shape:?}"));
  }

  let steps = shape[1];
  let classes = shape[2];
  let logits = view.iter().copied().collect::<Vec<f32>>();
  let decoded = decode::ctc_decode(&logits, steps, classes, &engine.table);
  Ok(PieceResult {
    text: decoded.text,
    char_steps: decoded.char_steps,
    frames: steps,
    content_width,
  })
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn keys_table_loads() {
    let table = CharTable::from_keys(REC_KEYS);
    // PP-OCRv3 的字典 6623 行 + blank + 空格。
    assert_eq!(table.len(), 6625);
    assert_eq!(table.get(0), Some(""));
    assert_eq!(table.get(6624), Some(" "));
  }

  #[test]
  fn round_up_matches_det_padding() {
    assert_eq!(round_up_32(736), 736);
    assert_eq!(round_up_32(737), 768);
    assert_eq!(round_up_32(1), 32);
  }

  #[test]
  fn line_chars_land_inside_the_crop_and_never_overlap() {
    let piece = PieceResult {
      text: " 你好 ".to_string(),
      char_steps: vec![0, 40, 79],
      frames: 80,
      content_width: 320,
    };
    let crop = TextBox::new(100.0, 20.0, 200.0, 40.0);
    let chars = line_chars(&piece, crop);
    // 首尾空格被 trim 掉：只剩两个字的框。
    assert_eq!(chars.len(), 2);
    assert_eq!(chars[0].text, "你");
    assert_eq!(chars[1].text, "好");
    for item in &chars {
      assert!(item.area.x >= 100.0);
      assert!(item.area.right() <= 300.0 + 0.001);
      assert!((item.area.y - 20.0).abs() < 1e-6);
      assert!((item.area.height - 40.0).abs() < 1e-6);
    }
    assert!(chars[0].area.right() <= chars[1].area.x + 1e-6);
  }

  #[test]
  fn line_chars_need_frames() {
    let piece = PieceResult {
      text: "你好".to_string(),
      char_steps: vec![0],
      frames: 80,
      content_width: 320,
    };
    // char_steps 比字少（防御性截断），宁可不给逐字框也不给错框。
    assert!(line_chars(&piece, TextBox::new(0.0, 0.0, 100.0, 20.0)).is_empty());
  }

  #[test]
  fn det_input_scales_small_images_up() {
    let width = 200u32;
    let height = 100u32;
    let rgba = vec![255u8; (width * height * 4) as usize];
    let (data, out_width, out_height, scale) = det_input(&rgba, width, height);
    // 短边 100 → 736，即放大 7.36 倍；长边 200*7.36=1472 < 1600，不被封顶。
    assert!((scale - 7.36).abs() < 0.01);
    assert_eq!(out_width, 1472 + (32 - 1472 % 32) % 32);
    assert_eq!(out_height, 736);
    assert_eq!(data.len(), (out_width * out_height * 3) as usize);
  }
}
