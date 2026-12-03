import { describe, expect, it } from 'vitest';
import {
  buildTextLayer,
  charIndexAt,
  hasSelectableChars,
  isPointInImage,
  lineCharRange,
  lineRectAt,
  nearestCharIndex,
  rectFromPoints,
  rectIsEmpty,
  selectionRects,
  selectionText,
  wordCharRange,
} from '../ocrSelection';
import type { OcrCharBox, OcrResult, TextLayer } from '../ocrSelection';

function makeResult(overrides: Partial<OcrResult> = {}): OcrResult {
  return {
    text: '',
    lines: [],
    words: [],
    language: 'chi_sim',
    width: 1000,
    height: 500,
    downscaled: false,
    ...overrides,
  };
}

function makeChar(
  text: string,
  line: number,
  x: number,
  y: number,
  width: number,
  height: number,
): OcrCharBox {
  return { text, line, x, y, width, height };
}

function layerOf(lines: string[], chars: OcrCharBox[], width = 1000, height = 500): TextLayer {
  const layer = buildTextLayer(makeResult({ lines, chars, width, height }));
  if (!layer) throw new Error('这个文字层应该建得出来');
  return layer;
}

/** 一行等宽字：第 i 个字从 i*step 开始。 */
function row(text: string, line: number, start = 0, step = 10, height = 20): OcrCharBox[] {
  return [...text].map((char, index) =>
    makeChar(char, line, start + index * step, line * 100, step, height),
  );
}

describe('buildTextLayer', () => {
  it('逐字框按图片尺寸换算成 0..1', () => {
    const layer = layerOf(['ab'], [makeChar('a', 0, 100, 50, 80, 40), makeChar('b', 0, 200, 50, 80, 40)]);
    expect(layer.plainText).toBe('ab');
    expect(layer.chars[0].rect.left).toBeCloseTo(0.1, 6);
    expect(layer.chars[0].rect.right).toBeCloseTo(0.18, 6);
    expect(layer.chars[0].rect.top).toBeCloseTo(0.1, 6);
    expect(layer.chars[0].rect.bottom).toBeCloseTo(0.18, 6);
  });

  it('行间只插一个换行，charStart 是全局下标', () => {
    const layer = layerOf(['ab', 'cd'], [...row('ab', 0), ...row('cd', 1)]);
    expect(layer.plainText).toBe('ab\ncd');
    expect(layer.lineCount).toBe(2);
    expect(layer.chars[2].text).toBe('c');
    // "ab" 2 个字 + 1 个换行 = 3
    expect(layer.chars[2].charStart).toBe(3);
    expect(layer.chars[3].charStart).toBe(4);
  });

  it('没有框的空格照样留在原文里，后面的字下标自动跳过它', () => {
    const layer = layerOf(['a b'], [makeChar('a', 0, 0, 0, 10, 20), makeChar('b', 0, 30, 0, 10, 20)]);
    expect(layer.plainText).toBe('a b');
    expect(layer.chars).toHaveLength(2);
    expect(layer.chars[1].charStart).toBe(2);
    expect(selectionText(layer, 0, 1)).toBe('a b');
  });

  it('后端给的框乱序也能按 x 排好', () => {
    const layer = layerOf(['ab'], [makeChar('b', 0, 100, 0, 10, 20), makeChar('a', 0, 0, 0, 10, 20)]);
    expect(layer.chars.map((item) => item.text).join('')).toBe('ab');
  });

  it('框里文字在行里找不到时沿用游标，不丢框', () => {
    const layer = layerOf(['ab'], [makeChar('x', 0, 0, 0, 10, 20)]);
    expect(layer.chars).toHaveLength(1);
    expect(layer.chars[0].charStart).toBe(0);
  });

  it('没有逐字框时按字数把词框均分兜底', () => {
    const fallback = buildTextLayer(
      makeResult({
        lines: ['AB'],
        words: [{ text: 'AB', x: 0, y: 0, width: 40, height: 20, line: 0 }],
        width: 100,
        height: 100,
      }),
    )!;
    expect(fallback.chars).toHaveLength(2);
    expect(fallback.chars[0].rect.right).toBeCloseTo(0.2, 6);
    expect(fallback.chars[1].rect.left).toBeCloseTo(0.2, 6);
    expect(fallback.chars[1].charStart).toBe(1);
  });

  it('兜底时跳过纯空白', () => {
    const fallback = buildTextLayer(
      makeResult({
        lines: ['a  b'],
        words: [{ text: 'a b', x: 0, y: 0, width: 60, height: 20, line: 0 }],
        width: 100,
        height: 100,
      }),
    )!;
    expect(fallback.chars.map((item) => item.text).join('')).toBe('ab');
  });

  it('拿不到尺寸或没有文字时返回 null', () => {
    expect(buildTextLayer(null)).toBeNull();
    expect(buildTextLayer(makeResult({ lines: ['ab'], width: 0 }))).toBeNull();
    expect(buildTextLayer(makeResult({ lines: [] }))).toBeNull();
    expect(buildTextLayer(makeResult({ lines: ['ab'], chars: [], words: [] }))).toBeNull();
    expect(hasSelectableChars(makeResult({ lines: ['ab'], chars: [] }))).toBe(false);
  });

  it('零面积的框丢掉，其余保留', () => {
    const layer = layerOf(['ab'], [makeChar('a', 0, 0, 0, 0, 0), makeChar('b', 0, 100, 0, 10, 20)]);
    expect(layer.chars).toHaveLength(1);
    expect(layer.chars[0].text).toBe('b');
  });

  it('单边为零的坏框也丢掉，不能混进可选字符', () => {
    const layer = layerOf(
      ['abc'],
      [
        makeChar('a', 0, 0, 0, 0, 20),
        makeChar('b', 0, 20, 0, 10, 0),
        makeChar('c', 0, 40, 0, 10, 20),
      ],
    );
    expect(layer.chars.map((item) => item.text)).toEqual(['c']);
  });
});

