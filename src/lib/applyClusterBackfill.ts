import type { ColorFrameCluster } from './colorFrames';
import { findClusterBackfills } from './clusterBackfill';

export function applyClusterBackfill(container: HTMLElement, elements: Map<string, HTMLElement>, clusters: ColorFrameCluster[]) {
  const memberships = new Map<string, string>();
  for (const cluster of clusters) {
    for (const id of cluster.itemIds) memberships.set(id, cluster.id);
  }
  const grid = getComputedStyle(container);
  const cards = Array.from(elements, ([id, element]) => {
    const style = getComputedStyle(element);
    return { id, cluster: memberships.get(id), width: parseFloat(style.width), height: parseFloat(style.height) };
  });
  const spots = findClusterBackfills(cards, parseFloat(grid.width), parseFloat(grid.columnGap));
  for (const [id, element] of elements) {
    const spot = spots.get(id);
    if (spot) {
      const left = `${spot.left}px`, top = `${spot.top}px`;
      if (element.style.left !== left) element.style.left = left;
      if (element.style.top !== top) element.style.top = top;
      if (!element.hasAttribute('data-backfilled')) element.setAttribute('data-backfilled', '');
    } else {
      clearClusterBackfill(element);
    }
  }
}

export function clearClusterBackfill(element: HTMLElement) {
  if (!element.hasAttribute('data-backfilled')) return;
  element.removeAttribute('data-backfilled');
  element.style.removeProperty('left');
  element.style.removeProperty('top');
}
