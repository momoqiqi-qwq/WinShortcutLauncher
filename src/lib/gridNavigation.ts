import type { PackCardPosition, PackCardSize } from './gridPacking';

export type GridCard = PackCardSize & PackCardPosition;

/** 只改变连选的阅读顺序，排序和拖动依然使用原始 id 数组。 */
export function gridReadingOrder(ids: string[], positions: Record<string, PackCardPosition>) {
  if (!ids.every(id => positions[id])) return ids;
  return ids.slice().sort((a, b) => positions[a].y - positions[b].y || positions[a].x - positions[b].x);
}

/** 优先走到同一行或列的相邻卡片。用边缘判断方向，避免误跳到旁边的高图上。 */
export function gridNeighbor(cards: GridCard[], currentId: string, key: string) {
  const current = cards.find(card => card.id === currentId);
  if (!current) return undefined;
  const horizontal = key === 'ArrowRight' || key === 'ArrowLeft';
  const forward = key === 'ArrowRight' || key === 'ArrowDown';
  const axis = horizontal ? 'x' : 'y';
  const cross = horizontal ? 'y' : 'x';
  const size = horizontal ? 'width' : 'height';
  const span = horizontal ? 'height' : 'width';
  let best = current;
  let bestScore = Infinity;
  for (const card of cards) {
    if (card === current) continue;
    const distance = forward
      ? card[axis] - current[axis] - current[size]
      : current[axis] - card[axis] - card[size];
    if (distance < 0) continue;
    const offset = Math.abs(card[cross] + card[span] / 2 - current[cross] - current[span] / 2);
    const separation = Math.max(0, offset - (card[span] + current[span]) / 2);
    const score = distance + separation * 2 + offset * 0.25;
    if (score < bestScore) {
      bestScore = score;
      best = card;
    }
  }
  return best.id;
}