describe('selectionText', () => {
  const layer = layerOf(['ab', 'cd'], [...row('ab', 0), ...row('cd', 1)]);

  it('选一个字就一个字', () => {
    expect(selectionText(layer, 1, 1)).toBe('b');
  });

  it('跨行自带换行', () => {
    expect(selectionText(layer, 1, 2)).toBe('b\nc');
  });

  it('反向拖动（focus 在 anchor 前面）结果一样', () => {
    expect(selectionText(layer, 2, 1)).toBe('b\nc');
    expect(selectionText(layer, 3, 0)).toBe('ab\ncd');
  });

  it('空选区与越界都返回空串', () => {
    expect(selectionText(null, 0, 1)).toBe('');
    expect(selectionText(layer, -1, 1)).toBe('');
    expect(selectionText(layer, 0, 99)).toBe('');
    expect(selectionText(layer, 0, 0.5)).toBe('');
  });
});

describe('selectionRects', () => {
  it('同一行里连续的字合并成一条', () => {
    const layer = layerOf(['ab'], row('ab', 0));
    const rects = selectionRects(layer, 0, 1);
    expect(rects).toHaveLength(1);
    expect(rects[0].left).toBeCloseTo(0, 6);
    expect(rects[0].right).toBeCloseTo(0.02, 6);
  });

  it('换行断开成两条', () => {
    const layer = layerOf(['ab', 'cd'], [...row('ab', 0), ...row('cd', 1)]);
    expect(selectionRects(layer, 1, 2)).toHaveLength(2);
  });

  it('中间跳过没框的字就断开，不把空隙涂成一片', () => {
    const layer = layerOf(['a b'], [makeChar('a', 0, 0, 0, 10, 20), makeChar('b', 0, 300, 0, 10, 20)]);
    expect(selectionRects(layer, 0, 1)).toHaveLength(2);
  });

  it('同一行的不同片段始终使用整行统一的上下边界', () => {
    const layer = layerOf(['a b'], [makeChar('a', 0, 0, 100, 10, 16), makeChar('b', 0, 300, 97, 10, 24)]);
    const rects = selectionRects(layer, 0, 1);
    expect(rects).toHaveLength(2);
    for (const rect of rects) {
      expect(rect.top).toBeCloseTo(97 / 500, 6);
      expect(rect.bottom).toBeCloseTo(121 / 500, 6);
    }
    expect(selectionRects(layer, 0, 0)[0].top).toBe(rects[0].top);
    expect(selectionRects(layer, 0, 0)[0].bottom).toBe(rects[0].bottom);
  });

  it('普通空格连成一行，空格两侧相交的字框也只画一次', () => {
    const close = layerOf(['a b'], [makeChar('a', 0, 0, 100, 10, 20), makeChar('b', 0, 14, 100, 10, 20)]);
    expect(selectionRects(close, 0, 1)).toHaveLength(1);
    const overlap = layerOf(['a b'], [makeChar('a', 0, 0, 100, 20, 20), makeChar('b', 0, 14, 100, 20, 20)]);
    expect(selectionRects(overlap, 0, 1)).toHaveLength(1);
    expect(selectionText(close, 0, 1)).toBe('a b');
  });

  it('不同行按各自实际字高绘制，部分选区也不会回到固定字号', () => {
    const layer = layerOf(['大字', 'ab'], [
      makeChar('大', 0, 0, 20, 30, 36), makeChar('字', 0, 30, 22, 30, 32),
      makeChar('a', 1, 0, 90, 8, 12), makeChar('b', 1, 8, 92, 8, 10),
    ]);
    const rects = selectionRects(layer, 1, 2);
    expect(rects).toHaveLength(2);
    expect(rects[0].bottom - rects[0].top).toBeCloseTo(36 / 500, 6);
    expect(rects[1].bottom - rects[1].top).toBeCloseTo(12 / 500, 6);
  });

  it('相邻行的 OCR 高度有交叠时在行间分界，避免重复着色', () => {
    const layer = layerOf(['a', 'b'], [makeChar('a', 0, 10, 20, 40, 24), makeChar('b', 1, 10, 40, 40, 24)]);
    const rects = selectionRects(layer, 0, 1);
    expect(rects).toHaveLength(2);
    expect(rects[0].bottom).toBeLessThanOrEqual(rects[1].top);
    expect(rects[0].bottom).toBeCloseTo(42 / 500, 6);
    expect(selectionRects(layer, 0, 0)[0].bottom).toBe(rects[0].bottom);
  });

  it('双栏文字行交错时，两列分别消除纵向重叠', () => {
    const layer = layerOf(['A', 'B', 'C', 'D'], [
      makeChar('A', 0, 0, 0, 100, 24), makeChar('B', 1, 200, 10, 100, 12),
      makeChar('C', 2, 0, 20, 100, 24), makeChar('D', 3, 200, 21, 100, 12),
    ]);
    const rects = selectionRects(layer, 0, 3);
    expect(rects[0].bottom).toBeLessThanOrEqual(rects[2].top);
    expect(rects[1].bottom).toBeLessThanOrEqual(rects[3].top);
  });

  it('同中心的 OCR 行划分边界，不重复着色', () => {
    const layer = layerOf(['A', 'B'], [makeChar('A', 0, 0, 0, 100, 24), makeChar('B', 1, 0, 6, 100, 12)]);
    const rects = selectionRects(layer, 0, 1);
    expect(rects[0].bottom).toBeLessThanOrEqual(rects[1].top);
    expect(rects[0].bottom - rects[0].top).toBeGreaterThan(0);
    expect(rects[1].bottom - rects[1].top).toBeGreaterThan(0);
  });

  it('嵌套字框按实际中心上下分界，不依赖行的原始顺序', () => {
    const layer = layerOf(['A', 'B'], [makeChar('A', 0, 0, 0, 100, 36), makeChar('B', 1, 0, 4, 100, 12)]);
    const rects = selectionRects(layer, 0, 1);
    expect(rects[1].bottom).toBeLessThanOrEqual(rects[0].top);
    expect(rects[0].bottom - rects[0].top).toBeGreaterThan(0);
    expect(rects[1].bottom - rects[1].top).toBeGreaterThan(0);
    expect(selectionText(layer, 0, 1)).toBe('A\nB');
  });

  it('空选区没有高亮', () => {
    const layer = layerOf(['ab'], row('ab', 0));
    expect(selectionRects(layer, -1, -1)).toEqual([]);
  });
});

