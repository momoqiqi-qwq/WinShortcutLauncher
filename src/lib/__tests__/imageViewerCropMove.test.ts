import { describe, expect, it } from 'vitest';

import { cropFromRect, defaultFrameSize, frameAround, moveFrameRect, rectFromCrop } from '../imageViewerGesture';

describe('frameAround / defaultFrameSize（单击落框，v231）', () => {
  it('以点击点为框心，尺寸原样保留', () => {
    const rect = frameAround({ x: 0.5, y: 0.5 }, { width: 0.2, height: 0.4 });
    expect(rect.left).toBeCloseTo(0.4, 6);
    expect(rect.top).toBeCloseTo(0.3, 6);
    expect(rect.right).toBeCloseTo(0.6, 6);
    expect(rect.bottom).toBeCloseTo(0.7, 6);
  });

  it('点在角上时整体往里推，不会有一半落在画外', () => {
    const rect = frameAround({ x: 0.02, y: 0.98 }, { width: 0.3, height: 0.3 });
    expect(rect.left).toBe(0);
    expect(rect.top).toBeCloseTo(0.7, 6);
    expect(rect.right).toBeCloseTo(0.3, 6);
    expect(rect.bottom).toBeCloseTo(1, 6);
  });

  it('尺寸被夹在 5%…100% 之间', () => {
    const tiny = frameAround({ x: 0.5, y: 0.5 }, { width: 0, height: -3 });
    expect(tiny.right - tiny.left).toBeCloseTo(0.05, 6);
    expect(tiny.bottom - tiny.top).toBeCloseTo(0.05, 6);
    const huge = frameAround({ x: 0.5, y: 0.5 }, { width: 9, height: 9 });
    expect(huge).toEqual({ left: 0, top: 0, right: 1, bottom: 1 });
  });

  it('默认尺寸：有上次的框就沿用，没有就用三分之一', () => {
    expect(defaultFrameSize(null)).toEqual({ width: 1 / 3, height: 1 / 3 });
    expect(defaultFrameSize({ left: 0.1, top: 0.2, right: 0.5, bottom: 0.4 }))
      .toEqual({ width: 0.4, height: 0.2 });
  });
});

describe('moveFrameRect（整块挪框，v230）', () => {
  const rect = { left: 0.2, top: 0.3, right: 0.6, bottom: 0.7 };

  it('普通位移：尺寸不变，位置按增量走', () => {
    const moved = moveFrameRect(rect, 0.1, -0.1);
    expect(moved.left).toBeCloseTo(0.3, 6);
    expect(moved.top).toBeCloseTo(0.2, 6);
    expect(moved.right).toBeCloseTo(0.7, 6);
    expect(moved.bottom).toBeCloseTo(0.6, 6);
    expect(moved.right - moved.left).toBeCloseTo(0.4, 6);
    expect(moved.bottom - moved.top).toBeCloseTo(0.4, 6);
  });

  it('往左上顶到底时贴边停住，尺寸不变', () => {
    const moved = moveFrameRect(rect, -0.9, -0.9);
    expect(moved.left).toBe(0);
    expect(moved.top).toBe(0);
    expect(moved.right).toBeCloseTo(0.4, 6);
    expect(moved.bottom).toBeCloseTo(0.4, 6);
  });

  it('往右下拖到底时右/下边贴 1，不出图', () => {
    const moved = moveFrameRect(rect, 0.9, 0.9);
    expect(moved.right).toBeCloseTo(1, 6);
    expect(moved.bottom).toBeCloseTo(1, 6);
    expect(moved.left).toBeCloseTo(0.6, 6);
    expect(moved.top).toBeCloseTo(0.6, 6);
  });

  it('半个图那么大的框也只能贴边，不会被推成负数', () => {
    const big = { left: 0.25, top: 0.25, right: 0.75, bottom: 0.75 };
    const moved = moveFrameRect(big, 1, 1);
    expect(moved.left).toBeCloseTo(0.5, 6);
    expect(moved.top).toBeCloseTo(0.5, 6);
    expect(moved.right).toBeCloseTo(1, 6);
    expect(moved.bottom).toBeCloseTo(1, 6);
  });

  it('NaN 增量当作 0，不毁掉框', () => {
    const moved = moveFrameRect(rect, Number.NaN, Number.NaN);
    expect(moved.left).toBeCloseTo(rect.left, 6);
    expect(moved.top).toBeCloseTo(rect.top, 6);
    expect(moved.right).toBeCloseTo(rect.right, 6);
    expect(moved.bottom).toBeCloseTo(rect.bottom, 6);
  });
});

describe('rectFromCrop / cropFromRect（项目字段 ↔ 手势矩形）', () => {
  it('x/y/宽高 换成 left/top/right/bottom', () => {
    expect(rectFromCrop({ x: 0.1, y: 0.2, width: 0.3, height: 0.4 })).toEqual({
      left: 0.1,
      top: 0.2,
      right: 0.4,
      bottom: 0.6,
    });
  });

  it('来回换一圈数值不变', () => {
    const crop = { x: 0.12, y: 0.34, width: 0.5, height: 0.25 };
    const back = cropFromRect(rectFromCrop(crop));
    expect(back.x).toBeCloseTo(crop.x, 6);
    expect(back.y).toBeCloseTo(crop.y, 6);
    expect(back.width).toBeCloseTo(crop.width, 6);
    expect(back.height).toBeCloseTo(crop.height, 6);
  });

  it('越界的框被夹回图里（负值 / 超出 1）', () => {
    const rect = rectFromCrop({ x: -0.2, y: 0.8, width: 0.5, height: 0.5 });
    expect(rect).toEqual({ left: 0, top: 0.8, right: 0.3, bottom: 1 });

    const crop = cropFromRect({ left: -1, top: 0.2, right: 2, bottom: 0.5 });
    expect(crop.x).toBe(0);
    expect(crop.y).toBeCloseTo(0.2, 6);
    expect(crop.width).toBe(1);
    expect(crop.height).toBeCloseTo(0.3, 6);
  });
});
