use std::cmp::Ordering;
use std::sync::{Mutex, OnceLock};

use tract_onnx::prelude::*;

use crate::ppocr::{CharBox, LineResult, TextBox};

#[path = "ppocr_visual.rs"]
mod visual;

const DET_MODEL: &[u8] = include_bytes!("../models/ppocr_high_det.onnx");
const REC_MODEL: &[u8] = include_bytes!("../models/ppocr_high_rec.onnx");
const DET_SHORT_SIDE: u32 = 736;
const DET_MAX_SIDE: u32 = 1600;
const DET_THRESHOLD: f32 = 0.2;
const DET_BOX_SCORE: f32 = 0.45;
const DET_UNCLIP: f32 = 1.4;
const REC_HEIGHT: u32 = 48;
const REC_MAX_WIDTH: u32 = 3200;
const REC_MIN_SCORE: f32 = 0.6;
const REC_CACHE_SIZE: usize = 6;

type Plan = SimplePlan<TypedFact, Box<dyn TypedOp>, TypedModel>;

#[derive(Clone, Copy, Debug)]
struct Point {
    x: f32,
    y: f32,
}

#[derive(Clone, Debug)]
struct Region {
    corners: [Point; 4],
}

impl Region {
    fn width(&self) -> f32 {
        distance(self.corners[0], self.corners[1]).max(distance(self.corners[3], self.corners[2]))
    }

    fn height(&self) -> f32 {
        distance(self.corners[0], self.corners[3]).max(distance(self.corners[1], self.corners[2]))
    }

    fn point(&self, horizontal: f32, vertical: f32) -> Point {
        let upper = interpolate(self.corners[0], self.corners[1], horizontal);
        let lower = interpolate(self.corners[3], self.corners[2], horizontal);
        interpolate(upper, lower, vertical)
    }

    fn bounds(&self) -> TextBox {
        bounds_of(&self.corners)
    }
}

struct Engine {
    detector: Option<(u32, u32, Plan)>,
    recognizers: Vec<(u32, Plan)>,
    characters: Vec<String>,
}

impl Engine {
    fn detector(&mut self, width: u32, height: u32) -> Result<&Plan, String> {
        if !self
            .detector
            .as_ref()
            .is_some_and(|cached| cached.0 == width && cached.1 == height)
        {
            self.detector = Some((width, height, build_plan(DET_MODEL, width, height)?));
        }
        Ok(&self.detector.as_ref().unwrap().2)
    }

    fn recognizer(&mut self, width: u32) -> Result<&Plan, String> {
        if let Some(index) = self.recognizers.iter().position(|cached| cached.0 == width) {
            let cached = self.recognizers.remove(index);
            self.recognizers.push(cached);
        } else {
            if self.recognizers.len() >= REC_CACHE_SIZE {
                self.recognizers.remove(0);
            }
            self.recognizers
                .push((width, build_plan(REC_MODEL, width, REC_HEIGHT)?));
        }
        Ok(&self.recognizers.last().unwrap().1)
    }
}

fn engine() -> Result<&'static Mutex<Engine>, String> {
    static ENGINE: OnceLock<Result<Mutex<Engine>, String>> = OnceLock::new();
    ENGINE
        .get_or_init(|| {
            let framework = tract_onnx::onnx();
            let mut cursor = std::io::Cursor::new(REC_MODEL);
            let proto = framework
                .proto_model_for_read(&mut cursor)
                .map_err(|error| format!("读取高精度识别模型失败：{error:#}"))?;
            let dictionary = proto
                .metadata_props
                .iter()
                .find(|entry| entry.key == "character")
                .ok_or_else(|| "高精度识别模型没有字符表".to_string())?;
            let mut characters = vec![String::new()];
            characters.extend(
                dictionary
                    .value
                    .lines()
                    .map(|value| value.trim_end_matches('\r').to_string()),
            );
            characters.push(" ".to_string());
            if characters.len() < 3 {
                return Err("高精度识别模型的字符表为空".to_string());
            }
            Ok(Mutex::new(Engine {
                detector: None,
                recognizers: Vec::new(),
                characters,
            }))
        })
        .as_ref()
        .map_err(Clone::clone)
}

