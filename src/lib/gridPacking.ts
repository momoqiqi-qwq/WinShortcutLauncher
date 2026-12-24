/**
 * v286: 内容区「自动填充空位」的摆位算法。
 *
 * 背景：`.items-grid` 是 `flex-wrap`，一行的高度由最高的那张卡片决定。图片卡片、文字框、
 * 文件夹框的宽高各不相同，于是行尾、高卡片下方会留下整块放不进任何项目的空白
 * （用户原话：「很多空位置根本放不了项目」）。
 *
 * 做法：把每张卡片当成矩形，按「显示顺序」逐个找最靠上、再最靠左的空位塞进去 ——
 * 后面的小卡片会回头填上前面留下的洞。数据顺序（`order`）一个字节都不动，
 * 改变的只有视觉坐标。
 *
 * 这里只做纯计算，不碰 DOM：调用方量出每张卡片的 `offsetWidth/offsetHeight` 传进来。
 */

export interface PackCardSize {
  id: string;
  width: number;
  height: number;
}

export interface PackCardPosition {
  x: number;
  y: number;
}

export interface PackLayout {
  /** 每张卡片的左上角坐标（相对网格）。 */
  positions: Record<string, PackCardPosition>;
  /** 所有卡片占用的总高度，调用方拿去撑开网格容器。 */
  height: number;
  /** 摆完之后右侧还能塞进去的宽度（<0 表示溢出），方便排查。 */
  overflowWidth: number;
}

interface PackedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 在 `containerWidth` 宽的区域里按顺序摆放卡片。
 *
 * 规则（按优先级）：
 * 1. y 从小到大试（0 和每张已放卡片的底边），先保证整体往上挤；
 * 2. 同一个 y 上从左往右找第一段放得下的空隙；
 * 3. 卡片之间、卡片与容器边缘之间都留 `gap`（右边缘不留，和 flex 的行为一致）。
 */
export function packCardRects(
  cards: PackCardSize[],
  containerWidth: number,
  gap: number,
): PackLayout {
  const safeWidth = Math.max(0, Math.floor(containerWidth));
  const safeGap = Math.max(0, Math.round(gap));
  const placed: PackedRect[] = [];
  const positions: Record<string, PackCardPosition> = {};
  let maxBottom = 0;
  let maxRight = 0;

  // The usual shortcut grid is entirely equal-sized. The original first-fit
  // algorithm places identical rectangles in rows, so derive that layout in O(n)
  // instead of repeatedly scanning every preceding rectangle and bottom edge.
  const normalized = cards.map((card) => ({
    id: card.id,
    width: Math.max(1, Math.min(Math.round(card.width), safeWidth || Math.round(card.width))),
    height: Math.max(1, Math.round(card.height)),
  }));
  const first = normalized[0];
  if (first && Number.isFinite(safeWidth) && Number.isFinite(safeGap)
    && normalized.every((card) => card.width === first.width && card.height === first.height)
    && Number.isFinite(first.width) && Number.isFinite(first.height)) {
    const columns = Math.max(1, Math.floor((safeWidth + safeGap) / (first.width + safeGap)));
    normalized.forEach((card, index) => {
      const x = (index % columns) * (first.width + safeGap);
      const y = Math.floor(index / columns) * (first.height + safeGap);
      positions[card.id] = { x, y };
      maxBottom = Math.max(maxBottom, y + first.height);
      maxRight = Math.max(maxRight, x + first.width);
    });
    return { positions, height: maxBottom, overflowWidth: safeWidth - maxRight };
  }

  // In a narrow one-column grid, a full-width card cannot share a row with
  // another full-width card, regardless of its height.
  if (safeWidth > 0 && Number.isFinite(safeGap) && normalized.length && normalized.every(
    (card) => card.width === safeWidth && Number.isFinite(card.height),
  )) {
    for (const card of normalized) {
      const y = maxBottom === 0 ? 0 : maxBottom + safeGap;
      positions[card.id] = { x: 0, y };
      maxBottom = y + card.height;
    }
    return { positions, height: maxBottom, overflowWidth: 0 };
  }

  for (const card of cards) {
    // 卡片比容器还宽时按容器宽摆，宁可挤一点也不能整块跑到右边看不见的地方。
    const width = Math.max(1, Math.min(Math.round(card.width), safeWidth || Math.round(card.width)));
    const height = Math.max(1, Math.round(card.height));

    let spot = findFirstFitPosition(placed, height, width, safeWidth, safeGap);
    // 所有候选 y 都放不下（容器太窄 / 全部被占），退到最底下一行的最左边。
    if (!spot) {
      const y = placed.reduce((bottom, rect) => Math.max(bottom, rect.y + rect.height + safeGap), 0);
      spot = { x: 0, y };
    }

    positions[card.id] = spot;
    placed.push({ x: spot.x, y: spot.y, width, height });
    maxBottom = Math.max(maxBottom, spot.y + height);
    maxRight = Math.max(maxRight, spot.x + width);
  }

  return {
    positions,
    height: placed.length ? maxBottom : 0,
    overflowWidth: safeWidth - maxRight,
  };
}

