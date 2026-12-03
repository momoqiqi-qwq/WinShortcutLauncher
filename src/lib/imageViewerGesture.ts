/**
 * v203: 图片预览的手势与光标判定。
 *
 * 上一版把「拖动 = 平移」写成了无条件行为，光标于是永远是抓手，
 * 在 1× 的适屏状态里拖也拖不动什么、双击又只会放大 —— 想双击选字根本没门。
 * 这里把「什么时候该抓手、滚轮一格放大多少、双击落在哪个词上」抽成纯函数，
 * 组件只负责把结果翻译成 class 和 state。测试见 `__tests__/imageViewerGesture.test.ts`。
 */

import type { NormalizedRect, Point } from './ocrSelection';

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;
/** 工具栏 + / - 按钮与键盘的固定步进。 */
export const ZOOM_STEP = 1.2;
/** 1× 状态下双击放大到的倍率。 */
export const DOUBLE_CLICK_ZOOM = 2.4;

export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return MIN_ZOOM;
  return Math.min(Math.max(value, MIN_ZOOM), MAX_ZOOM);
}

/**
 * 滚轮的 delta 换算成像素。
 * `deltaMode`：0 = 像素（触控板 / 精确滚轮）、1 = 行、2 = 页。
 */
export function wheelDeltaPixels(deltaY: number, deltaMode = 0): number {
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1;
  const value = Number.isFinite(deltaY) ? deltaY : 0;
  return value * unit;
}

/**
 * 滚轮 → 目标倍率。
 *
 * 用指数映射（而不是「一格 ×1.2」）：普通鼠标一格 100px 约 1.16 倍，
 * 触控板的小幅滑动也能连续地放大，不会出现「滚了半天还在原地」。
 */
export function zoomFromWheel(current: number, deltaY: number, deltaMode = 0): number {
  const pixels = wheelDeltaPixels(deltaY, deltaMode);
  return clampZoom(current * Math.exp(-pixels * 0.0015));
}

/**
 * 现在有没有平移的余地。
 *
 * 1× 时图片按 `max-width/max-height: 100%` 整张放进舞台，本来就没有超出部分，
 * 这时拖动只会让图离开原位 —— 所以只有放大之后才算「可拖动」。
 */
export function isPannable(zoom: number): boolean {
  return zoom > MIN_ZOOM + 0.001;
}

export type StageCursor = 'default' | 'grab' | 'grabbing' | 'select';

/** 舞台光标：取字/框选时是十字，放大后是抓手，1× 就是普通箭头。 */
export function stageCursor(input: {
  selecting: boolean;
  panning: boolean;
  pannable: boolean;
  /** v204：框选模式也算「十字手」。 */
  framing?: boolean;
}): StageCursor {
  if (input.framing || input.selecting) return 'select';
  if (input.panning) return 'grabbing';
  if (input.pannable) return 'grab';
  return 'default';
}

/* ---------------------------------------------------------------- v204 框选 */

/** 像素尺寸。 */
export interface Size {
  width: number;
  height: number;
}

/**
 * 「只看框内」的几何。
 *
 * 图片本身是按适屏尺寸摆的（`display` = 画布在 1× 下的像素尺寸），
 * 框选之后要把框内那块放大到尽量铺满舞台（`fit`，等比、绝不拉伸），
 * 同时把画布裁成只剩框内（`clip`），框外的像素根本不画出来。
 * 位移用 `offsetX/offsetY` 表示「倍率 1 时把框心挪到舞台中心」的量，
 * 真实位移再乘上当前倍率 —— 这样滚轮缩放时锚点换算和普通预览完全一致。
 */
export interface FocusGeometry {
  /** 框内内容铺满舞台的等比倍率。 */
  fit: number;
  /** 框内内容在 1× 画布坐标下的像素尺寸。 */
  width: number;
  height: number;
  /** 倍率 1 时把框心对齐到舞台中心所需的位移。 */
  offsetX: number;
  offsetY: number;
  /** 画布自身坐标系下的裁剪路径，框外一律不画。 */
  clip: string;
}

export type FrameResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/**
 * 找到框选矩形附近的边/角控制点。
 *
 * 坐标和矩形都已经归一化到 0..1，容差由调用方按当前画布尺寸换算，
 * 这样图片放大后控制点的实际可点击范围仍保持稳定。
 */
