import type { DisplaySettings } from '../types';

/**
 * v148: 相邻颜色组合。
 *
 * v147 里每个子目录 / 项目各自用自己选的颜色互不影响。这里补上「相邻组合」：
 * 同一容器（左侧子目录列表、内容区项目网格）内相邻的若干项并成一组，
 * 组内共用第一个有色项的颜色作基色，其余成员取该基色的同色系深浅。
 * `groupTint` 为 0 时组内完全同色，视觉上就是「相邻几项组合成一个整块」。
 */

export interface ColorFrameEntry {
  id: string;
  color?: string;
}

export interface ColorFrameBlendOptions {
  blend: DisplaySettings['colorFrameBlend'];
  /** 每几项并成一组（2–6）。 */
  groupSize: number;
  /** 组内每格相对基色的混白比例（0–0.6），0 表示组内完全同色。 */
  groupTint: number;
}

interface ParsedColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** 组内最深的一格最多混到 80% 白，避免多层叠加后压成纯白看不清。 */
const MAX_CUMULATIVE_TINT = 0.8;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_PATTERN.test(value.trim());
}

function parseColor(value: string | undefined): ParsedColor | null {
  if (!isHexColor(value)) return null;
  const hex = value.trim().slice(1);
  const expanded = hex.length <= 4 ? hex.split('').map((part) => part + part).join('') : hex;
  const hasAlpha = expanded.length === 8;
  return {
    r: Number.parseInt(expanded.slice(0, 2), 16),
    g: Number.parseInt(expanded.slice(2, 4), 16),
    b: Number.parseInt(expanded.slice(4, 6), 16),
    a: hasAlpha ? Number.parseInt(expanded.slice(6, 8), 16) / 255 : 1,
  };
}

function toHexChannel(value: number) {
  return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
}

function formatColor(color: ParsedColor) {
  const base = `#${toHexChannel(color.r)}${toHexChannel(color.g)}${toHexChannel(color.b)}`;
  // 8 位色保留透明度，否则上色时会出现「本来半透明、框突然变实」的跳变。
  return color.a >= 1 ? base : `${base}${toHexChannel(color.a * 255)}`;
}

/** 把颜色朝白色混 `amount`（0–1），得到同色系的浅色；非法色值原样返回。 */
export function tintColor(value: string, amount: number): string {
  const parsed = parseColor(value);
  if (!parsed) return value;
  const ratio = Math.max(0, Math.min(1, amount));
  if (ratio === 0) return value;
  return formatColor({
    r: parsed.r + (255 - parsed.r) * ratio,
    g: parsed.g + (255 - parsed.g) * ratio,
    b: parsed.b + (255 - parsed.b) * ratio,
    a: parsed.a,
  });
}

/**
 * v156: 同色相邻成组框。
 *
 * 与 v138「同色相邻父目录自动成组框」同一套规则，v166 起同时作用于内容区项目卡片和左侧子目录：
 * 按显示顺序找出「颜色相同且相邻」的项，数量 ≥2 才成组（单个项目 / 单个子目录不画额外的框）。
 * 颜色比较忽略大小写（`#FF0000` 与 `#ff0000` 视为同色），但框本身用组内第一项的原始写法。
 */
export interface ColorFrameCluster {
  id: string;
  color: string;
  itemIds: string[];
}

/** 按「颜色相同且相邻」切组；调用方给的是已解析成最终渲染色（含相邻组合结果）的条目。 */
export function resolveColorFrameClusters(entries: ColorFrameEntry[]): ColorFrameCluster[] {
  const result: ColorFrameCluster[] = [];
  let index = 0;
  while (index < entries.length) {
    const color = entries[index].color?.trim().toLowerCase();
    if (!color) {
      index += 1;
      continue;
    }
    let end = index + 1;
    while (end < entries.length && entries[end].color?.trim().toLowerCase() === color) end += 1;
    if (end - index >= 2) {
      result.push({
        id: `cluster-${entries[index].id}`,
        color: (entries[index].color as string).trim(),
        itemIds: entries.slice(index, end).map((entry) => entry.id),
      });
    }
    index = end;
  }
  return result;
}

/**
 * v259: 成组框的一段矩形（相对定位父级的 offset 坐标）。
 * 一组在网格里换行时会拆成多段，每段框住一行。
 */
export interface ColorClusterSegmentRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 差不到 1px 就算同一列：offsetLeft / offsetWidth 取整、UI 缩放都可能带一点误差。 */
const SEGMENT_COLUMN_TOLERANCE = 1;

/**
 * v259: 把「同一列里纵向叠着」的框段并成一个高框。
 *
 * v166 的通用成组框按 `offsetTop` 逐行拆段 —— 网格里这样是对的（一行一条，跨行也分得清），
 * 但**单列**布局里每一行就是一个成员，于是每个成员各自被圈了一圈，紧贴着它自己的彩色框，
 * 看上去就是「每个都套了两层框」。v189 的配置文件列表已经因为同一件事单独写过
 * 「一组只画一个矩形」的实现，这里把同一条规则补进通用组件：
 * 左边界和宽度都相同的相邻段 = 同一列，直接并成覆盖整组的一个框。
 *
 * 跨列的组（2 列网格里一行两项、下一行一项）宽度不同，仍按行拆开，不会被糊成一个大匣子。
 */
