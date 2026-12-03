//! v200: PP-OCR 识别头的解码 —— CTC 去重 + 字符表 + 把整行文本按小段宽度分配。
//!
//! 纯逻辑，不碰推理：输入是 rec 网络输出的 logits（`steps x classes`），
//! 输出是这一行的字符串。字符表来自 rec 模型自带的 metadata（见 `ppocr_keys.txt`）。

use super::postprocess::TextBox;

/// 字符表。下标 0 是 CTC 的 blank，末尾补一个空格 —— 与 PaddleOCR 的
/// `CTCLabelDecode` 完全一致（`blank` 在最前，`space` 在最后）。
#[derive(Debug, Clone)]
pub struct CharTable {
  entries: Vec<String>,
}

impl CharTable {
  /// `keys` 是每行一个字符（PP-OCR 的 `ppocr_keys_v1.txt` 形态）。
  pub fn from_keys(keys: &str) -> Self {
    let mut entries = Vec::with_capacity(keys.lines().count() + 2);
    entries.push(String::new()); // 0: blank
    for line in keys.lines() {
      entries.push(line.trim_end_matches('\r').to_string());
    }
    entries.push(" ".to_string());
    Self { entries }
  }

  pub fn len(&self) -> usize {
    self.entries.len()
  }

  pub fn is_empty(&self) -> bool {
    self.entries.len() <= 2
  }

  pub fn get(&self, index: usize) -> Option<&str> {
    self.entries.get(index).map(|value| value.as_str())
  }
}

#[derive(Debug, Clone, Default)]
pub struct RecResult {
  pub text: String,
  /// 平均置信度（0..1）。全 blank 时是 0。
  pub confidence: f32,
  /// v205: 每个字符落在第几个时间步（与 `text` 的字符一一对应）。
  /// 逐字框的左右边界全靠它：CTC 输出的每一帧就是一小段横向宽度。
  pub char_steps: Vec<usize>,
}

/// CTC 贪心解码：逐帧取最大类，跳过 blank，合并相邻重复。
///
/// `logits` 是 `steps * classes` 的扁平数组（rec 输出 `[1, steps, classes]`）。
pub fn ctc_decode(logits: &[f32], steps: usize, classes: usize, table: &CharTable) -> RecResult {
  if steps == 0 || classes == 0 || logits.len() < steps * classes || table.is_empty() {
    return RecResult::default();
  }

  let mut text = String::new();
  let mut char_steps: Vec<usize> = Vec::new();
  let mut last_index = usize::MAX;
  let mut score_sum = 0f32;
  let mut score_count = 0usize;

  for step in 0..steps {
    let row = &logits[step * classes..(step + 1) * classes];

    // 数值稳定的 softmax：先减最大值，再取 argmax 与它的概率。
    let mut max_value = f32::NEG_INFINITY;
    for value in row {
      if *value > max_value {
        max_value = *value;
      }
    }
    let mut sum = 0f32;
    let mut best_index = 0usize;
    let mut best_raw = f32::NEG_INFINITY;
    for (index, value) in row.iter().enumerate() {
      let shifted = value - max_value;
      sum += shifted.exp();
      if *value > best_raw {
        best_raw = *value;
        best_index = index;
      }
    }
    let best_prob = if sum > 0.0 { 1.0 / sum } else { 0.0 };

    if best_index != 0 && best_index != last_index {
      if let Some(chunk) = table.get(best_index) {
        text.push_str(chunk);
        // 字典里几乎都是一行一个字符；万一有多字符条目，就按字符数重复同一个步数，
        // 保证 char_steps 与 text 的字符严格一一对应。
        for _ in 0..chunk.chars().count() {
          char_steps.push(step);
        }
        score_sum += best_prob;
        score_count += 1;
      }
    }
    last_index = best_index;
  }

  let confidence = if score_count > 0 {
    score_sum / score_count as f32
  } else {
    0.0
  };

  RecResult {
    text,
    confidence,
    char_steps,
  }
}

