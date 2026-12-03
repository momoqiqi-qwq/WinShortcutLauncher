use crate::ppocr::{CharBox, LineResult, TextBox};

#[derive(Clone, Copy)]
struct Rect { left: usize, top: usize, right: usize, bottom: usize }
impl Rect {
    fn width(self) -> usize { self.right - self.left }
    fn height(self) -> usize { self.bottom - self.top }
    fn union(self, other: Self) -> Self {
        Self { left: self.left.min(other.left), top: self.top.min(other.top), right: self.right.max(other.right), bottom: self.bottom.max(other.bottom) }
    }
    fn text_box(self, origin: Self) -> TextBox {
        TextBox::new((self.left + origin.left) as f32, (self.top + origin.top) as f32, self.width() as f32, self.height() as f32)
    }
}

fn valid(area: TextBox) -> bool {
    [area.x, area.y, area.width, area.height, area.right(), area.bottom()].iter().all(|value| value.is_finite()) && area.width > 0.0 && area.height > 0.0
}

fn line_bounds(line: &LineResult) -> Option<TextBox> {
    line.boxes.iter().map(|(_, area)| *area).filter(|area| valid(*area)).reduce(|first, second| {
        let left = first.x.min(second.x);
        let top = first.y.min(second.y);
        TextBox::new(left, top, first.right().max(second.right()) - left, first.bottom().max(second.bottom()) - top)
    })
}

pub fn overlap_groups(lines: &[LineResult]) -> Vec<Vec<usize>> {
    let bounds: Vec<_> = lines.iter().map(line_bounds).collect();
    let mut visited = vec![false; lines.len()];
    let mut groups = Vec::new();
    for start in 0..lines.len() {
        if visited[start] || bounds[start].is_none() { continue }
        visited[start] = true;
        let mut group = vec![start];
        let mut cursor = 0;
        while cursor < group.len() {
            let first = bounds[group[cursor]].unwrap();
            for next in 0..lines.len() {
                if visited[next] { continue }
                let Some(second) = bounds[next] else { continue };
                let horizontal = first.right().min(second.right()) - first.x.max(second.x);
                let vertical = first.bottom().min(second.bottom()) - first.y.max(second.y);
                if horizontal > 0.18 * first.width.min(second.width) && vertical > 0.75 * first.height.min(second.height) {
                    visited[next] = true;
                    group.push(next);
                }
            }
            cursor += 1;
        }
        if group.len() > 1 { group.sort_unstable(); groups.push(group); }
    }
    groups
}

fn gray_crop(rgba: &[u8], width: u32, height: u32, area: TextBox) -> Option<(Rect, Vec<u8>)> {
    if !valid(area) || width == 0 || height == 0 || (width as usize).checked_mul(height as usize)?.checked_mul(4)? > rgba.len() { return None }
    let clip = |value: f32, limit: u32| value.clamp(0.0, limit as f32) as usize;
    let rect = Rect { left: clip(area.x.floor(), width), top: clip(area.y.floor(), height), right: clip(area.right().ceil(), width), bottom: clip(area.bottom().ceil(), height) };
    if rect.right <= rect.left || rect.bottom <= rect.top { return None }
    let mut gray = Vec::with_capacity(rect.width() * rect.height());
    for row in rect.top..rect.bottom {
        for column in rect.left..rect.right {
            let pixel = &rgba[(row * width as usize + column) * 4..][..4];
            let channel = |index: usize| (pixel[index] as u32 * pixel[3] as u32 + 255 * (255 - pixel[3] as u32) + 127) / 255;
            gray.push(((4899 * channel(0) + 9617 * channel(1) + 1868 * channel(2) + 8192) >> 14) as u8);
        }
    }
    Some((rect, gray))
}

fn border(gray: &[u8], width: usize, height: usize) -> Vec<u8> {
    let mut values = Vec::with_capacity(2 * (width + height));
    values.extend_from_slice(&gray[..width]);
    values.extend_from_slice(&gray[(height - 1) * width..]);
    for row in 0..height { values.push(gray[row * width]); values.push(gray[row * width + width - 1]); }
    values
}

fn otsu(gray: &[u8]) -> u8 {
    let mut histogram = [0usize; 256];
    for value in gray { histogram[*value as usize] += 1; }
    let total_sum: f64 = histogram.iter().enumerate().map(|(value, count)| value as f64 * *count as f64).sum();
    let (mut count, mut sum, mut best, mut threshold) = (0usize, 0.0, -1.0, 0);
    for (value, frequency) in histogram.iter().enumerate() {
        count += frequency;
        sum += value as f64 * *frequency as f64;
        let remaining = gray.len() - count;
        if count == 0 || remaining == 0 { continue }
        let difference = sum / count as f64 - (total_sum - sum) / remaining as f64;
        let variance = count as f64 * remaining as f64 * difference * difference;
        if variance > best { best = variance; threshold = value as u8; }
    }
    threshold
}

