//! v200: PP-OCR 检测结果的几何后处理 —— 概率图 → 文本块 → 文本行 → 可框选小段。
//!
//! 这里只有几何，不含推理：输入是 det 网络输出的概率图（尺寸与送进网络的图一致），
//! 输出是像素坐标下的框。拆成独立模块是为了能在没有模型的情况下测。

use std::cmp::Ordering;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct TextBox {
  pub x: f32,
  pub y: f32,
  pub width: f32,
  pub height: f32,
}

impl TextBox {
  pub fn new(x: f32, y: f32, width: f32, height: f32) -> Self {
    Self { x, y, width, height }
  }

  pub fn right(&self) -> f32 {
    self.x + self.width
  }

  pub fn bottom(&self) -> f32 {
    self.y + self.height
  }

  pub fn center_y(&self) -> f32 {
    self.y + self.height * 0.5
  }

  pub fn center_x(&self) -> f32 {
    self.x + self.width * 0.5
  }

  /// 两块在竖直方向的重叠比例（0..1，按较矮的那块算）。
  pub fn vertical_overlap(&self, other: &TextBox) -> f32 {
    let top = self.y.max(other.y);
    let bottom = self.bottom().min(other.bottom());
    let overlap = (bottom - top).max(0.0);
    overlap / self.height.min(other.height).max(1.0)
  }

  pub fn union(&self, other: &TextBox) -> TextBox {
    let x = self.x.min(other.x);
    let y = self.y.min(other.y);
    let right = self.right().max(other.right());
    let bottom = self.bottom().max(other.bottom());
    TextBox::new(x, y, right - x, bottom - y)
  }

  /// DB 概率图收缩过文字边缘，按面积/周长等距还原，避免长行只扩宽却截掉上下笔画。
  pub fn expand(&self, ratio: f32, image_width: usize, image_height: usize) -> TextBox {
    let perimeter = 2.0 * (self.width + self.height);
    let margin = if perimeter > 0.0 {
      self.width * self.height * ratio.max(0.0) / perimeter
    } else {
      0.0
    };
    let x = (self.x - margin).max(0.0);
    let y = (self.y - margin).max(0.0);
    let right = (self.right() + margin).min(image_width as f32);
    let bottom = (self.bottom() + margin).min(image_height as f32);
    TextBox::new(x, y, (right - x).max(1.0), (bottom - y).max(1.0))
  }
}

/// 把概率图按阈值二值化。
pub fn binarize(prob: &[f32], threshold: f32) -> Vec<u8> {
  prob.iter().map(|value| u8::from(*value >= threshold)).collect()
}

/// 8 邻域连通块的外接矩形。`min_area` 用来丢掉噪点。
pub fn connected_boxes(
  mask: &[u8],
  width: usize,
  height: usize,
  min_area: usize,
) -> Vec<TextBox> {
  if width == 0 || height == 0 || mask.len() < width * height {
    return Vec::new();
  }

  let mut visited = vec![false; width * height];
  let mut boxes = Vec::new();
  let mut stack: Vec<usize> = Vec::new();

  for start in 0..width * height {
    if mask[start] == 0 || visited[start] {
      continue;
    }
    visited[start] = true;
    stack.push(start);

    let (mut x0, mut y0, mut x1, mut y1) = (usize::MAX, usize::MAX, 0usize, 0usize);
    let mut area = 0usize;

    while let Some(index) = stack.pop() {
      let x = index % width;
      let y = index / width;
      area += 1;
      x0 = x0.min(x);
      x1 = x1.max(x);
      y0 = y0.min(y);
      y1 = y1.max(y);

      let ny_from = y.saturating_sub(1);
      let ny_to = (y + 1).min(height - 1);
      let nx_from = x.saturating_sub(1);
      let nx_to = (x + 1).min(width - 1);
      for ny in ny_from..=ny_to {
        for nx in nx_from..=nx_to {
          let next = ny * width + nx;
          if mask[next] != 0 && !visited[next] {
            visited[next] = true;
            stack.push(next);
          }
        }
      }
    }

    if area >= min_area {
      boxes.push(TextBox::new(
        x0 as f32,
        y0 as f32,
        (x1 - x0 + 1) as f32,
        (y1 - y0 + 1) as f32,
      ));
    }
  }

  boxes
}