describe('charIndexAt', () => {
  const big = makeChar('大', 0, 0, 0, 1000, 500);
  const small = makeChar('小', 0, 400, 200, 100, 50);
  const layer = layerOf(['大小'], [big, small]);

  it('重叠时取面积最小的那个', () => {
    expect(charIndexAt(layer, { x: 0.45, y: 0.45 })).toBe(1);
  });

  it('只落在大框里就返回大框', () => {
    expect(charIndexAt(layer, { x: 0.9, y: 0.9 })).toBe(0);
  });

  it('点空返回 -1', () => {
    expect(charIndexAt(layer, { x: 2, y: 2 })).toBe(-1);
    expect(charIndexAt(null, { x: 0, y: 0 })).toBe(-1);
  });
});

describe('nearestCharIndex', () => {
  const left = makeChar('左', 0, 50, 250, 50, 100);
  const right = makeChar('右', 0, 550, 250, 50, 100);
  const layer = layerOf(['左右'], [left, right]);

  it('点在字缝里吸附到更近的那个', () => {
    expect(nearestCharIndex(layer, { x: 0.45, y: 0.3 })).toBe(1);
    expect(nearestCharIndex(layer, { x: 0.15, y: 0.3 })).toBe(0);
  });

  it('宽高比会被计入距离（宽图上横向差异更重要）', () => {
    const sameRow = makeChar('近', 0, 50, 250, 50, 50);
    const farRow = makeChar('远', 0, 120, 450, 20, 25);
    const wide = layerOf(['近远'], [sameRow, farRow]);
    const point = { x: 0.2, y: 0.52 };
    // 正比距离：横向差 0.1 的那个更近。
    expect(nearestCharIndex(wide, point, 1)).toBe(0);
    // 宽图上横向差 0.1 相当于纵向差 1.0，于是换成纵向更近的那个。
    expect(nearestCharIndex(wide, point, 10)).toBe(1);
  });

  it('没有字时返回 -1', () => {
    expect(nearestCharIndex(null, { x: 0, y: 0 })).toBe(-1);
  });
});