fn clear_shape_annotations(proto: &mut tract_onnx::pb::ModelProto) {
    if let Some(graph) = proto.graph.as_mut() {
        graph.value_info.clear();
        for value in graph.input.iter_mut().chain(graph.output.iter_mut()) {
            if let Some(tract_onnx::pb::type_proto::Value::TensorType(tensor)) = value
                .r#type
                .as_mut()
                .and_then(|value_type| value_type.value.as_mut())
            {
                tensor.shape = None;
            }
        }
    }
}

fn build_plan(bytes: &[u8], width: u32, height: u32) -> Result<Plan, String> {
    let framework = tract_onnx::onnx();
    let mut cursor = std::io::Cursor::new(bytes);
    let mut proto = framework
        .proto_model_for_read(&mut cursor)
        .map_err(|error| format!("读取高精度模型失败：{error:#}"))?;
    clear_shape_annotations(&mut proto);
    let model = framework
        .model_for_proto_model(&proto)
        .map_err(|error| format!("加载高精度模型失败：{error:#}"))?
        .with_input_fact(0, f32::fact([1, 3, height as usize, width as usize]).into())
        .map_err(|error| format!("设置高精度模型尺寸失败：{error:#}"))?;
    model
        .into_optimized()
        .map_err(|error| format!("优化高精度模型失败：{error:#}"))?
        .into_runnable()
        .map_err(|error| format!("准备高精度模型失败：{error:#}"))
}

pub fn recognize(rgba: &[u8], width: u32, height: u32) -> Result<Vec<LineResult>, String> {
    let expected = (width as usize)
        .checked_mul(height as usize)
        .and_then(|size| size.checked_mul(4));
    if width == 0 || height == 0 || expected.is_none_or(|size| rgba.len() < size) {
        return Err("图片像素数据不完整".to_string());
    }
    let holder = engine()?;
    let mut engine = holder
        .lock()
        .map_err(|_| "高精度识别引擎状态异常，请重新打开预览".to_string())?;
    let (det_width, det_height) = detector_dimensions(width, height);
    let det_input = detector_input(rgba, width, height, det_width, det_height);
    let tensor = Tensor::from_shape(&[1, 3, det_height as usize, det_width as usize], &det_input)
        .map_err(|error| format!("准备高精度检测输入失败：{error:#}"))?;
    let outputs = engine
        .detector(det_width, det_height)?
        .run(tvec!(tensor.into()))
        .map_err(|error| format!("高精度文字检测失败：{error:#}"))?;
    let probabilities = outputs
        .first()
        .ok_or_else(|| "高精度检测没有输出".to_string())?
        .to_array_view::<f32>()
        .map_err(|error| format!("读取检测概率失败：{error:#}"))?;
    let shape = probabilities.shape();
    if shape.len() != 4
        || shape[0] != 1
        || shape[1] != 1
        || shape[2] != det_height as usize
        || shape[3] != det_width as usize
    {
        return Err(format!("高精度检测输出尺寸异常：{shape:?}"));
    }
    let probabilities = probabilities.iter().copied().collect::<Vec<_>>();
    let mut regions = detected_regions(&probabilities, det_width as usize, det_height as usize);
    let scale_x = width as f32 / det_width as f32;
    let scale_y = height as f32 / det_height as f32;
    for region in &mut regions {
        for point in &mut region.corners {
            point.x = (point.x * scale_x).clamp(0.0, width.saturating_sub(1) as f32);
            point.y = (point.y * scale_y).clamp(0.0, height.saturating_sub(1) as f32);
        }
    }
    sort_reading_order(&mut regions);
    let mut lines = Vec::new();
    for region in regions {
        if let Some((line, _)) = recognize_region(&mut engine, rgba, width, height, &region)? {
            lines.push(line);
        }
    }
    refine_overlapping_lines(&mut engine, rgba, width, height, &mut lines)?;
    for line in &mut lines {
        let separators = visual::missing_separators(rgba, width, height, &line.chars);
        if separators.is_empty() {
            continue;
        }
        line.chars.extend(separators);
        line.chars.sort_by(|left, right| compare(left.area.center_x(), right.area.center_x()));
        line.text = line.chars.iter().map(|character| character.text.as_str()).collect();
        if let Some((text, _)) = line.boxes.first_mut() {
            *text = line.text.clone();
        }
    }
    Ok(lines)
}