/// 把字符块聚成文本行：先按竖直重叠分行，行内再按水平间隙切开
/// （一张图里并排两列不该被识别成一行）。
///
/// `gap_ratio` 是水平间隙容忍度，按行高算，超过就断开。
pub fn group_lines(boxes: Vec<TextBox>, gap_ratio: f32) -> Vec<TextBox> {
  if boxes.is_empty() {
    return boxes;
  }

  let mut sorted = boxes;
  sorted.sort_by(|a, b| {
    a.center_y()
      .partial_cmp(&b.center_y())
      .unwrap_or(Ordering::Equal)
  });

  let mut rows: Vec<Vec<TextBox>> = Vec::new();
  for item in sorted {
    let mut placed = false;
    for row in rows.iter_mut() {
      let anchor = row[0];
      let overlap = anchor.vertical_overlap(&item);
      let row_height = row
        .iter()
        .map(|boxed| boxed.height)
        .fold(anchor.height, f32::max);
      let center_gap = (item.center_y() - anchor.center_y()).abs();
      // 容差按「这一行目前最高的字块」算：行内字号不一致（大小混排）时
      // 只拿第一个块当基准，矮块会把同一行的高块判成下一行。
      if overlap > 0.35 || center_gap < row_height.max(item.height) * 0.6 {
        row.push(item);
        placed = true;
        break;
      }
    }
    if !placed {
      rows.push(vec![item]);
    }
  }

  let mut lines = Vec::new();
  for mut row in rows {
    row.sort_by(|a, b| a.x.partial_cmp(&b.x).unwrap_or(Ordering::Equal));
    let mut current = row[0];
    for item in row.into_iter().skip(1) {
      let gap = item.x - current.right();
      let allowance = current.height.max(item.height) * gap_ratio;
      if gap <= allowance {
        current = current.union(&item);
      } else {
        lines.push(current);
        current = item;
      }
    }
    lines.push(current);
  }

  // 不再二次排序：rows 是按 center_y 自上而下攒出来的，行内又按 x 排过，
  // 这个顺序本身就是阅读顺序。之前按「center_y / height 取整」重排，
  // 高矮不同的行（英文标题 + 中文正文）会被打乱，实测出现过「Yue」比
  // 「Launcher」先出、跨行串位的现象。
  lines
}

