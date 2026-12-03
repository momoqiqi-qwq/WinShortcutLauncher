/**
 * v236: 便签右键菜单里二级菜单（分界线 / 文字颜色）的定位计算。
 *
 * 单独抽成纯函数的原因：之前的实现把「量尺寸 → 算位置 → 写进 style」全塞在
 * useLayoutEffect 里，窗口窄、菜单贴右边缘、便签面板只占半屏时算出来的坐标
 * 会把二级菜单推到可见区域外（表现为「右键 → 插入分界线 → 什么都没有」）。
 * 抽出来以后可以拿固定输入做断言，几何问题不再靠肉眼碰运气。
 */

export interface SubmenuAnchor {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SubmenuSize {
  width: number;
  height: number;
}

export interface SubmenuViewport {
  width: number;
  height: number;
}

export interface SubmenuPlacement {
  left: number;
  top: number;
  /** 展开方向：right = 菜单右侧，left = 菜单左侧（贴右边缘时左翻） */
  side: 'left' | 'right';
  /** 允许的最大高度（超出就内部滚动） */
  maxHeight: number;
  /** true = 向上翻（下方放不下、上方更宽裕） */
  flippedUp: boolean;
}

function clamp(value: number, min: number, max: number) {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * @param anchor 一级菜单项（「插入分界线」那一行）的视口矩形
 * @param size 二级菜单自身尺寸（宽度不足时会先用最小宽度）
 * @param viewport 视口尺寸
 */
export function computeSubmenuPlacement(
  anchor: SubmenuAnchor,
  size: SubmenuSize,
  viewport: SubmenuViewport,
  options: { margin?: number; gap?: number; minWidth?: number; alignOffset?: number } = {},
): SubmenuPlacement {
  const margin = options.margin ?? 8;
  const gap = options.gap ?? 6;
  const minWidth = options.minWidth ?? 256;
  const alignOffset = options.alignOffset ?? 8;

  const maxWidth = Math.max(160, viewport.width - margin * 2);
  const width = Math.min(maxWidth, Math.max(minWidth, Math.round(size.width) || minWidth));
  const maxHeight = Math.max(160, viewport.height - margin * 2);
  const height = Math.min(maxHeight, Math.max(1, Math.round(size.height) || maxHeight));

  const rightLeft = anchor.right + gap;
  const leftLeft = anchor.left - gap - width;
  const roomRight = viewport.width - margin - rightLeft;
  const roomLeft = anchor.left - gap - margin;

  let side: 'left' | 'right';
  if (roomRight >= width) side = 'right';
  else if (roomLeft >= width) side = 'left';
  else if (roomRight >= roomLeft) side = 'right';
  else side = 'left';

  const desiredLeft = side === 'right' ? rightLeft : leftLeft;
  const left = clamp(desiredLeft, margin, Math.max(margin, viewport.width - margin - width));

  const downTop = anchor.top - alignOffset;
  const upTop = anchor.bottom + alignOffset - height;
  const fitsDown = downTop + height <= viewport.height - margin;
  const fitsUp = upTop >= margin;
  const flippedUp = !fitsDown && (fitsUp || upTop > margin);
  const desiredTop = flippedUp ? upTop : downTop;
  const top = clamp(desiredTop, margin, Math.max(margin, viewport.height - margin - height));

  return { left, top, side, maxHeight, flippedUp };
}