fn recognize_region(
    engine: &mut Engine,
    rgba: &[u8],
    width: u32,
    height: u32,
    region: &Region,
) -> Result<Option<(LineResult, f32)>, String> {
        let crop_width = region.width().round().max(1.0) as u32;
        let crop_height = region.height().round().max(1.0) as u32;
        if crop_width < 4 || crop_height < 4 {
            return Ok(None);
        }
        let content_width = ((REC_HEIGHT as f32 * crop_width as f32 / crop_height as f32).ceil()
            as u32)
            .clamp(8, REC_MAX_WIDTH);
        let input_width = content_width.div_ceil(8) * 8;
        let input = recognizer_input(rgba, width, height, &region, content_width, input_width);
        let tensor = Tensor::from_shape(&[1, 3, REC_HEIGHT as usize, input_width as usize], &input)
            .map_err(|error| format!("准备高精度识别输入失败：{error:#}"))?;
        let outputs = engine
            .recognizer(input_width)?
            .run(tvec!(tensor.into()))
            .map_err(|error| format!("高精度文字识别失败：{error:#}"))?;
        let probabilities = outputs
            .first()
            .ok_or_else(|| "高精度识别没有输出".to_string())?
            .to_array_view::<f32>()
            .map_err(|error| format!("读取识别概率失败：{error:#}"))?;
        let shape = probabilities.shape();
        if shape.len() != 3 || shape[0] != 1 || shape[2] != engine.characters.len() {
            return Err(format!(
                "高精度识别输出与字符表不匹配：{shape:?}/{}",
                engine.characters.len()
            ));
        }
        let decoded = decode_probabilities(
            &probabilities.iter().copied().collect::<Vec<_>>(),
            shape[1],
            shape[2],
            &engine.characters,
        );
        if decoded.confidence < REC_MIN_SCORE || decoded.tokens.is_empty() {
            return Ok(None);
        }
        let text = decoded
            .tokens
            .iter()
            .map(|token| token.text.as_str())
            .collect::<String>();
        let chars = character_boxes(
            &decoded.tokens,
            shape[1],
            input_width,
            content_width,
            &region,
        );
        Ok(Some((LineResult {
            boxes: vec![(text.clone(), region.bounds())],
            text,
            chars,
        }, decoded.confidence)))
}

fn rectangular_region(area: TextBox, width: u32, height: u32, padding: f32) -> Region {
    let left = (area.x - padding).max(0.0);
    let top = (area.y - padding).max(0.0);
    let right = (area.right() + padding).min(width as f32);
    let bottom = (area.bottom() + padding).min(height as f32);
    Region { corners: [
        Point { x: left, y: top }, Point { x: right, y: top },
        Point { x: right, y: bottom }, Point { x: left, y: bottom },
    ] }
}

fn overlap_fraction(first: TextBox, second: TextBox) -> f32 {
    let horizontal = (first.right().min(second.right()) - first.x.max(second.x)).max(0.0);
    let vertical = (first.bottom().min(second.bottom()) - first.y.max(second.y)).max(0.0);
    horizontal * vertical / (first.width * first.height).min(second.width * second.height).max(1.0)
}

fn refine_overlapping_lines(
    engine: &mut Engine,
    rgba: &[u8],
    width: u32,
    height: u32,
    lines: &mut Vec<LineResult>,
) -> Result<(), String> {
    let groups = visual::overlap_groups(lines);
    let mut removed = vec![false; lines.len()];
    for group in groups.into_iter().take(32) {
        let Some(&first) = group.first() else { continue };
        let mut area = lines[first].boxes[0].1;
        for &index in &group[1..] {
            area = area.union(&lines[index].boxes[0].1);
        }
        let glyphs = visual::small_glyph_regions(rgba, width, height, area);
        if glyphs.is_empty() { continue; }
        let mut chars: Vec<(usize, CharBox)> = group.iter().flat_map(|&index| {
            lines[index].chars.iter().map(move |character| (index, CharBox {
                text: character.text.clone(), area: character.area,
            }))
        }).collect();
        chars.sort_by(|left, right| compare(left.1.area.center_x(), right.1.area.center_x()));
        let mut changed = false;
        for glyph in glyphs {
            let mut candidate: Option<(String, TextBox)> = None;
            let mut consistent = true;
            for padding_ratio in [0.2, 0.3] {
                let region = rectangular_region(glyph, width, height, (glyph.height * padding_ratio).max(1.0));
                let Some((line, confidence)) = recognize_region(engine, rgba, width, height, &region)? else {
                    consistent = false; break;
                };
                if line.text.chars().count() != 1 || confidence < 0.9
                    || candidate.as_ref().is_some_and(|(text, _)| text != &line.text) {
                    consistent = false; break;
                }
                candidate = Some((line.text, region.bounds()));
            }
            if !consistent { continue; }
            let Some((text, bounds)) = candidate else { continue };
            let target = chars.iter().enumerate()
                .filter(|(_, (_, character))| overlap_fraction(character.area, glyph) > 0.8)
                .min_by(|(_, left), (_, right)| compare(
                    (left.1.area.center_x() - glyph.center_x()).abs(),
                    (right.1.area.center_x() - glyph.center_x()).abs(),
                )).map(|(index, _)| index);
            if let Some(target) = target {
                chars[target].1 = CharBox { text, area: bounds };
                changed = true;
            }
        }
        if !changed { continue; }
        let mut unique = deduplicate_detected_characters(chars);
        unique.sort_by(|left, right| compare(left.area.center_x(), right.area.center_x()));
        let text: String = unique.iter().map(|character| character.text.as_str()).collect();
        lines[first] = LineResult { boxes: vec![(text.clone(), area)], text, chars: unique };
        for &index in &group[1..] { removed[index] = true; }
    }
    let mut index = 0;
    lines.retain(|_| { let keep = !removed[index]; index += 1; keep });
    Ok(())
}

