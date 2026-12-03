/**
 * v205: 图片预览「取字」的选区层 —— 逐字可选。
 *
 * 为什么不用「一串字符串 + 一个矩形」：矩形只能粗选，拼字符串又会在换行、空格、
 * 无框字符上出错。这里照 PixPin 那套做法：
 *
 * 1. Rust 那边回来的是**每个字符的包围盒** + 逐行原文（`chars` / `lines`）；
 * 2. 这里把文字拼成一份 `plainText`（行间**只插一个换行**，行内绝不重排），
 *    并给每个有框的字记住它在 `plainText` 里的全局下标 `charStart`；
 * 3. 选区就是一对**元素下标** `anchor` / `focus`，取文本 = 一次 `slice`。
 *
 * 于是跨行、空格、字间没有框的符号全都自动正确 —— 选区层永远不拼字符串。
 *
 * 所有函数都是纯函数，测试见 `src/lib/__tests__/ocrSelection.test.ts`。
 */

/** Rust `ocr_image` 返回的词级包围盒（引擎像素坐标）。 */
export interface OcrWordBox {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** 属于第几行，对应 `OcrResult.lines` 的下标。 */
  line: number;
}

/** Rust `ocr_image` 返回的逐字包围盒（引擎像素坐标）。 */
export interface OcrCharBox {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** 属于第几行，对应 `OcrResult.lines` 的下标。 */
  line: number;
}

/** Rust `ocr_image` 的完整返回。 */
export interface OcrResult {
  text: string;
  lines: string[];
  words: OcrWordBox[];
  /** v205: 逐字框。老版本后端没有这个字段，这里按可选处理。 */
  chars?: OcrCharBox[];
  language: string;
  width: number;
  height: number;
  downscaled: boolean;
}

/** 归一化的矩形，left/top/right/bottom 都是 0..1。 */
export interface NormalizedRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Point {
  x: number;
  y: number;
}

/** 选区层里的一个字符元素。 */
export interface TextChar {
  text: string;
  /** 在 `TextLayer.plainText` 里的起始下标。 */
  charStart: number;
  line: number;
  rect: NormalizedRect;
}

/**
 * 文字层本体：`plainText` + 有框的字符。
 *
 * `plainText` 里可能有「没有框」的字（空格、低置信被滤掉的字）—— 它们选得到、
 * 复制得到，只是不能单独点选，这是刻意的。
 */
