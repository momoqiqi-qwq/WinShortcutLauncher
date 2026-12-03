pub struct WordSpan<'a> {
  pub text: &'a str,
  pub x: f32,
  pub y: f32,
  pub width: f32,
  pub height: f32,
}

fn is_han(value: char) -> bool {
  matches!(value as u32, 0x3400..=0x4dbf | 0x4e00..=0x9fff | 0xf900..=0xfaff | 0x20000..=0x323af)
}

/// Windows 在中文词块之间自动加空格；只有原文与几何均能证实是紧邻中文时才去掉。
pub fn normalize_line(text: &str, words: &[WordSpan<'_>]) -> String {
  let mut spans = Vec::with_capacity(words.len());
  let mut cursor = 0;
  for word in words {
    if word.text.is_empty() {
      return text.to_string();
    }
    let Some(relative) = text[cursor..].find(word.text) else {
      return text.to_string();
    };
    let start = cursor + relative;
    cursor = start + word.text.len();
    spans.push((start, cursor, word));
  }

  let mut removed = Vec::new();
  for pair in spans.windows(2) {
    let (_, end, left) = pair[0];
    let (start, _, right) = pair[1];
    if &text[end..start] != " "
      || !left.text.chars().last().is_some_and(is_han)
      || !right.text.chars().next().is_some_and(is_han) {
      continue;
    }
    let height = left.height.min(right.height);
    if ![left.x, left.y, left.width, left.height, right.x, right.y, right.width, right.height]
      .iter().all(|value| value.is_finite())
      || height <= 0.0 || left.width <= 0.0 || right.width <= 0.0 {
      continue;
    }
    let overlap = (left.y + left.height).min(right.y + right.height) - left.y.max(right.y);
    let gap = right.x - (left.x + left.width);
    if overlap >= height * 0.6 && gap >= -height * 0.1 && gap <= height * 0.25 {
      removed.push(end);
    }
  }

  let mut result = String::with_capacity(text.len());
  let mut copied = 0;
  for index in removed {
    result.push_str(&text[copied..index]);
    copied = index + 1;
  }
  result.push_str(&text[copied..]);
  result
}

#[cfg(test)]
mod tests {
  use super::*;

  fn words<'a>(values: &[&'a str], gap: f32) -> Vec<WordSpan<'a>> {
    values.iter().enumerate().map(|(index, value)| WordSpan {
      text: value, x: index as f32 * (20.0 + gap), y: 10.0, width: 20.0, height: 24.0,
    }).collect()
  }

  #[test]
  fn removes_only_tight_han_word_boundaries() {
    assert_eq!(normalize_line("我 的 组 合", &words(&["我", "的", "组", "合"], 3.0)), "我的组合");
    assert_eq!(normalize_line("数 据 漫 游 通 行 证", &words(&["数", "据", "漫", "游", "通", "行", "证"], 2.0)), "数据漫游通行证");
  }

  #[test]
  fn preserves_actual_gaps_and_whitespace() {
    for text in ["中 文", "中  文", "中\t文", "中　文"] {
      assert_eq!(normalize_line(text, &words(&["中", "文"], 26.0)), text);
    }
    assert_eq!(normalize_line("中  文", &words(&["中", "文"], 2.0)), "中  文");
  }

  #[test]
  fn preserves_latin_numeric_and_mixed_boundaries() {
    for (text, items) in [
      ("Club Sim", vec!["Club", "Sim"]),
      ("我的 Club Sim", vec!["我的", "Club", "Sim"]),
      ("SIM 3", vec!["SIM", "3"]),
      ("2027 年 7 月 31 日", vec!["2027", "年", "7", "月", "31", "日"]),
      ("12 34", vec!["12", "34"]),
    ] {
      assert_eq!(normalize_line(text, &words(&items, 2.0)), text);
    }
  }

  #[test]
  fn leaves_unaligned_or_different_rows_unchanged() {
    assert_eq!(normalize_line("我的组合", &words(&["我", "错"], 2.0)), "我的组合");
    let mut boxes = words(&["中", "文"], 2.0);
    boxes[1].y = 40.0;
    assert_eq!(normalize_line("中 文", &boxes), "中 文");
    boxes[1].y = 10.0;
    boxes[1].x = f32::NAN;
    assert_eq!(normalize_line("中 文", &boxes), "中 文");
  }

  #[test]
  fn preserves_unboxed_punctuation_repeated_han_and_unicode() {
    assert_eq!(normalize_line("😀 哈 哈 ： Club Sim", &words(&["哈", "哈"], 2.0)), "😀 哈哈 ： Club Sim");
    assert_eq!(normalize_line("中， 文", &words(&["中", "文"], 2.0)), "中， 文");
  }
}