/** Scan candidate bottom edges while keeping only rectangles covering the current band.
 * Each rectangle enters/leaves the active set at most once for a candidate card.
 * Active rectangles stay sorted by x, eliminating a full placed-list filter/sort at
 * each candidate y. The same y candidates and strict overlap/gap rules are retained.
 */
function findFirstFitPosition(
  placed: PackedRect[],
  height: number,
  width: number,
  containerWidth: number,
  gap: number,
): PackCardPosition | null {
  const candidates = Array.from(new Set([0, ...placed.map(rect => rect.y + rect.height + gap)]))
    .filter(value => value >= 0)
    .sort((a, b) => a - b);

  // Preserve legacy behavior for invalid/non-finite sizes. DOM measurements in
  // normal use are finite; don't rely on the monotone sweep for malformed values.
  if (![height, width, containerWidth, gap].every(Number.isFinite)
    || placed.some(r => ![r.x, r.y, r.width, r.height].every(Number.isFinite))) {
    for (const y of candidates) {
      const x = findFirstFitX(placed, y, height, width, containerWidth, gap);
      if (x !== null) return { x, y };
    }
    return null;
  }

  const byTop = [...placed].sort((a, b) => a.y - b.y);
  const byBottom = [...placed].sort((a, b) => (a.y + a.height) - (b.y + b.height));
  const active: PackedRect[] = [];
  let nextTop = 0;
  let nextBottom = 0;
  for (const y of candidates) {
    // Remove expired intervals first. A newly eligible rectangle whose bottom
    // is already behind this band is never inserted.
    while (nextBottom < byBottom.length && byBottom[nextBottom].y + byBottom[nextBottom].height + gap <= y) {
      const rect = byBottom[nextBottom++];
      const index = active.indexOf(rect);
      if (index >= 0) active.splice(index, 1);
    }
    while (nextTop < byTop.length && byTop[nextTop].y < y + height + gap) {
      const rect = byTop[nextTop++];
      if (rect.y + rect.height + gap <= y) continue;
      // Insertion by horizontal leading edge; ties share the same start and
      // are equivalent for interval union irrespective of their order.
      let low = 0;
      let high = active.length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (active[mid].x <= rect.x) low = mid + 1;
        else high = mid;
      }
      active.splice(low, 0, rect);
    }
    let cursor = 0;
    let x: number | null = null;
    for (const rect of active) {
      if (rect.x - gap - cursor >= width) {
        x = cursor;
        break;
      }
      cursor = Math.max(cursor, rect.x + rect.width + gap);
    }
    if (x === null && containerWidth - cursor >= width) x = cursor;
    if (x !== null) return { x, y };
  }
  return null;
}

/** 在 y 这一带（高 height）里找第一段宽度 ≥ width 的横向空隙。 */
function findFirstFitX(
  placed: PackedRect[],
  y: number,
  height: number,
  width: number,
  containerWidth: number,
  gap: number,
): number | null {
  // 只关心与这一带在竖直方向上「挨得上」的卡片；上下各留 gap，避免贴太紧。
  const spans = placed
    .filter((rect) => rect.y < y + height + gap && rect.y + rect.height + gap > y)
    .map((rect) => ({ start: rect.x - gap, end: rect.x + rect.width + gap }))
    .sort((a, b) => a.start - b.start);

  let cursor = 0;
  for (const span of spans) {
    if (span.start - cursor >= width) return cursor;
    if (span.end > cursor) cursor = span.end;
  }
  return containerWidth - cursor >= width ? cursor : null;
}