describe('lineCharRange', () => {
  const layer = layerOf(['ab', 'cd'], [...row('ab', 0), ...row('cd', 1)]);

  it('给出这个字所在行的首尾下标', () => {
    expect(lineCharRange(layer, 0)).toEqual([0, 1]);
    expect(lineCharRange(layer, 3)).toEqual([2, 3]);
  });

  it('越界返回 null', () => {
    expect(lineCharRange(layer, -1)).toBeNull();
    expect(lineCharRange(layer, 9)).toBeNull();
  });
});

describe('wordCharRange', () => {
  it('英文单词之间有原文空格时，即使物理间距很窄也分别选择', () => {
    const layer = layerOf(['A B'], [makeChar('A', 0, 0, 0, 7, 20), makeChar('B', 0, 10, 0, 7, 20)]);
    expect(wordCharRange(layer, 0)).toEqual([0, 0]);
    expect(wordCharRange(layer, 1)).toEqual([1, 1]);
  });

  // "hello world"：hello 在 0..50，world 从 90 开始，空隙远大于半个字高。
  const hello = row('hello', 0, 0, 10);
  const world = row('world', 0, 90, 10);
  const layer = layerOf(['hello world'], [...hello, ...world]);

  it('英文按空隙切词，双击只选到词尾', () => {
    expect(wordCharRange(layer, 1)).toEqual([0, 4]);
    expect(wordCharRange(layer, 6)).toEqual([5, 9]);
  });

  it('中文没有词边界，整行就是一块', () => {
    const chinese = layerOf(['你好'], row('你好', 0));
    expect(wordCharRange(chinese, 0)).toEqual([0, 1]);
  });

  it('越界返回 null', () => {
    expect(wordCharRange(layer, 42)).toBeNull();
  });

  it('宽图按物理横向间距切词', () => {
    const wide = layerOf(
      ['ab cd'],
      [
        makeChar('a', 0, 0, 0, 10, 20),
        makeChar('b', 0, 10, 0, 10, 20),
        makeChar('c', 0, 50, 0, 10, 20),
        makeChar('d', 0, 60, 0, 10, 20),
      ],
      1000,
      100,
    );
    expect(wordCharRange(wide, 1, 10)).toEqual([0, 1]);
  });

  it('窄图不会把物理上相邻的字拆开', () => {
    const narrow = layerOf(
      ['ab'],
      [
        makeChar('a', 0, 0, 0, 10, 20),
        makeChar('b', 0, 12, 0, 10, 20),
      ],
      100,
      1000,
    );
    expect(wordCharRange(narrow, 0, 0.1)).toEqual([0, 1]);
  });
});

describe('isPointInImage', () => {
  it('只接受图片归一化范围内的点', () => {
    expect(isPointInImage({ x: 0, y: 0 })).toBe(true);
    expect(isPointInImage({ x: 1, y: 1 })).toBe(true);
    expect(isPointInImage({ x: -0.01, y: 0.5 })).toBe(false);
    expect(isPointInImage({ x: 0.5, y: 1.01 })).toBe(false);
    expect(isPointInImage(null)).toBe(false);
  });
});

describe('lineRectAt', () => {
  it('把一行的字并成一条矩形（悬停整行高亮用）', () => {
    const layer = layerOf(['ab'], row('ab', 0));
    const rect = lineRectAt(layer, 0)!;
    expect(rect.left).toBeCloseTo(0, 6);
    expect(rect.right).toBeCloseTo(0.02, 6);
    expect(rect.top).toBeCloseTo(0, 6);
    expect(rect.bottom).toBeCloseTo(0.04, 6);
  });

  it('越界返回 null', () => {
    expect(lineRectAt(null, 0)).toBeNull();
  });
});

describe('rectFromPoints / rectIsEmpty', () => {
  it('两个点顺序任意，都收进 0..1', () => {
    expect(rectFromPoints({ x: 0.8, y: 0.6 }, { x: 0.2, y: 0.1 })).toEqual({
      left: 0.2,
      top: 0.1,
      right: 0.8,
      bottom: 0.6,
    });
    expect(rectFromPoints({ x: -1, y: -1 }, { x: 3, y: 3 })).toEqual({
      left: 0,
      top: 0,
      right: 1,
      bottom: 1,
    });
  });

  it('零面积算空', () => {
    expect(rectIsEmpty({ left: 0.5, top: 0.5, right: 0.5, bottom: 0.5 })).toBe(true);
    expect(rectIsEmpty({ left: 0.5, top: 0.5, right: 0.6, bottom: 0.6 })).toBe(false);
  });
});