export function frameResizeHandleAt(
  rect: NormalizedRect,
  point: Point,
  toleranceX = 0.02,
  toleranceY = 0.02,
): FrameResizeHandle | null {
  if (!(rect.right > rect.left) || !(rect.bottom > rect.top)) return null;
  const nearLeft = Math.abs(point.x - rect.left) <= toleranceX
    && point.y >= rect.top - toleranceY && point.y <= rect.bottom + toleranceY;
  const nearRight = Math.abs(point.x - rect.right) <= toleranceX
    && point.y >= rect.top - toleranceY && point.y <= rect.bottom + toleranceY;
  const nearTop = Math.abs(point.y - rect.top) <= toleranceY
    && point.x >= rect.left - toleranceX && point.x <= rect.right + toleranceX;
  const nearBottom = Math.abs(point.y - rect.bottom) <= toleranceY
    && point.x >= rect.left - toleranceX && point.x <= rect.right + toleranceX;

  if (nearTop && nearLeft) return 'nw';
  if (nearTop && nearRight) return 'ne';
  if (nearBottom && nearLeft) return 'sw';
  if (nearBottom && nearRight) return 'se';
  if (nearTop) return 'n';
  if (nearBottom) return 's';
  if (nearLeft) return 'w';
  if (nearRight) return 'e';
  return null;
}

/** 根据边/角控制点更新框选矩形，允许拖过对边后自动翻转方向。 */
export function resizeFrameRect(
  rect: NormalizedRect,
  handle: FrameResizeHandle,
  point: Point,
): NormalizedRect {
  let left = rect.left;
  let right = rect.right;
  let top = rect.top;
  let bottom = rect.bottom;
  const x = clamp01(point.x);
  const y = clamp01(point.y);
  if (handle.includes('w')) left = x;
  if (handle.includes('e')) right = x;
  if (handle.includes('n')) top = y;
  if (handle.includes('s')) bottom = y;
  return {
    left: Math.min(left, right),
    top: Math.min(top, bottom),
    right: Math.max(left, right),
    bottom: Math.max(top, bottom),
  };
}

/**
 * 整块拖动：`dx`/`dy` 是归一化坐标下的位移，尺寸不变、只许在图里挪。
 *
 * v230：框已经定下之后，按在框里拖 = 挪位置（以前只能拖边角，想挪只能重画）。
 */
export function moveFrameRect(rect: NormalizedRect, dx: number, dy: number): NormalizedRect {
  const left = clamp01(rect.left);
  const right = clamp01(rect.right);
  const top = clamp01(rect.top);
  const bottom = clamp01(rect.bottom);
  const width = right - left;
  const height = bottom - top;
  const stepX = Number.isFinite(dx) ? dx : 0;
  const stepY = Number.isFinite(dy) ? dy : 0;
  const nextLeft = Math.min(Math.max(left + stepX, 0), Math.max(0, 1 - width));
  const nextTop = Math.min(Math.max(top + stepY, 0), Math.max(0, 1 - height));
  return {
    left: round4(nextLeft),
    top: round4(nextTop),
    right: round4(nextLeft + width),
    bottom: round4(nextTop + height),
  };
}

/** 项目里存的缩略图框（x / y / 宽 / 高）→ 框选手势用的矩形（left / top / right / bottom）。 */
export function rectFromCrop(crop: { x: number; y: number; width: number; height: number }): NormalizedRect {
  const x = Number.isFinite(crop.x) ? crop.x : 0;
  const y = Number.isFinite(crop.y) ? crop.y : 0;
  const width = Number.isFinite(crop.width) ? crop.width : 0;
  const height = Number.isFinite(crop.height) ? crop.height : 0;
  const left = clamp01(x);
  const top = clamp01(y);
  return {
    left: round4(left),
    top: round4(top),
    // 用**没夹过**的 x + 宽 算右/下边：越界的框被夹回来时，边上那一截才算真的丢掉。
    right: round4(Math.max(left, clamp01(x + width))),
    bottom: round4(Math.max(top, clamp01(y + height))),
  };
}

/** 框选手势的矩形 → 项目里存的缩略图框。 */
export function cropFromRect(rect: NormalizedRect): { x: number; y: number; width: number; height: number } {
  const left = clamp01(rect.left);
  const top = clamp01(rect.top);
  return {
    x: round4(left),
    y: round4(top),
    width: round4(Math.max(0, clamp01(rect.right) - left)),
    height: round4(Math.max(0, clamp01(rect.bottom) - top)),
  };
}