fn components(mask: &[bool], width: usize, height: usize) -> Vec<(Rect, usize)> {
    let mut seen = vec![false; mask.len()];
    let mut stack = Vec::new();
    let mut result = Vec::new();
    for start in 0..mask.len() {
        if seen[start] || !mask[start] { continue }
        seen[start] = true;
        stack.push(start);
        let mut bounds = Rect { left: start % width, top: start / width, right: start % width + 1, bottom: start / width + 1 };
        let mut count = 0;
        while let Some(offset) = stack.pop() {
            let (column, row) = (offset % width, offset / width);
            bounds = bounds.union(Rect { left: column, top: row, right: column + 1, bottom: row + 1 });
            count += 1;
            for next_row in row.saturating_sub(1)..=(row + 1).min(height - 1) {
                for next_column in column.saturating_sub(1)..=(column + 1).min(width - 1) {
                    let next = next_row * width + next_column;
                    if mask[next] && !seen[next] { seen[next] = true; stack.push(next); }
                }
            }
        }
        result.push((bounds, count));
    }
    result.sort_by_key(|(bounds, _)| bounds.left);
    result
}

pub fn small_glyph_regions(rgba: &[u8], width: u32, height: u32, area: TextBox) -> Vec<TextBox> {
    let Some((origin, gray)) = gray_crop(rgba, width, height, area) else { return Vec::new() };
    let threshold = otsu(&gray);
    let edges = border(&gray, origin.width(), origin.height());
    let dark = edges.iter().filter(|value| **value > threshold).count() * 255 > edges.len() * 127;
    let mask: Vec<_> = gray.iter().map(|value| (*value > threshold) != dark).collect();
    let kept: Vec<_> = components(&mask, origin.width(), origin.height()).into_iter().filter(|(rect, count)| *count >= 3 && rect.left > 0 && rect.top > 0 && rect.right < origin.width() && rect.bottom < origin.height()).collect();
    let Some(major) = kept.iter().filter(|(_, count)| *count >= 8).map(|(rect, _)| rect.height()).max() else { return Vec::new() };
    let gap_limit = ((major as f32 * 0.08).round_ties_even() as usize).max(2);
    let mut groups: Vec<Rect> = Vec::new();
    for (rect, _) in kept.into_iter().filter(|(rect, _)| (rect.height() as f32) < major as f32 * 0.5) {
        if let Some(group) = groups.iter_mut().find(|group| {
            let gap = rect.left.saturating_sub(group.right).max(group.left.saturating_sub(rect.right));
            gap <= gap_limit && rect.bottom.min(group.bottom) > rect.top.max(group.top)
        }) { *group = group.union(rect); } else { groups.push(rect); }
    }
    groups.into_iter().filter(|rect| rect.width() >= 3 && rect.height() as f32 >= major as f32 * 0.18 && (rect.height() as f32) < major as f32 * 0.5 && rect.width() as f32 <= rect.height() as f32 * 1.8).map(|rect| rect.text_box(origin)).collect()
}

fn percentile(sorted: &[u8], ratio: f32) -> f32 {
    let position = (sorted.len() - 1) as f32 * ratio;
    let lower = position.floor() as usize;
    let upper = position.ceil() as usize;
    sorted[lower] as f32 + (sorted[upper] as f32 - sorted[lower] as f32) * (position - lower as f32)
}

pub fn missing_separators(rgba: &[u8], width: u32, height: u32, chars: &[CharBox]) -> Vec<CharBox> {
    let mut separators = Vec::new();
    for pair in chars.windows(2) {
        if pair.iter().any(|character| character.text.trim().is_empty() || !valid(character.area)) { continue }
        let (left, right) = (pair[0].area, pair[1].area);
        let glyph_height = left.height.min(right.height);
        let (start, end) = (left.right().ceil(), right.x.floor());
        let (top, bottom) = (left.y.max(right.y).floor(), left.bottom().min(right.bottom()).ceil());
        if end - start < 3.0 || end - start > glyph_height * 0.8 || bottom - top < 8.0 { continue }
        let Some((origin, gray)) = gray_crop(rgba, width, height, TextBox::new(start, top, end - start, bottom - top)) else { continue };
        let mut edges = border(&gray, origin.width(), origin.height());
        edges.sort_unstable();
        let background = percentile(&edges, 0.5);
        let mut sorted = gray.clone();
        sorted.sort_unstable();
        let threshold = ((percentile(&sorted, 0.85) - percentile(&sorted, 0.15)) * 0.5).max(35.0);
        for polarity in [1.0, -1.0] {
            let mask: Vec<_> = gray.iter().map(|value| (*value as f32 - background) * polarity > threshold).collect();
            for (rect, count) in components(&mask, origin.width(), origin.height()) {
                let (rect_width, rect_height) = (rect.width() as f32, rect.height() as f32);
                if rect_height >= glyph_height * 0.6 && rect_width <= glyph_height * 0.18 && rect_height >= rect_width * 5.0 && count as f32 >= rect_width * rect_height * 0.85 && rect.left >= 1 && rect.right < origin.width() && rect.top >= 1 && rect.bottom < origin.height() {
                    separators.push(CharBox { text: "|".to_string(), area: rect.text_box(origin) });
                }
            }
        }
    }
    separators
}