fn deduplicate_detected_characters(chars: Vec<(usize, CharBox)>) -> Vec<CharBox> {
    let mut unique: Vec<(Vec<usize>, CharBox)> = Vec::new();
    for (source, character) in chars {
        if let Some((sources, _)) = unique.iter_mut().find(|(sources, previous)| !sources.contains(&source)
            && previous.text == character.text && overlap_fraction(previous.area, character.area) > 0.5) {
            sources.push(source);
            continue;
        }
        unique.push((vec![source], character));
    }
    unique.into_iter().map(|(_, character)| character).collect()
}

fn detector_dimensions(width: u32, height: u32) -> (u32, u32) {
    let mut scale = (DET_SHORT_SIDE as f32 / width.min(height) as f32).max(1.0);
    scale = scale.min(DET_MAX_SIDE as f32 / width.max(height) as f32);
    let resize = |side: u32| ((side as f32 * scale / 32.0).round() as u32 * 32).max(32);
    (resize(width), resize(height))
}

fn detector_input(
    rgba: &[u8],
    width: u32,
    height: u32,
    target_width: u32,
    target_height: u32,
) -> Vec<f32> {
    let plane = target_width as usize * target_height as usize;
    let mut data = vec![0f32; plane * 3];
    let mean = [0.485, 0.456, 0.406];
    let deviation = [0.229, 0.224, 0.225];
    for target_y in 0..target_height {
        let source_y = (target_y as f32 + 0.5) * height as f32 / target_height as f32 - 0.5;
        for target_x in 0..target_width {
            let source_x = (target_x as f32 + 0.5) * width as f32 / target_width as f32 - 0.5;
            let pixel = sample_pixel(rgba, width, height, source_x, source_y);
            let offset = target_y as usize * target_width as usize + target_x as usize;
            for channel in 0..3 {
                data[channel * plane + offset] =
                    (pixel[2 - channel] / 255.0 - mean[channel]) / deviation[channel];
            }
        }
    }
    data
}

fn recognizer_input(
    rgba: &[u8],
    width: u32,
    height: u32,
    region: &Region,
    content_width: u32,
    input_width: u32,
) -> Vec<f32> {
    let plane = input_width as usize * REC_HEIGHT as usize;
    let mut data = vec![0f32; plane * 3];
    for target_y in 0..REC_HEIGHT {
        for target_x in 0..content_width {
            let point = region.point(
                (target_x as f32 + 0.5) / content_width as f32,
                (target_y as f32 + 0.5) / REC_HEIGHT as f32,
            );
            let pixel = sample_pixel(rgba, width, height, point.x, point.y);
            let offset = target_y as usize * input_width as usize + target_x as usize;
            for channel in 0..3 {
                data[channel * plane + offset] = (pixel[2 - channel] / 255.0 - 0.5) / 0.5;
            }
        }
    }
    data
}