export interface TextLayer {
  plainText: string;
  lines: string[];
  chars: TextChar[];
  lineCount: number;
  lineRects: Array<NormalizedRect | null>;
  aspect: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

/** 由拖拽的两个点得到框选矩形（顺序任意，自动裁进 0..1）。 */
export function rectFromPoints(start: Point, end: Point): NormalizedRect {
  const left = clamp01(Math.min(start.x, end.x));
  const right = clamp01(Math.max(start.x, end.x));
  const top = clamp01(Math.min(start.y, end.y));
  const bottom = clamp01(Math.max(start.y, end.y));
  return { left, top, right, bottom };
}

export function rectIsEmpty(rect: NormalizedRect): boolean {
  return rect.right - rect.left <= 0.001 || rect.bottom - rect.top <= 0.001;
}

function toRect(
  box: Pick<OcrCharBox, 'x' | 'y' | 'width' | 'height'>,
  width: number,
  height: number,
): NormalizedRect | null {
  // OCR 引擎偶尔会返回单边为 0 的坏框。任一边无面积都不能成为可命中的字符，
  // 否则它会以 0 面积元素混进选区，拖动/双击时把下标范围推到错误位置。
  if (!Number.isFinite(box.x) || !Number.isFinite(box.y)
    || !Number.isFinite(box.width) || !Number.isFinite(box.height)
    || box.width <= 0 || box.height <= 0) return null;
  const left = clamp01(box.x / width);
  const top = clamp01(box.y / height);
  const right = clamp01((box.x + box.width) / width);
  const bottom = clamp01((box.y + box.height) / height);
  if (right - left <= 0 || bottom - top <= 0) return null;
  return { left, top, right: Math.max(right, left), bottom: Math.max(bottom, top) };
}

/** 没有逐字框时（老后端 / 只有词框）最少也要能选：按字数把词框均分。 */
function charsFromWords(words: readonly OcrWordBox[]): OcrCharBox[] {
  const out: OcrCharBox[] = [];
  for (const word of words) {
    const text = String(word.text ?? '');
    const visible = [...text].filter((item) => item.trim().length > 0);
    if (!visible.length || word.width <= 0 || word.height <= 0) continue;
    const step = word.width / visible.length;
    visible.forEach((item, index) => {
      out.push({
        text: item,
        x: word.x + step * index,
        y: word.y,
        width: step,
        height: word.height,
        line: Number.isFinite(word.line) ? word.line : 0,
      });
    });
  }
  return out;
}

/**
 * 把后端结果装配成文字层；没有任何可用文字/框时返回 `null`。
 *
 * 对齐方式：行内按 x 排序后，用 `indexOf` 在原文里**顺序**找每个字的位置 ——
 * 这样空格、标点这些「没有框」的字自然被跳过，而 `charStart` 仍然指在原文上。
 */
export function buildTextLayer(result: OcrResult | null | undefined): TextLayer | null {
  if (!result) return null;
  const width = Number(result.width);
  const height = Number(result.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;

  const lines = Array.isArray(result.lines) ? result.lines.map((line) => String(line ?? '')) : [];
  if (!lines.length) return null;
  const plainText = lines.join('\n');

  const rawChars = Array.isArray(result.chars) && result.chars.length
    ? result.chars
    : charsFromWords(Array.isArray(result.words) ? result.words : []);
  if (!rawChars.length) return null;

  const buckets = new Map<number, OcrCharBox[]>();
  for (const item of rawChars) {
    const text = String(item?.text ?? '');
    if (!text) continue;
    const line = Number.isFinite(item.line) ? item.line : 0;
    if (line < 0 || line >= lines.length) continue;
    const bucket = buckets.get(line);
    if (bucket) bucket.push(item);
    else buckets.set(line, [{ ...item, text }]);
  }

  const chars: TextChar[] = [];
  let base = 0;
  for (let line = 0; line < lines.length; line += 1) {
    const lineText = lines[line];
    const bucket = (buckets.get(line) ?? []).sort((a, b) => a.x - b.x);
    let cursor = 0;
    for (const item of bucket) {
      const rect = toRect(item, width, height);
      if (!rect) continue;
      const text = item.text;
      // 顺序找位置：找不到（引擎把字换成别的了）就沿用游标，宁可不精确也别丢框。
      const found = cursor <= lineText.length - 1 ? lineText.indexOf(text, cursor) : -1;
      const start = found >= 0 ? found : cursor;
      if (start >= lineText.length) continue;
      chars.push({ text, charStart: base + start, line, rect });
      cursor = Math.min(lineText.length, start + text.length);
    }
    base += lineText.length + 1; // +1 = 行间的那个换行
  }

  if (!chars.length) return null;
  const lineRects: Array<NormalizedRect | null> = lines.map(() => null);
  for (const item of chars) {
    const rect = lineRects[item.line];
    if (!rect) lineRects[item.line] = { ...item.rect };
    else {
      rect.left = Math.min(rect.left, item.rect.left);
      rect.top = Math.min(rect.top, item.rect.top);
      rect.right = Math.max(rect.right, item.rect.right);
      rect.bottom = Math.max(rect.bottom, item.rect.bottom);
    }
  }

  // 只压缩实际相交的相邻文字行；并排的不同文本块保留各自字号。
  const rows = lineRects.filter((rect): rect is NormalizedRect => rect !== null)
    .map((rect) => ({ rect, center: (rect.top + rect.bottom) / 2 }))
    .sort((a, b) => a.center - b.center);
  for (let index = 0; index < rows.length; index += 1) {
    const upper = rows[index];
    for (let next = index + 1; next < rows.length; next += 1) {
      const lower = rows[next];
      if (lower.rect.top >= upper.rect.bottom) continue;
      if (lower.rect.left >= upper.rect.right || upper.rect.left >= lower.rect.right) continue;
      const boundary = (upper.center + lower.center) / 2;
      upper.rect.bottom = Math.min(upper.rect.bottom, boundary);
      lower.rect.top = Math.max(lower.rect.top, boundary);
    }
  }

  return { plainText, lines, chars, lineCount: lines.length, lineRects, aspect: width / height };
}

function orderRange(anchor: number, focus: number): [number, number] {
  return anchor <= focus ? [anchor, focus] : [focus, anchor];
}

function validIndex(layer: TextLayer, index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < layer.chars.length;
}

/**
 * 选中文字 = 一次切片。
 *
 * `lo = chars[min].charStart`，`hi = chars[max].charStart + chars[max].text.length`，
 * 中间那些没有框的字（空格、换行）自动跟着走。
 */
export function selectionText(layer: TextLayer | null, anchor: number, focus: number): string {
  if (!layer || !validIndex(layer, anchor) || !validIndex(layer, focus)) return '';
  const [lo, hi] = orderRange(anchor, focus);
  const from = layer.chars[lo].charStart;
  const to = layer.chars[hi].charStart + layer.chars[hi].text.length;
  return layer.plainText.slice(from, to);
}

/**
 * 高亮矩形：整行统一上下边界，连续字符与普通字间距合并，大块空白处断开。
 *
 * 只画矩形不画文字 —— 文字本来就在图上，重画一遍反而糊。
 */
export function selectionRects(layer: TextLayer | null, anchor: number, focus: number): NormalizedRect[] {
  if (!layer || !validIndex(layer, anchor) || !validIndex(layer, focus)) return [];
  const [lo, hi] = orderRange(anchor, focus);
  const rects: NormalizedRect[] = [];
  let current: NormalizedRect | null = null;
  let previous: TextChar | null = null;
  for (let index = lo; index <= hi; index += 1) {
    const item = layer.chars[index];
    const lineRect = layer.lineRects[item.line] ?? item.rect;
    const rect = { ...item.rect, top: lineRect.top, bottom: lineRect.bottom };
    const joins =
      previous !== null &&
      current !== null &&
      previous.line === item.line && (
        previous.charStart + previous.text.length === item.charStart
        || (item.rect.left - current.right) * layer.aspect <= (rect.bottom - rect.top) * 0.75
      );
    if (!joins) {
      if (current) rects.push(current);
      current = rect;
      previous = item;
      continue;
    }
    current!.left = Math.min(current!.left, item.rect.left);
    current!.right = Math.max(current!.right, item.rect.right);
    previous = item;
  }
  if (current) rects.push(current);
  return rects;
}

function contains(rect: NormalizedRect, point: Point): boolean {
  return point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
}

function areaOf(rect: NormalizedRect): number {
  return Math.max(0, rect.right - rect.left) * Math.max(0, rect.bottom - rect.top);
}

/** 点中了哪个字；点空返回 -1（重叠时取面积最小的那个）。 */
export function charIndexAt(layer: TextLayer | null, point: Point): number {
  if (!layer) return -1;
  let hit = -1;
  let smallest = Number.POSITIVE_INFINITY;
  for (let index = 0; index < layer.chars.length; index += 1) {
    const rect = layer.chars[index].rect;
    if (!contains(rect, point)) continue;
    const area = areaOf(rect);
    if (area < smallest) {
      smallest = area;
      hit = index;
    }
  }
  return hit;
}

/**
 * 离点最近的字 —— 拖动时用吸附件，免得手指稍微偏一点就断在字缝里。
 *
 * `aspect` 是图片宽高比：归一化坐标把 x/y 压到同一段 0..1，直接比距离会横向失真。
 */
export function nearestCharIndex(layer: TextLayer | null, point: Point, aspect = 1): number {
  if (!layer || !layer.chars.length) return -1;
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  let best = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < layer.chars.length; index += 1) {
    const rect = layer.chars[index].rect;
    const dx = Math.max(rect.left - point.x, 0, point.x - rect.right);
    const dy = Math.max(rect.top - point.y, 0, point.y - rect.bottom);
    const distance = Math.hypot(dx * ratio, dy);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  return best;
}

/** 点是否仍在图片画布的归一化范围内。舞台空白处不能吸附到最近字符。 */
export function isPointInImage(point: Point | null | undefined): point is Point {
  return point != null
    && point.x >= 0 && point.x <= 1
    && point.y >= 0 && point.y <= 1;
}

/** 某个字所在的整行（连续下标区间）。 */
export function lineCharRange(layer: TextLayer | null, index: number): [number, number] | null {
  if (!layer || !validIndex(layer, index)) return null;
  const line = layer.chars[index].line;
  let lo = index;
  let hi = index;
  while (lo > 0 && layer.chars[lo - 1].line === line) lo -= 1;
  while (hi + 1 < layer.chars.length && layer.chars[hi + 1].line === line) hi += 1;
  return [lo, hi];
}

function isLatinChar(text: string): boolean {
  return /[A-Za-z0-9]/.test(text);
}

/**
 * 双击选「词」：拉丁字母/数字按空格与空隙切；中文没有词边界，整行就是一块。
 *
 * （PixPin 也是这样：它的管线里没有词边界信息，想选词只能自己按空格/标点切。）
 */
export function wordCharRange(layer: TextLayer | null, index: number, aspect = 1): [number, number] | null {
  if (!layer || !validIndex(layer, index)) return null;
  const target = layer.chars[index];
  if (!isLatinChar(target.text)) return lineCharRange(layer, index);

  // rect 是按图片宽高归一化的。横向间距要乘图片宽高比后，才能和纵向字高比较；
  // 否则宽图会把相邻英文单词合并，窄图又会把同一个词拆开。
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const limit = target.rect.bottom - target.rect.top;
  const joins = (left: TextChar, right: TextChar): boolean => {
    if (left.line !== right.line) return false;
    if (!isLatinChar(left.text) || !isLatinChar(right.text)) return false;
    if (/\s/u.test(layer.plainText.slice(left.charStart + left.text.length, right.charStart))) return false;
    // 空隙超过字高的一半，就当是另一个词（英文单词之间才有这么大空）。
    const gap = right.rect.left - left.rect.right;
    return gap * ratio <= limit * 0.5;
  };

  let lo = index;
  let hi = index;
  while (lo > 0 && joins(layer.chars[lo - 1], layer.chars[lo])) lo -= 1;
  while (hi + 1 < layer.chars.length && joins(layer.chars[hi], layer.chars[hi + 1])) hi += 1;
  return [lo, hi];
}

/** 整行的合并矩形（悬停高亮用）。 */
export function lineRectAt(layer: TextLayer | null, index: number): NormalizedRect | null {
  const range = lineCharRange(layer, index);
  if (!layer || !range) return null;
  let rect: NormalizedRect | null = null;
  for (let cursor = range[0]; cursor <= range[1]; cursor += 1) {
    const item = layer.chars[cursor].rect;
    if (!rect) {
      rect = { ...item };
      continue;
    }
    rect.left = Math.min(rect.left, item.left);
    rect.top = Math.min(rect.top, item.top);
    rect.right = Math.max(rect.right, item.right);
    rect.bottom = Math.max(rect.bottom, item.bottom);
  }
  return rect;
}

/** 识别结果里有没有可以逐字选的内容。 */
export function hasSelectableChars(result: OcrResult | null | undefined): boolean {
  return buildTextLayer(result) !== null;
}