export function mergeColumnClusterSegments(
  segments: ColorClusterSegmentRect[],
): ColorClusterSegmentRect[] {
  if (segments.length < 2) return segments.slice();
  const sorted = segments.slice().sort((a, b) => a.top - b.top || a.left - b.left);
  const result: ColorClusterSegmentRect[] = [];
  let runStart = 0;
  for (let index = 1; index <= sorted.length; index += 1) {
    const head = sorted[runStart];
    const next = sorted[index];
    if (
      next
      && Math.abs(next.left - head.left) <= SEGMENT_COLUMN_TOLERANCE
      && Math.abs(next.width - head.width) <= SEGMENT_COLUMN_TOLERANCE
    ) continue;
    const run = sorted.slice(runStart, index);
    if (run.length === 1) {
      result.push(run[0]);
    } else {
      const left = Math.min(...run.map((segment) => segment.left));
      const top = Math.min(...run.map((segment) => segment.top));
      const right = Math.max(...run.map((segment) => segment.left + segment.width));
      const bottom = Math.max(...run.map((segment) => segment.top + segment.height));
      result.push({ left, top, width: right - left, height: bottom - top });
    }
    runStart = index;
  }
  return result;
}

/**
 * v260: 把框段的右边界夹进容器的右侧可视边界。
 *
 * `pad` 的本意是让描边落进元素之间的缝隙，所以右/下溢出按道理算「滚动内容」。但容器**不横向滚动**时，
 * 元素本来就顶到 padding box 的右缘，再往外扩 pad 就有 `pad - padding-right` 那么多跑到可视区外，
 * 描边被 `overflow` 裁掉 —— 单列并成一个大框之后，右边看着就是「没有边」，还会显得框超出了右缘。
 * 这里只收紧右边界（左边已由 clampInside 夹到 0），不动 top/height：竖向溢出仍属于滚动内容。
 */
export function clampClusterSegmentsToWidth(
  segments: ColorClusterSegmentRect[],
  maxRight: number,
): ColorClusterSegmentRect[] {
  if (!Number.isFinite(maxRight) || maxRight <= 0) return segments.slice();
  return segments.map((segment) => {
    const right = Math.min(segment.left + segment.width, maxRight);
    return { ...segment, width: Math.max(0, right - segment.left) };
  });
}

/**
 * v227: 把一整组（同色相邻）项目按块搬到目标项目的前面 / 后面。
 *
 * 抓成组框拖动时用：成员在块内保持原有相对顺序，返回的数组仍是**完整**的显示顺序，
 * 调用方可以直接交给 `reorderItems`。
 * 目标本身属于这一组、或目标不在列表里时原样返回，避免把块插回自己身上。
 */
export function moveClusterBlock(
  ids: string[],
  memberIds: string[],
  targetId: string,
  before: boolean,
): string[] {
  const memberSet = new Set(memberIds);
  if (memberSet.has(targetId)) return ids;
  const block = ids.filter((id) => memberSet.has(id));
  if (block.length < 2) return ids;
  const rest = ids.filter((id) => !memberSet.has(id));
  const targetIndex = rest.indexOf(targetId);
  if (targetIndex < 0) return ids;
  const insertIndex = before ? targetIndex : targetIndex + 1;
  return [...rest.slice(0, insertIndex), ...block, ...rest.slice(insertIndex)];
}

export interface ClusterDropRect {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 使用拖动前的布局，避免补位后的卡片反过来改变鼠标命中的目标。 */
export function resolveClusterDropTarget(
  rects: ClusterDropRect[],
  memberIds: string[],
  x: number,
  y: number,
): { id: string; before: boolean } | null {
  const members = new Set(memberIds);
  // 回到原组的位置应恢复原顺序，而不是插入最近的其他卡片。
  if (rects.some((rect) => members.has(rect.id)
    && x >= rect.left && x <= rect.left + rect.width
    && y >= rect.top && y <= rect.top + rect.height)) return null;
  const candidates = rects.filter((rect) => !members.has(rect.id));
  const target = candidates.reduce<ClusterDropRect | null>((best, rect) => {
    const distance = (value: ClusterDropRect) => Math.hypot(
      Math.max(value.left - x, 0, x - value.left - value.width),
      Math.max(value.top - y, 0, y - value.top - value.height),
    );
    return !best || distance(rect) < distance(best) ? rect : best;
  }, null);
  if (!target) return null;
  const singleColumn = rects.every((rect) => Math.abs(rect.left - rects[0].left) < 1);
  const aboveOrBelow = y < target.top || y > target.top + target.height;
  return {
    id: target.id,
    before: singleColumn || aboveOrBelow
      ? y < target.top + target.height / 2
      : x < target.left + target.width / 2,
  };
}

export function clampGroupSize(value: number) {
  if (!Number.isFinite(value)) return 3;
  return Math.max(2, Math.min(6, Math.round(value)));
}

export function clampGroupTint(value: number) {
  if (!Number.isFinite(value)) return 0.22;
  return Math.max(0, Math.min(0.6, value));
}

/**
 * 把每一项解析成最终要画在框上的颜色。
 *
 * 返回的 map 只包含「该有彩色框」的 id；没有出现在 map 里的项就是跟随主题。
 * `independent` 模式下等价于「谁有颜色谁用谁的颜色」。
 */
export function resolveColorFrameColors(
  entries: ColorFrameEntry[],
  options: ColorFrameBlendOptions,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const entry of entries) {
    if (entry.color) result[entry.id] = entry.color;
  }
  if (options.blend !== 'adjacent') return result;

  const size = clampGroupSize(options.groupSize);
  const tint = clampGroupTint(options.groupTint);
  for (let start = 0; start < entries.length; start += size) {
    const group = entries.slice(start, start + size);
    // 组内第一个有色项提供基色；整组都没上色就跳过，绝不凭空造色。
    const base = group.find((entry) => entry.color)?.color;
    if (!base) continue;
    let step = 0;
    for (const entry of group) {
      if (!entry.color) continue;
      result[entry.id] = step === 0
        ? base
        : tintColor(base, Math.min(MAX_CUMULATIVE_TINT, tint * step));
      step += 1;
    }
  }
  return result;
}