/// v205: 逐字左右边界 —— 把「每字落在一个 CTC 时间步」换算成横向的左/右边界。
///
/// `centers` 是每字中心在行内的相对位置（0..1，相对行宽）；`max_half` 是行高相对行宽的
/// 比例（斜排/极小行高时防止一个字吃到半行）。返回每字的 `(left, right)`，同一套 0..1 单位。
///
/// 公式（与 PixPin / Part 截图取字的实现一致）：
/// `prev/next` 取相邻字中心（行首/行尾取自己）→ `adv = (next - prev) * 0.5` 约等于字距 →
/// `half = min(adv, max_half)` → `left = xc - half/2`、`right = xc + half/2`。
/// 副作用是行为不是 bug：行首/行尾的框更窄，密集的字自动收窄、不会互相盖住。
pub fn char_edges(centers: &[f32], max_half: f32) -> Vec<(f32, f32)> {
  let count = centers.len();
  if count == 0 {
    return Vec::new();
  }
  let ceiling = max_half.max(0.0);
  let mut edges = Vec::with_capacity(count);
  for (index, center) in centers.iter().enumerate() {
    let previous = if index > 0 { centers[index - 1] } else { *center };
    let next = if index + 1 < count {
      centers[index + 1]
    } else {
      *center
    };
    let advance = (next - previous).abs() * 0.5;
    let half = advance.min(ceiling);
    let left = (center - half * 0.5).clamp(0.0, 1.0);
    let right = (center + half * 0.5).clamp(0.0, 1.0);
    edges.push((left, right));
  }

  // 字框不能互相盖住：重叠时两边各退到中点（行尾被夹到 1.0 时也一样）。
  for index in 1..edges.len() {
    let (previous_left, previous_right) = edges[index - 1];
    let (left, right) = edges[index];
    if left < previous_right {
      let middle = (left + previous_right) * 0.5;
      edges[index - 1] = (previous_left, middle.max(previous_left));
      edges[index] = (middle.min(right), right);
    }
  }
  edges
}