fn sample_pixel(rgba: &[u8], width: u32, height: u32, source_x: f32, source_y: f32) -> [f32; 3] {
    let source_x = source_x.clamp(0.0, width.saturating_sub(1) as f32);
    let source_y = source_y.clamp(0.0, height.saturating_sub(1) as f32);
    let left = source_x.floor() as u32;
    let top = source_y.floor() as u32;
    let right = (left + 1).min(width - 1);
    let bottom = (top + 1).min(height - 1);
    let horizontal = source_x - left as f32;
    let vertical = source_y - top as f32;
    let mut pixel = [0f32; 3];
    for (source_column, source_row, weight) in [
        (left, top, (1.0 - horizontal) * (1.0 - vertical)),
        (right, top, horizontal * (1.0 - vertical)),
        (left, bottom, (1.0 - horizontal) * vertical),
        (right, bottom, horizontal * vertical),
    ] {
        let offset = (source_row as usize * width as usize + source_column as usize) * 4;
        let alpha = rgba[offset + 3] as f32 / 255.0;
        for channel in 0..3 {
            pixel[channel] +=
                (rgba[offset + channel] as f32 * alpha + 255.0 * (1.0 - alpha)) * weight;
        }
    }
    pixel
}

fn detected_regions(probabilities: &[f32], width: usize, height: usize) -> Vec<Region> {
    if width == 0 || height == 0 || probabilities.len() != width * height {
        return Vec::new();
    }
    let mut mask = vec![false; width * height];
    for row in 0..height {
        for column in 0..width {
            if probabilities[row * width + column] >= DET_THRESHOLD {
                for target_row in row..=(row + 1).min(height - 1) {
                    for target_column in column..=(column + 1).min(width - 1) {
                        mask[target_row * width + target_column] = true;
                    }
                }
            }
        }
    }
    let mut visited = vec![false; mask.len()];
    let mut stack = Vec::new();
    let mut regions = Vec::new();
    for start in 0..mask.len() {
        if !mask[start] || visited[start] {
            continue;
        }
        visited[start] = true;
        stack.push(start);
        let mut boundary = Vec::new();
        let mut area = 0;
        while let Some(offset) = stack.pop() {
            let column = offset % width;
            let row = offset / width;
            area += 1;
            if column == 0
                || row == 0
                || column + 1 == width
                || row + 1 == height
                || !mask[offset - 1]
                || !mask[offset + 1]
                || !mask[offset - width]
                || !mask[offset + width]
            {
                boundary.push(Point {
                    x: column as f32,
                    y: row as f32,
                });
            }
            for target_row in row.saturating_sub(1)..=(row + 1).min(height - 1) {
                for target_column in column.saturating_sub(1)..=(column + 1).min(width - 1) {
                    let neighbor = target_row * width + target_column;
                    if mask[neighbor] && !visited[neighbor] {
                        visited[neighbor] = true;
                        stack.push(neighbor);
                    }
                }
            }
        }
        if area < 6 || boundary.len() < 3 {
            continue;
        }
        let Some(region) = minimum_rectangle(&convex_hull(boundary)) else {
            continue;
        };
        if region.width().min(region.height()) < 3.0
            || region_score(&region, probabilities, width, height) < DET_BOX_SCORE
        {
            continue;
        }
        let margin = region.width() * region.height() * DET_UNCLIP
            / (2.0 * (region.width() + region.height()));
        let horizontal = unit(region.corners[0], region.corners[1]);
        let vertical = unit(region.corners[0], region.corners[3]);
        let mut expanded = region;
        for (index, point) in expanded.corners.iter_mut().enumerate() {
            let horizontal_sign = if index == 0 || index == 3 { -1.0 } else { 1.0 };
            let vertical_sign = if index < 2 { -1.0 } else { 1.0 };
            point.x += margin * (horizontal_sign * horizontal.x + vertical_sign * vertical.x);
            point.y += margin * (horizontal_sign * horizontal.y + vertical_sign * vertical.y);
        }
        if expanded.width().min(expanded.height()) >= 5.0 {
            regions.push(expanded);
        }
    }
    regions
}