/** 归一化坐标只留 4 位小数：够细（万分之一 ≈ 10px 图上的 1px 级），又不带浮点尾巴。 */
function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function percent(value: number): string {
  return `${(clamp01(value) * 100).toFixed(3)}%`;
}

/**
 * 归一化框选 → 缩放/位移/裁剪路径。
 *
 * 尺寸测不出来（图还没加载、舞台是 0）时返回 `null`，调用方按普通预览画就行。
 */
export function focusGeometry(input: { stage: Size; display: Size; focus: NormalizedRect }): FocusGeometry | null {
  const { stage, display, focus } = input;
  if (!(display.width > 0) || !(display.height > 0)) return null;

  const left = clamp01(focus.left);
  const right = clamp01(focus.right);
  const top = clamp01(focus.top);
  const bottom = clamp01(focus.bottom);
  const width = (right - left) * display.width;
  const height = (bottom - top) * display.height;
  // 一两个像素的框没有「铺满」可言，直接当作没框。
  if (!(width > 1) || !(height > 1)) return null;

  const stageWidth = stage.width > 0 ? stage.width : width;
  const stageHeight = stage.height > 0 ? stage.height : height;
  const raw = Math.min(stageWidth / width, stageHeight / height);
  const fit = Number.isFinite(raw) && raw > 0 ? raw : 1;

  const centerX = ((left + right) / 2 - 0.5) * display.width;
  const centerY = ((top + bottom) / 2 - 0.5) * display.height;

  return {
    fit,
    width,
    height,
    offsetX: -centerX * fit,
    offsetY: -centerY * fit,
    clip: `inset(${percent(top)} ${percent(1 - right)} ${percent(1 - bottom)} ${percent(left)})`,
  };
}

/**
 * 框选视图里平移的极限。
 *
 * 只有「框内那块」被画出来，所以能拖的范围也只看它：框比舞台大就能拖到看边角，
 * 框比舞台小就钉在中间 —— 不能像普通预览那样留 72px 余量，那会让焦点内容滑出画面。
 */
export function focusPanLimits(geometry: FocusGeometry, stage: Size, zoom: number): Point {
  const scale = geometry.fit * (Number.isFinite(zoom) ? zoom : MIN_ZOOM);
  return {
    x: Math.max(0, (geometry.width * scale - stage.width) / 2),
    y: Math.max(0, (geometry.height * scale - stage.height) / 2),
  };
}

/** 框太小（误点一下）不算数，免得双击/单击就把画面切成一个针眼。 */
export const FRAME_MIN_PX = 10;

/** 这次框选够不够大，值得切成「只看框内」。 */
export function frameRectIsUseful(rect: NormalizedRect, display?: Size | null): boolean {
  const width = rect.right - rect.left;
  const height = rect.bottom - rect.top;
  if (!(width > 0) || !(height > 0)) return false;
  if (display && display.width > 0 && display.height > 0) {
    return width * display.width >= FRAME_MIN_PX && height * display.height >= FRAME_MIN_PX;
  }
  return width >= 0.02 && height >= 0.02;
}

/** 单击落框的默认边长比：显示区的三分之一。 */
export const DEFAULT_FRAME_RATIO = 1 / 3;

/**
 * v231：在框选状态里**单击一次**就落一个框，不用先拖出两个角。
 *
 * 尺寸沿用上次的框（`saved`，改过位置就按改过的来），没有就用显示区的三分之一；
 * 位置以点击点为框心，贴边时整体往里推，不会露出一半在画外。
 */
export function frameAround(center: Point, size: Size): NormalizedRect {
  const width = Math.min(Math.max(Number.isFinite(size.width) ? size.width : DEFAULT_FRAME_RATIO, 0.05), 1);
  const height = Math.min(Math.max(Number.isFinite(size.height) ? size.height : DEFAULT_FRAME_RATIO, 0.05), 1);
  const left = Math.min(Math.max(center.x - width / 2, 0), 1 - width);
  const top = Math.min(Math.max(center.y - height / 2, 0), 1 - height);
  return {
    left: round4(left),
    top: round4(top),
    right: round4(left + width),
    bottom: round4(top + height),
  };
}

/** 单击落框用多大：上次那个框就多大，没有就三分之一。 */
export function defaultFrameSize(saved?: NormalizedRect | null): Size {
  if (saved) {
    const width = saved.right - saved.left;
    const height = saved.bottom - saved.top;
    if (width > 0 && height > 0) return { width, height };
  }
  return { width: DEFAULT_FRAME_RATIO, height: DEFAULT_FRAME_RATIO };
}


