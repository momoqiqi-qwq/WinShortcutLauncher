import { useLayoutEffect, useState, type RefObject } from 'react';
import { packCardRects, type PackLayout } from '../../lib/gridPacking';

/** 普通项目和 HTML 预览共用。首次同步定位，以后只读取发生变化的卡片。 */
export function usePackedGrid(
  gridRef: RefObject<HTMLDivElement | null>,
  ids: string[],
  enabled: boolean,
  gap: number,
  suspended: boolean,
  selector: string,
) {
  const [layout, setLayout] = useState<PackLayout | null>(null);
  useLayoutEffect(() => {
    if (suspended) return;
    const grid = gridRef.current;
    if (!enabled || !grid || !ids.length) {
      setLayout(null);
      return;
    }
    const elements = Array.from(grid.querySelectorAll<HTMLElement>(selector));
    if (elements.length !== ids.length) {
      setLayout(null);
      return;
    }
    const sizes = elements.map((el, index) => ({
      id: ids[index], width: el.offsetWidth, height: el.offsetHeight,
    }));
    const byElement = new Map(elements.map((el, index) => [el, sizes[index]]));
    let width = grid.clientWidth;
    let timer = 0;
    const arrange = () => {
      // 手柄拖动期间保留原落点。即使取消拖动没有写配置，松手后也能恢复。
      window.clearTimeout(timer);
      if (grid.querySelector('.item-card.dragging, .image-card-resizing, .text-card-resizing, .folder-card-resizing')) {
        timer = window.setTimeout(arrange, 100);
        return;
      }
      setLayout(width > 0 ? packCardRects(sizes, width, gap) : null);
    };
    arrange();
    const observer = new ResizeObserver(entries => {
      let dirty = false;
      for (const { target } of entries) {
        if (target === grid) {
          // 给容器写回总高度也会触发回调，只有宽度变化才需要重排。
          const nextWidth = grid.clientWidth;
          if (nextWidth !== width) {
            width = nextWidth;
            dirty = true;
          }
          continue;
        }
        const el = target as HTMLElement;
        const size = byElement.get(el);
        if (!size) continue;
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        if (size.width === w && size.height === h) continue;
        size.width = w;
        size.height = h;
        dirty = true;
      }
      if (dirty) arrange();
    });
    observer.observe(grid);
    for (const el of elements) observer.observe(el, { box: 'border-box' });
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [gridRef, ids, enabled, gap, suspended, selector]);
  return enabled ? layout : null;
}