#[cfg(test)]
mod tests {
    use super::*;
    fn area(left: f32, top: f32, width: f32, height: f32) -> TextBox { TextBox::new(left, top, width, height) }
    fn character(text: &str, bounds: TextBox) -> CharBox { CharBox { text: text.to_string(), area: bounds } }
    fn line(bounds: TextBox) -> LineResult { LineResult { text: String::new(), boxes: vec![(String::new(), bounds)], chars: Vec::new() } }
    fn paint(image: &mut [u8], width: usize, rect: Rect, color: u8) {
        for row in rect.top..rect.bottom { for column in rect.left..rect.right { let pixel = &mut image[(row * width + column) * 4..][..4]; pixel.copy_from_slice(&[color, color, color, 255]); } }
    }
    fn image(width: usize, height: usize, color: u8) -> Vec<u8> { [color, color, color, 255].repeat(width * height) }
    fn pair() -> Vec<CharBox> { vec![character("A", area(2.0, 4.0, 8.0, 24.0)), character("B", area(24.0, 4.0, 8.0, 24.0))] }

    #[test]
    fn overlaps_are_transitive_but_keep_columns_and_rows_separate() {
        let lines = vec![line(area(0.0, 0.0, 100.0, 20.0)), line(area(70.0, 1.0, 100.0, 20.0)), line(area(140.0, 2.0, 100.0, 20.0)), line(area(300.0, 0.0, 100.0, 20.0)), line(area(0.0, 30.0, 100.0, 20.0))];
        assert_eq!(overlap_groups(&lines), vec![vec![0, 1, 2]]);
        assert!(overlap_groups(&[line(area(0.0, 0.0, 100.0, 20.0)), line(area(82.0, 0.0, 100.0, 20.0))]).is_empty());
        assert!(overlap_groups(&[line(area(0.0, 0.0, 100.0, 20.0)), line(area(0.0, 5.0, 100.0, 20.0))]).is_empty());
    }

    #[test]
    fn isolated_bright_and_dark_separators_require_actual_pixels() {
        for (background, ink) in [(20, 230), (230, 20)] {
            let mut pixels = image(40, 36, background);
            paint(&mut pixels, 40, Rect { left: 16, top: 6, right: 18, bottom: 26 }, ink);
            let found = missing_separators(&pixels, 40, 36, &pair());
            assert_eq!(found.len(), 1); assert_eq!(found[0].text, "|"); assert_eq!(found[0].area.x, 16.0);
        }
        assert!(missing_separators(&image(40, 36, 20), 40, 36, &pair()).is_empty());
    }

    #[test]
    fn recognized_letter_and_existing_pipe_do_not_generate_a_second_pipe() {
        let mut pixels = image(40, 36, 20);
        paint(&mut pixels, 40, Rect { left: 16, top: 6, right: 18, bottom: 26 }, 230);
        for text in ["I", "|"] {
            let mut chars = pair(); chars.insert(1, character(text, area(14.0, 4.0, 6.0, 24.0)));
            assert!(missing_separators(&pixels, 40, 36, &chars).is_empty());
        }
        let mut pixels = image(40, 36, 20);
        paint(&mut pixels, 40, Rect { left: 10, top: 6, right: 12, bottom: 26 }, 230);
        assert!(missing_separators(&pixels, 40, 36, &pair()).is_empty());
    }

    #[test]
    fn interface_rules_extending_beyond_text_are_not_characters() {
        for (background, ink) in [(20, 230), (230, 20)] {
            let mut pixels = image(40, 36, background);
            paint(&mut pixels, 40, Rect { left: 16, top: 0, right: 18, bottom: 36 }, ink);
            assert!(missing_separators(&pixels, 40, 36, &pair()).is_empty());
        }
    }

    #[test]
    fn small_glyphs_merge_fragments_and_exclude_border_components() {
        for (background, ink) in [(20, 230), (230, 20)] {
            let mut pixels = image(80, 50, background);
            for rect in [Rect { left: 10, top: 10, right: 20, bottom: 40 }, Rect { left: 35, top: 28, right: 38, bottom: 38 }, Rect { left: 39, top: 30, right: 42, bottom: 38 }, Rect { left: 0, top: 20, right: 5, bottom: 30 }] { paint(&mut pixels, 80, rect, ink); }
            let found = small_glyph_regions(&pixels, 80, 50, area(-2.0, -2.0, 84.0, 54.0));
            assert_eq!(found.len(), 1); assert_eq!(found[0].x, 35.0); assert_eq!(found[0].width, 7.0); assert_eq!(found[0].height, 10.0);
        }
    }

    #[test]
    fn invalid_images_and_blank_regions_are_empty() {
        assert!(small_glyph_regions(&[], 10, 10, area(0.0, 0.0, 10.0, 10.0)).is_empty());
        assert!(small_glyph_regions(&image(10, 10, 20), 10, 10, area(0.0, 0.0, 10.0, 10.0)).is_empty());
        assert!(small_glyph_regions(&image(10, 10, 20), 10, 10, area(f32::NAN, 0.0, 10.0, 10.0)).is_empty());
        assert!(missing_separators(&[], 10, 10, &pair()).is_empty());
    }
}