fn region_score(region: &Region, probabilities: &[f32], width: usize, height: usize) -> f32 {
    let bounds = region.bounds();
    let horizontal = unit(region.corners[0], region.corners[1]);
    let vertical = unit(region.corners[0], region.corners[3]);
    let mut sum = 0.0;
    let mut count = 0usize;
    for row in (bounds.y.floor().max(0.0) as usize)
        ..=(bounds.bottom().ceil().max(0.0) as usize).min(height - 1)
    {
        for column in (bounds.x.floor().max(0.0) as usize)
            ..=(bounds.right().ceil().max(0.0) as usize).min(width - 1)
        {
            let delta = Point {
                x: column as f32 - region.corners[0].x,
                y: row as f32 - region.corners[0].y,
            };
            let projected_x = dot(delta, horizontal);
            let projected_y = dot(delta, vertical);
            if projected_x >= -0.5
                && projected_x <= region.width() + 0.5
                && projected_y >= -0.5
                && projected_y <= region.height() + 0.5
            {
                sum += probabilities[row * width + column];
                count += 1;
            }
        }
    }
    if count == 0 {
        0.0
    } else {
        sum / count as f32
    }
}

fn convex_hull(mut points: Vec<Point>) -> Vec<Point> {
    points.sort_by(|left, right| compare(left.x, right.x).then(compare(left.y, right.y)));
    points.dedup_by(|left, right| left.x == right.x && left.y == right.y);
    if points.len() < 3 {
        return points;
    }
    let mut lower = Vec::new();
    for point in points.iter().copied() {
        while lower.len() >= 2
            && cross(lower[lower.len() - 2], lower[lower.len() - 1], point) <= 0.0
        {
            lower.pop();
        }
        lower.push(point);
    }
    let mut upper = Vec::new();
    for point in points.into_iter().rev() {
        while upper.len() >= 2
            && cross(upper[upper.len() - 2], upper[upper.len() - 1], point) <= 0.0
        {
            upper.pop();
        }
        upper.push(point);
    }
    lower.pop();
    upper.pop();
    lower.extend(upper);
    lower
}

fn minimum_rectangle(hull: &[Point]) -> Option<Region> {
    if hull.len() < 3 {
        return None;
    }
    let mut best = None;
    let mut smallest_area = f32::INFINITY;
    for index in 0..hull.len() {
        let mut horizontal = unit(hull[index], hull[(index + 1) % hull.len()]);
        let mut vertical = Point {
            x: -horizontal.y,
            y: horizontal.x,
        };
        let project = |axis| {
            hull.iter()
                .map(|point| dot(*point, axis))
                .fold((f32::INFINITY, f32::NEG_INFINITY), |range, value| {
                    (range.0.min(value), range.1.max(value))
                })
        };
        let mut columns = project(horizontal);
        let mut rows = project(vertical);
        let area = (columns.1 - columns.0) * (rows.1 - rows.0);
        if area >= smallest_area {
            continue;
        }
        if horizontal.x.abs() < horizontal.y.abs() {
            horizontal = vertical;
        }
        if horizontal.x < 0.0 || (horizontal.x == 0.0 && horizontal.y < 0.0) {
            horizontal.x = -horizontal.x;
            horizontal.y = -horizontal.y;
        }
        vertical = Point {
            x: -horizontal.y,
            y: horizontal.x,
        };
        columns = project(horizontal);
        rows = project(vertical);
        let point = |column: f32, row: f32| Point {
            x: horizontal.x * column + vertical.x * row,
            y: horizontal.y * column + vertical.y * row,
        };
        best = Some(Region {
            corners: [
                point(columns.0, rows.0),
                point(columns.1, rows.0),
                point(columns.1, rows.1),
                point(columns.0, rows.1),
            ],
        });
        smallest_area = area;
    }
    best
}

fn sort_reading_order(regions: &mut Vec<Region>) {
    regions.sort_by(|left, right| compare(left.bounds().center_y(), right.bounds().center_y()));
    let mut rows: Vec<Vec<Region>> = Vec::new();
    for region in regions.drain(..) {
        let bounds = region.bounds();
        if let Some(row) = rows.iter_mut().find(|row| {
            let anchor = row[0].bounds();
            (anchor.center_y() - bounds.center_y()).abs() <= anchor.height.min(bounds.height) * 0.5
        }) {
            row.push(region);
        } else {
            rows.push(vec![region]);
        }
    }
    for row in &mut rows {
        row.sort_by(|left, right| compare(left.bounds().x, right.bounds().x));
        regions.append(row);
    }
}

#[derive(Clone, Debug)]
struct Token {
    text: String,
    center: f32,
    score: f32,
}

struct Decoded {
    tokens: Vec<Token>,
    confidence: f32,
}

