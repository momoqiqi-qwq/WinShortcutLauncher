import { describe, expect, it } from 'vitest';
import {
  DOUBLE_CLICK_ZOOM,
  FRAME_MIN_PX,
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  focusGeometry,
  focusPanLimits,
  frameResizeHandleAt,
  frameRectIsUseful,
  isPannable,
  resizeFrameRect,
  stageCursor,
  wheelDeltaPixels,
  zoomFromWheel,
} from '../imageViewerGesture';

describe('clampZoom', () => {
  it('把越界与脏值收回 1×–8×', () => {
    expect(clampZoom(0.2)).toBe(MIN_ZOOM);
    expect(clampZoom(99)).toBe(MAX_ZOOM);
    expect(clampZoom(Number.NaN)).toBe(MIN_ZOOM);
    expect(clampZoom(2.4)).toBe(2.4);
  });

  it('双击倍率落在允许区间里', () => {
    expect(clampZoom(DOUBLE_CLICK_ZOOM)).toBe(DOUBLE_CLICK_ZOOM);
  });
});

describe('wheelDeltaPixels', () => {
  it('按 deltaMode 把行/页换算成像素', () => {
    expect(wheelDeltaPixels(100)).toBe(100);
    expect(wheelDeltaPixels(3, 1)).toBe(48);
    expect(wheelDeltaPixels(1, 2)).toBe(400);
    expect(wheelDeltaPixels(Number.NaN)).toBe(0);
  });
});

describe('zoomFromWheel', () => {
  it('向上滚放大、向下滚缩小', () => {
    expect(zoomFromWheel(1, -100)).toBeCloseTo(1.1618, 3);
    expect(zoomFromWheel(2, 100)).toBeCloseTo(1.7214, 3);
  });

  it('连续两格是叠加的，不会各自基于同一个旧值算完就停住', () => {
    let zoom = 1;
    zoom = zoomFromWheel(zoom, -100);
    zoom = zoomFromWheel(zoom, -100);
    expect(zoom).toBeCloseTo(1.3499, 3);
  });

  it('1× 时向下滚不会掉到适屏以下', () => {
    expect(zoomFromWheel(1, 240)).toBe(MIN_ZOOM);
  });

  it('滚到上限就停在 8×', () => {
    expect(zoomFromWheel(7.8, -1000)).toBe(MAX_ZOOM);
  });
});

describe('isPannable', () => {
  it('只有放大之后才有平移余地', () => {
    expect(isPannable(MIN_ZOOM)).toBe(false);
    expect(isPannable(1.001)).toBe(false);
    expect(isPannable(1.2)).toBe(true);
  });
});

describe('stageCursor', () => {
  it('取字优先于一切', () => {
    expect(stageCursor({ selecting: true, panning: true, pannable: true })).toBe('select');
  });

  it('框选模式也是十字光标，压过抓手', () => {
    expect(stageCursor({ selecting: false, panning: false, pannable: true, framing: true })).toBe('select');
  });

  it('拖动中显示 grabbing', () => {
    expect(stageCursor({ selecting: false, panning: true, pannable: true })).toBe('grabbing');
  });

  it('放大后可以抓，1× 是普通箭头', () => {
    expect(stageCursor({ selecting: false, panning: false, pannable: true })).toBe('grab');
    expect(stageCursor({ selecting: false, panning: false, pannable: false })).toBe('default');
  });
});