/// 在一行里按垂直投影切小段，给「只框选半个句子」用。
///
/// 做法：统计行框内每一列有没有笔画，连续空白超过阈值就断开。
/// 中文句子会切出词组级的段，英文会切出单词级的段 —— 都比整行细。
pub fn split_segments(
  mask: &[u8],
  width: usize,
  height: usize,
  line: &TextBox,
) -> Vec<TextBox> {
  let x0 = line.x.max(0.0).floor() as usize;
  let y0 = line.y.max(0.0).floor() as usize;
  let x1 = (line.right().ceil() as usize).min(width);
  let y1 = (line.bottom().ceil() as usize).min(height);
  if x1 <= x0 || y1 <= y0 {
    return vec![*line];
  }

  let mut columns = vec![false; x1 - x0];
  let mut seen = false;
  for y in y0..y1 {
    let row_base = y * width;
    for x in x0..x1 {
      if mask[row_base + x] != 0 {
        columns[x - x0] = true;
        seen = true;
      }
    }
  }

  // 整行都空（阈值化后没剩笔画）：原样返回，别把框弄丢。
  if !seen {
    return vec![*line];
  }

  let min_gap = (line.height * 0.28).max(3.0) as usize;
  let mut segments = Vec::new();
  let mut cursor: Option<usize> = None;
  let mut blank_run = 0usize;

  for (offset, filled) in columns.iter().enumerate() {
    if *filled {
      if cursor.is_none() {
        cursor = Some(offset);
      }
      blank_run = 0;
      continue;
    }
    if let Some(start) = cursor {
      blank_run += 1;
      if blank_run >= min_gap {
        let end = offset + 1 - blank_run;
        if end > start {
          segments.push(TextBox::new(
            (x0 + start) as f32,
            y0 as f32,
            (end - start) as f32,
            (y1 - y0) as f32,
          ));
        }
        cursor = None;
        blank_run = 0;
      }
    }
  }
  if let Some(start) = cursor {
    let end = columns.len();
    if end > start {
      segments.push(TextBox::new(
        (x0 + start) as f32,
        y0 as f32,
        (end - start) as f32,
        (y1 - y0) as f32,
      ));
    }
  }

  if segments.is_empty() {
    vec![*line]
  } else {
    segments
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  /// 在 `width x height` 的白图上按矩形涂黑，模拟一排字块。
  fn paint(width: usize, height: usize, blocks: &[(usize, usize, usize, usize)]) -> Vec<u8> {
    let mut mask = vec![0u8; width * height];
    for (bx, by, bw, bh) in blocks {
      for y in *by..(*by + *bh).min(height) {
        for x in *bx..(*bx + *bw).min(width) {
          mask[y * width + x] = 1;
        }
      }
    }
    mask
  }

  #[test]
  fn binarize_uses_threshold() {
    let prob = vec![0.1f32, 0.29, 0.3, 0.31, 0.9];
    assert_eq!(binarize(&prob, 0.3), vec![0, 0, 1, 1, 1]);
  }

  #[test]
  fn connected_boxes_merges_diagonal_neighbours() {
    // 两个格子只在对角相邻，也算同一块（8 邻域）。
    let mask = paint(10, 10, &[(2, 2, 2, 2), (4, 4, 2, 2)]);
    let boxes = connected_boxes(&mask, 10, 10, 1);
    assert_eq!(boxes.len(), 1);
    assert_eq!(boxes[0], TextBox::new(2.0, 2.0, 4.0, 4.0));
  }

  #[test]
  fn connected_boxes_drops_specks() {
    let mask = paint(10, 10, &[(1, 1, 1, 1), (5, 5, 3, 3)]);
    let boxes = connected_boxes(&mask, 10, 10, 4);
    assert_eq!(boxes.len(), 1);
    assert_eq!(boxes[0], TextBox::new(5.0, 5.0, 3.0, 3.0));
  }

  #[test]
  fn group_lines_joins_blocks_on_the_same_row() {
    // 一行五个字，字间距 2px。
    let mut blocks = Vec::new();
    for index in 0..5 {
      blocks.push((index * 12, 10, 10, 16));
    }
    let mask = paint(100, 40, &blocks);
    let boxes = connected_boxes(&mask, 100, 40, 1);
    let lines = group_lines(boxes, 1.2);
    assert_eq!(lines.len(), 1);
    assert_eq!(lines[0].x, 0.0);
    assert_eq!(lines[0].width, 58.0);
  }

  #[test]
  fn group_lines_keeps_two_columns_apart() {
    let mask = paint(200, 40, &[(0, 10, 10, 16), (150, 10, 10, 16)]);
    let boxes = connected_boxes(&mask, 200, 40, 1);
    let lines = group_lines(boxes, 1.2);
    assert_eq!(lines.len(), 2);
  }

  #[test]
  fn group_lines_separates_rows() {
    let mask = paint(100, 60, &[(0, 5, 30, 14), (0, 35, 30, 14)]);
    let boxes = connected_boxes(&mask, 100, 60, 1);
    let lines = group_lines(boxes, 1.2);
    assert_eq!(lines.len(), 2);
    assert!(lines[0].y < lines[1].y);
  }

  #[test]
  fn split_segments_cuts_on_wide_gaps() {
    let mask = paint(100, 30, &[(0, 5, 10, 18), (30, 5, 10, 18), (60, 5, 10, 18)]);
    let line = TextBox::new(0.0, 5.0, 70.0, 18.0);
    let segments = split_segments(&mask, 100, 30, &line);
    assert_eq!(segments.len(), 3);
    assert_eq!(segments[0].x, 0.0);
    assert_eq!(segments[1].x, 30.0);
  }

  #[test]
  fn split_segments_keeps_tight_text_together() {
    // 中文连排（字间距 1px）不该被切碎。
    let mut blocks = Vec::new();
    for index in 0..6 {
      blocks.push((index * 11, 5, 10, 18));
    }
    let mask = paint(100, 30, &blocks);
    let line = TextBox::new(0.0, 5.0, 65.0, 18.0);
    assert_eq!(split_segments(&mask, 100, 30, &line).len(), 1);
  }

  #[test]
  fn split_segments_falls_back_when_empty() {
    let mask = vec![0u8; 100 * 30];
    let line = TextBox::new(0.0, 5.0, 70.0, 18.0);
    let segments = split_segments(&mask, 100, 30, &line);
    assert_eq!(segments.len(), 1);
    assert_eq!(segments[0], line);
  }

  #[test]
  fn expand_clamps_to_image() {
    let line = TextBox::new(2.0, 3.0, 20.0, 10.0);
    let grown = line.expand(0.5, 30, 40);
    assert!(grown.x >= 0.0 && grown.y >= 0.0);
    assert!(grown.right() <= 30.0 && grown.bottom() <= 40.0);
  }

  #[test]
  fn expand_restores_thin_line_strokes_without_wide_background() {
    let line = TextBox::new(115.3, 308.4, 218.4, 5.7);
    let grown = line.expand(1.6, 602, 1048);
    assert!(grown.y < 305.0);
    assert!(grown.bottom() > 318.0);
    assert!(grown.width < 230.0);
    assert!((line.x - grown.x - (line.y - grown.y)).abs() < 0.001);
  }
}