fn decode_probabilities(
    probabilities: &[f32],
    steps: usize,
    classes: usize,
    dictionary: &[String],
) -> Decoded {
    let mut tokens: Vec<Token> = Vec::new();
    let mut previous = 0;
    for step in 0..steps {
        let row = &probabilities[step * classes..(step + 1) * classes];
        let (class, score) = row
            .iter()
            .copied()
            .enumerate()
            .max_by(|left, right| compare(left.1, right.1))
            .unwrap_or((0, 0.0));
        if class != 0 && score.is_finite() && class < dictionary.len() {
            if class != previous {
                tokens.push(Token {
                    text: dictionary[class].clone(),
                    center: step as f32 + 0.5,
                    score,
                });
            } else if let Some(token) = tokens.last_mut() {
                if score > token.score {
                    token.center = step as f32 + 0.5;
                    token.score = score;
                }
            }
        }
        previous = class;
    }
    while tokens
        .first()
        .is_some_and(|token| token.text.trim().is_empty())
    {
        tokens.remove(0);
    }
    while tokens
        .last()
        .is_some_and(|token| token.text.trim().is_empty())
    {
        tokens.pop();
    }
    let confidence = if tokens.is_empty() {
        0.0
    } else {
        tokens.iter().map(|token| token.score).sum::<f32>() / tokens.len() as f32
    };
    Decoded { tokens, confidence }
}

fn character_boxes(
    tokens: &[Token],
    steps: usize,
    input_width: u32,
    content_width: u32,
    region: &Region,
) -> Vec<CharBox> {
    if steps == 0 || content_width == 0 {
        return Vec::new();
    }
    let scale = input_width as f32 / content_width as f32 / steps as f32;
    let mut characters = Vec::new();
    for token in tokens {
        for character in token.text.chars() {
            characters.push((
                character.to_string(),
                (token.center * scale).clamp(0.0, 1.0),
            ));
        }
    }
    let maximum_width = region.height() / region.width().max(1.0);
    let mut edges: Vec<(f32, f32)> = Vec::new();
    for (index, (_, center)) in characters.iter().enumerate() {
        let previous = if index > 0 {
            characters[index - 1].1
        } else {
            *center - maximum_width
        };
        let next = characters
            .get(index + 1)
            .map_or(*center + maximum_width, |character| character.1);
        let half_width = ((next - previous) * 0.25)
            .abs()
            .min(maximum_width * 0.5)
            .max(0.0001);
        edges.push((
            (center - half_width).max(0.0),
            (center + half_width).min(1.0),
        ));
    }
    for index in 1..edges.len() {
        if edges[index].0 < edges[index - 1].1 {
            let boundary = (edges[index].0 + edges[index - 1].1) * 0.5;
            edges[index - 1].1 = boundary.max(edges[index - 1].0);
            edges[index].0 = boundary.min(edges[index].1);
        }
    }
    characters
        .into_iter()
        .zip(edges)
        .map(|((text, _), (left, right))| {
            let area = bounds_of(&[
                region.point(left, 0.0),
                region.point(right, 0.0),
                region.point(right, 1.0),
                region.point(left, 1.0),
            ]);
            CharBox { text, area }
        })
        .collect()
}

fn bounds_of(points: &[Point]) -> TextBox {
    let left = points
        .iter()
        .map(|point| point.x)
        .fold(f32::INFINITY, f32::min);
    let top = points
        .iter()
        .map(|point| point.y)
        .fold(f32::INFINITY, f32::min);
    let right = points
        .iter()
        .map(|point| point.x)
        .fold(f32::NEG_INFINITY, f32::max);
    let bottom = points
        .iter()
        .map(|point| point.y)
        .fold(f32::NEG_INFINITY, f32::max);
    TextBox::new(left, top, (right - left).max(1.0), (bottom - top).max(1.0))
}

fn unit(first: Point, second: Point) -> Point {
    let length = distance(first, second).max(0.00001);
    Point {
        x: (second.x - first.x) / length,
        y: (second.y - first.y) / length,
    }
}

fn interpolate(first: Point, second: Point, ratio: f32) -> Point {
    Point {
        x: first.x + (second.x - first.x) * ratio,
        y: first.y + (second.y - first.y) * ratio,
    }
}

fn distance(first: Point, second: Point) -> f32 {
    (second.x - first.x).hypot(second.y - first.y)
}

fn dot(first: Point, second: Point) -> f32 {
    first.x * second.x + first.y * second.y
}