describe('focusGeometry', () => {
  const stage = { width: 1000, height: 600 };
  const display = { width: 900, height: 500 };

  it('框内那块等比铺满舞台（宽高比不变）', () => {
    const geometry = focusGeometry({ stage, display, focus: { left: 0.25, top: 0.2, right: 0.75, bottom: 0.6 } });
    expect(geometry).not.toBeNull();
    // 框是 450×200，舞台 1000×600 —— 受宽度限制，倍率 1000/450。
    expect(geometry!.width).toBeCloseTo(450, 5);
    expect(geometry!.height).toBeCloseTo(200, 5);
    expect(geometry!.fit).toBeCloseTo(1000 / 450, 5);
    expect(geometry!.width * geometry!.fit).toBeCloseTo(1000, 5);
  });

  it('位移把框心挪到画布中心', () => {
    const geometry = focusGeometry({ stage, display, focus: { left: 0.25, top: 0.2, right: 0.75, bottom: 0.6 } })!;
    // 框心横向正好在正中，纵向偏上 50px（display 尺寸下），乘上倍率后往下推。
    expect(geometry.offsetX).toBeCloseTo(0, 5);
    expect(geometry.offsetY).toBeCloseTo(50 * (1000 / 450), 5);
  });

  it('裁剪路径按百分比裁掉框外', () => {
    const geometry = focusGeometry({ stage, display, focus: { left: 0.25, top: 0.2, right: 0.75, bottom: 0.6 } })!;
    expect(geometry.clip).toBe('inset(20.000% 25.000% 40.000% 25.000%)');
  });

  it('图片还没量出来、框只有一两个像素时都当作没框', () => {
    expect(focusGeometry({ stage, display: { width: 0, height: 0 }, focus: { left: 0, top: 0, right: 1, bottom: 1 } })).toBeNull();
    expect(
      focusGeometry({ stage, display, focus: { left: 0.5, top: 0.5, right: 0.5, bottom: 0.5 } }),
    ).toBeNull();
  });

  it('框越界也按 0..1 收住，不会裁出负数', () => {
    const geometry = focusGeometry({ stage, display, focus: { left: -0.4, top: 0, right: 1.6, bottom: 1 } })!;
    expect(geometry.clip).toBe('inset(0.000% 0.000% 0.000% 0.000%)');
  });
});

describe('focusPanLimits', () => {
  const stage = { width: 1000, height: 600 };
  const geometry = focusGeometry({
    stage,
    display: { width: 900, height: 500 },
    focus: { left: 0.25, top: 0.2, right: 0.75, bottom: 0.6 },
  })!;

  it('刚框完（1×）框内正好铺满，没有可拖的余地', () => {
    const limits = focusPanLimits(geometry, stage, MIN_ZOOM);
    expect(limits.x).toBeCloseTo(0, 5);
    expect(limits.y).toBeCloseTo(0, 5);
  });

  it('放大后能拖的范围跟着放大，且比舞台多出多少就能拖多少', () => {
    const limits = focusPanLimits(geometry, stage, 2);
    expect(limits.x).toBeCloseTo((geometry.width * geometry.fit * 2 - stage.width) / 2, 5);
    expect(limits.x).toBeCloseTo(500, 5);
    expect(limits.y).toBeGreaterThan(0);
  });
});

describe('frameRectIsUseful', () => {
  const display = { width: 800, height: 600 };

  it('误点一下（几像素）不算数', () => {
    expect(frameRectIsUseful({ left: 0.5, top: 0.5, right: 0.501, bottom: 0.501 }, display)).toBe(false);
    expect(FRAME_MIN_PX).toBe(10);
  });

  it('拖出足够大的一块才算', () => {
    expect(frameRectIsUseful({ left: 0.2, top: 0.2, right: 0.4, bottom: 0.4 }, display)).toBe(true);
  });

  it('量不到图片尺寸时退回 2% 的比例门槛', () => {
    expect(frameRectIsUseful({ left: 0.4, top: 0.4, right: 0.41, bottom: 0.41 }, null)).toBe(false);
    expect(frameRectIsUseful({ left: 0.4, top: 0.4, right: 0.5, bottom: 0.5 })).toBe(true);
  });

  it('零面积永远不算', () => {
    expect(frameRectIsUseful({ left: 0.3, top: 0.3, right: 0.3, bottom: 0.3 }, display)).toBe(false);
  });
});

describe('frame resize handles', () => {
  const rect = { left: 0.2, top: 0.25, right: 0.8, bottom: 0.75 };

  it('识别边和角附近的控制点', () => {
    expect(frameResizeHandleAt(rect, { x: 0.2, y: 0.5 }, 0.01, 0.01)).toBe('w');
    expect(frameResizeHandleAt(rect, { x: 0.8, y: 0.25 }, 0.01, 0.01)).toBe('ne');
    expect(frameResizeHandleAt(rect, { x: 0.5, y: 0.75 }, 0.01, 0.01)).toBe('s');
    expect(frameResizeHandleAt(rect, { x: 0.5, y: 0.5 }, 0.01, 0.01)).toBeNull();
  });

  it('拖边更新对应方向，拖过对边会自动翻转', () => {
    expect(resizeFrameRect(rect, 'e', { x: 0.9, y: 0.5 })).toEqual({ ...rect, right: 0.9 });
    expect(resizeFrameRect(rect, 'nw', { x: 0.9, y: 0.9 })).toEqual({
      left: 0.8,
      top: 0.75,
      right: 0.9,
      bottom: 0.9,
    });
  });
});
