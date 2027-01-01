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

/**
 * 在 `containerWidth` 宽的区域里按顺序摆放卡片。
 *
 * 规则（按优先级）：
 * 1. y 从小到大试（0 和每张已放卡片的底边），先保证整体往上挤；
 * 2. 同一个 y 上从左往右找第一段放得下的空隙；
 * 3. 只在卡片之间留 `gap`，外边缘不额外留白。
 */
export function packCardRects(
  cards: PackCardSize[],
  containerWidth: number,
  gap: number,
): PackLayout {
  const safeWidth = Number.isFinite(containerWidth) ? Math.max(0, Math.floor(containerWidth)) : 0;
  const safeGap = Number.isFinite(gap) ? Math.max(0, Math.round(gap)) : 0;
  const positions: Record<string, PackCardPosition> = Object.create(null);
  let maxBottom = 0;
  let maxRight = 0;

  // The usual shortcut grid is entirely equal-sized. The original first-fit
  // algorithm places identical rectangles in rows, so derive that layout in O(n)
  // instead of repeatedly scanning every preceding rectangle and bottom edge.
  const normalized = cards.map((card) => ({
    id: card.id,
    width: Math.max(1, Math.min(Number.isFinite(card.width) ? Math.round(card.width) : 1, safeWidth || Infinity)),
    height: Number.isFinite(card.height) ? Math.max(1, Math.round(card.height)) : 1,
  }));
  const first = normalized[0];
  if (first && normalized.every(card => card.width === first.width && card.height === first.height)) {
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

  // 最窄的两张也无法并排时，无须逐个寻找空位。
  const minWidth = normalized.reduce((min, card) => Math.min(min, card.width + safeGap), Infinity);
  if (!safeWidth || minWidth * 2 > safeWidth + safeGap) {
    for (const card of normalized) {
      const y = maxBottom === 0 ? 0 : maxBottom + safeGap;
      positions[card.id] = { x: 0, y };
      maxBottom = y + card.height;
      maxRight = Math.max(maxRight, card.width);
    }
    return { positions, height: maxBottom, overflowWidth: safeWidth - maxRight };
  }

  // 把间距计入矩形的右边和下边，容器也多留一个 gap，允许卡片贴右边缘。
  const right = safeWidth + safeGap;
  const bands: FreeBand[] = [{ y: 0, free: [{ start: 0, end: right }] }];
  // 旧空位只会缩小，不可能突然装下同尺寸的下一张卡；横带只增不删，
  // 所以即使前面插入了新横带，旧索引仍是安全的搜索下界。
  const starts = new Map<string, number>();
  let firstBand = 0;

  for (const card of normalized) {
    const width = card.width + safeGap;
    const height = card.height + safeGap;
    // 每条横带都从某张已放卡片的底边开始，最后一条向下无限延伸。
    const size = `${width}x${height}`;
    let index = Math.max(firstBand, starts.get(size) ?? 0);
    let x: number | null = null;
    while (x === null) {
      x = firstFreeX(bands, index, width, height, right);
      if (x === null) index++;
    }
    starts.set(size, index);
    const y = bands[index].y;
    positions[card.id] = { x, y };
    maxBottom = Math.max(maxBottom, y + card.height);
    maxRight = Math.max(maxRight, x + card.width);

    // 只更新新卡片覆盖的横带。如果底边落在带内，保留下半段原来的空位。
    const bottom = y + height;
    for (let i = index; i < bands.length && bands[i].y < bottom; i++) {
      const { free } = bands[i];
      if (!bands[i + 1] || bands[i + 1].y > bottom) {
        bands.splice(i + 1, 0, { y: bottom, free: free.slice() });
      }
      const slot = free.findIndex(span => span.start <= x && span.end >= x + width);
      const { start, end } = free[slot];
      free.splice(slot, 1);
      if (x + width < end) free.splice(slot, 0, { start: x + width, end });
      if (start < x) free.splice(slot, 0, { start, end: x });
    }
    // 最窄卡片也放不下的前缀不会再被使用。
    while (!bands[firstBand].free.some(span => span.end - span.start >= minWidth)) firstBand++;
  }
  return { positions, height: maxBottom, overflowWidth: safeWidth - maxRight };
}

interface FreeBand {
  y: number;
  free: { start: number; end: number }[];
}

/** 从左到右找一个在卡片整个高度上都空着的位置。 */
function firstFreeX(bands: FreeBand[], index: number, width: number, height: number, right: number) {
  const bottom = bands[index].y + height;
  let x = 0;
  retry: while (x + width <= right) {
    for (let i = index; i < bands.length && bands[i].y < bottom; i++) {
      const slot = bands[i].free.find(span => span.end - Math.max(span.start, x) >= width);
      if (!slot) return null;
      if (slot.start > x) {
        // 被下方卡片挡住，向右跳到下一个能放下的区间，重新核对上方各带。
        x = slot.start;
        continue retry;
      }
    }
    return x;
  }
  return null;
}