fn cross(origin: Point, first: Point, second: Point) -> f32 {
    (first.x - origin.x) * (second.y - origin.y) - (first.y - origin.y) * (second.x - origin.x)
}

fn compare(first: f32, second: f32) -> Ordering {
    first.partial_cmp(&second).unwrap_or(Ordering::Equal)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn overlapping_characters_from_one_line_keep_repeats() {
        let make = |source, x| (source, CharBox {
            text: "1".to_string(), area: TextBox::new(x, 0.0, 18.0, 18.0),
        });
        let chars = deduplicate_detected_characters(vec![make(0, 0.0), make(0, 4.0), make(1, 0.0)]);
        assert_eq!(chars.iter().map(|character| character.text.as_str()).collect::<String>(), "11");
    }

    #[test]
    fn large_duplicate_box_matches_only_one_character_per_source() {
        let make = |source, area| (source, CharBox { text: "1".to_string(), area });
        let chars = deduplicate_detected_characters(vec![
            make(1, TextBox::new(0.0, 0.0, 40.0, 40.0)),
            make(0, TextBox::new(12.0, 12.0, 18.0, 18.0)),
            make(0, TextBox::new(16.0, 16.0, 18.0, 18.0)),
        ]);
        assert_eq!(chars.len(), 2);
    }

    #[test]
    fn ctc_uses_existing_probabilities_and_separates_repeated_characters() {
        let dictionary = vec!["".to_string(), "甲".to_string(), "乙".to_string()];
        let decoded = decode_probabilities(
            &[
                0.01, 0.98, 0.01, 0.02, 0.96, 0.02, 0.99, 0.005, 0.005, 0.01, 0.95, 0.04,
            ],
            4,
            3,
            &dictionary,
        );
        assert_eq!(
            decoded
                .tokens
                .iter()
                .map(|token| token.text.as_str())
                .collect::<String>(),
            "甲甲"
        );
        assert!((decoded.confidence - 0.965).abs() < 0.00001);
    }

    #[test]
    fn detector_rounding_preserves_independent_axes() {
        let (width, height) = detector_dimensions(1000, 333);
        assert_eq!(width, 1600);
        assert_eq!(height, 544);
        assert_ne!(width as f32 / 1000.0, height as f32 / 333.0);
    }

    #[test]
    fn db_expansion_restores_both_vertical_margins() {
        let mut probabilities = vec![0.0; 80 * 40];
        for row in 15..23 {
            for column in 10..60 {
                probabilities[row * 80 + column] = 0.95;
            }
        }
        let regions = detected_regions(&probabilities, 80, 40);
        assert_eq!(regions.len(), 1);
        assert!(regions[0].bounds().y < 12.0);
        assert!(regions[0].bounds().bottom() > 26.0);
    }

    #[test]
    fn character_coordinates_use_actual_recognizer_width() {
        let region = Region {
            corners: [
                Point { x: 10.0, y: 20.0 },
                Point { x: 110.0, y: 20.0 },
                Point { x: 110.0, y: 40.0 },
                Point { x: 10.0, y: 40.0 },
            ],
        };
        let tokens = vec![Token {
            text: "甲".to_string(),
            center: 10.0,
            score: 0.9,
        }];
        let chars = character_boxes(&tokens, 40, 320, 160, &region);
        assert!((chars[0].area.center_x() - 60.0).abs() < 0.001);
        assert_eq!(chars[0].area.y, 20.0);
        assert_eq!(chars[0].area.height, 20.0);
    }

    #[test]
    fn nearly_aligned_columns_are_sorted_left_to_right() {
        let make_region = |left, top| Region {
            corners: [
                Point { x: left, y: top },
                Point {
                    x: left + 80.0,
                    y: top,
                },
                Point {
                    x: left + 80.0,
                    y: top + 20.0,
                },
                Point {
                    x: left,
                    y: top + 20.0,
                },
            ],
        };
        let mut regions = vec![make_region(200.0, 19.0), make_region(10.0, 20.0)];
        sort_reading_order(&mut regions);
        assert_eq!(regions[0].bounds().x, 10.0);
    }

    #[test]
    fn invalid_pixel_buffers_are_rejected_before_model_loading() {
        assert!(recognize(&[], 0, 12).is_err());
        assert!(recognize(&[0; 8], 12, 12).is_err());
    }
}