/// 把一行识别出来的文本，按各小段的像素宽度分配回去。///
/// 用「累积宽度比例 + 四舍五入」而不是每段各自算比例，保证首尾接得上、
/// 一个字都不丢（每段单独 round 会把长句错开一两个字）。
pub fn distribute_text(text: &str, segments: &[TextBox]) -> Vec<String> {
  if segments.is_empty() {
    return Vec::new();
  }
  let chars: Vec<char> = text.chars().collect();
  if chars.is_empty() {
    return vec![String::new(); segments.len()];
  }

  let total: f32 = segments.iter().map(|segment| segment.width.max(1.0)).sum();
  if total <= 0.0 {
    let mut out = vec![String::new(); segments.len()];
    out[0] = text.to_string();
    return out;
  }

  let mut out = Vec::with_capacity(segments.len());
  let mut cursor = 0usize;
  let mut accumulated = 0f32;
  for (index, segment) in segments.iter().enumerate() {
    accumulated += segment.width.max(1.0);
    let boundary = if index + 1 == segments.len() {
      chars.len()
    } else {
      ((chars.len() as f32) * (accumulated / total)).round() as usize
    };
    let boundary = boundary.clamp(cursor, chars.len());
    out.push(chars[cursor..boundary].iter().collect());
    cursor = boundary;
  }

  out
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::ppocr::postprocess::TextBox;

  fn table() -> CharTable {
    // 0=blank, 1='你', 2='好', 3='A', 4='B', 5=' '(space)
    CharTable::from_keys("你\n好\nA\nB")
  }

  /// 构造一个「每帧都确定」的 logits：`frames` 里是每一步要选的类下标。
  fn logits_for(frames: &[usize], classes: usize) -> Vec<f32> {
    let mut data = vec![0f32; frames.len() * classes];
    for (step, target) in frames.iter().enumerate() {
      data[step * classes + target] = 10.0;
    }
    data
  }

  #[test]
  fn table_puts_blank_first_and_space_last() {
    let table = table();
    assert_eq!(table.len(), 6);
    assert_eq!(table.get(0), Some(""));
    assert_eq!(table.get(1), Some("你"));
    assert_eq!(table.get(5), Some(" "));
  }

  #[test]
  fn ctc_collapses_repeats() {
    let frames = [1usize, 1, 1, 2, 2, 0, 3];
    let text = ctc_decode(&logits_for(&frames, 6), frames.len(), 6, &table()).text;
    assert_eq!(text, "你好A");
  }

  #[test]
  fn ctc_keeps_repeats_separated_by_blank() {
    let frames = [1usize, 0, 1];
    let text = ctc_decode(&logits_for(&frames, 6), frames.len(), 6, &table()).text;
    assert_eq!(text, "你你");
  }

  #[test]
  fn ctc_skips_blank_frames() {
    let frames = [0usize, 0, 2, 0];
    let text = ctc_decode(&logits_for(&frames, 6), frames.len(), 6, &table()).text;
    assert_eq!(text, "好");
  }

  #[test]
  fn ctc_handles_empty_input() {
    let result = ctc_decode(&[], 0, 0, &table());
    assert_eq!(result.text, "");
    assert_eq!(result.confidence, 0.0);
  }

  #[test]
  fn distribute_text_matches_width_share() {
    let segments = [
      TextBox::new(0.0, 0.0, 50.0, 20.0),
      TextBox::new(50.0, 0.0, 50.0, 20.0),
    ];
    let parts = distribute_text("你好世界", &segments);
    assert_eq!(parts, vec!["你好", "世界"]);
  }

  #[test]
  fn distribute_text_keeps_every_char() {
    let segments = [
      TextBox::new(0.0, 0.0, 10.0, 20.0),
      TextBox::new(10.0, 0.0, 10.0, 20.0),
      TextBox::new(20.0, 0.0, 10.0, 20.0),
    ];
    let parts = distribute_text("abcdefg", &segments);
    let joined: String = parts.concat();
    assert_eq!(joined, "abcdefg");
    assert_eq!(parts.len(), 3);
  }

  #[test]
  fn distribute_text_without_segments_is_empty() {
    assert!(distribute_text("随便", &[]).is_empty());
  }

  #[test]
  fn ctc_records_one_step_per_char() {
    let frames = [1usize, 1, 1, 2, 2, 0, 3];
    let result = ctc_decode(&logits_for(&frames, 6), frames.len(), 6, &table());
    assert_eq!(result.text, "你好A");
    // 每个字记住它落在第几帧 —— 逐字框就是靠这个算出来的。
    assert_eq!(result.char_steps, vec![0, 3, 6]);
  }

  #[test]
  fn ctc_without_text_has_no_char_steps() {
    let frames = [0usize, 0];
    let result = ctc_decode(&logits_for(&frames, 6), frames.len(), 6, &table());
    assert!(result.text.is_empty());
    assert!(result.char_steps.is_empty());
  }

  #[test]
  fn char_edges_use_neighbour_pitch() {
    // 均匀字距 0.1：中间那个占满一格，行首/行尾只占半格。
    let edges = char_edges(&[0.1, 0.2, 0.3], 0.5);
    assert!((edges[0].0 - 0.075).abs() < 1e-6);
    assert!((edges[0].1 - 0.125).abs() < 1e-6);
    assert!((edges[1].0 - 0.15).abs() < 1e-6);
    assert!((edges[1].1 - 0.25).abs() < 1e-6);
    assert!((edges[2].0 - 0.275).abs() < 1e-6);
    assert!((edges[2].1 - 0.325).abs() < 1e-6);
  }

  #[test]
  fn char_edges_respect_line_height_cap() {
    // 行高相对行宽只有 0.02 时，一个字不能吃到半行（斜排/超宽行的保护）。
    let edges = char_edges(&[0.1, 0.9], 0.02);
    assert!((edges[0].1 - edges[0].0 - 0.02).abs() < 1e-6);
    assert!((edges[1].1 - edges[1].0 - 0.02).abs() < 1e-6);
  }

  #[test]
  fn char_edges_stay_inside_the_line() {
    let edges = char_edges(&[0.001, 0.5, 0.999], 0.5);
    for (left, right) in &edges {
      assert!(*left >= 0.0 && *right <= 1.0 && left <= right);
    }
  }

  #[test]
  fn char_edges_never_overlap() {
    let edges = char_edges(&[0.0, 0.004, 0.5, 0.998, 1.0], 0.4);
    for index in 1..edges.len() {
      assert!(
        edges[index].0 >= edges[index - 1].1 - 1e-6,
        "第 {index} 个字压到了前一个字：{edges:?}"
      );
    }
  }

  #[test]
  fn char_edges_without_chars_is_empty() {
    assert!(char_edges(&[], 0.5).is_empty());
  }
}
