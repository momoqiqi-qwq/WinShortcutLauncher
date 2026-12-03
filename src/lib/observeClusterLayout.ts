/** 框层与卡片共用容器；只跟踪布局来源，避免框自己的样式更新触发测量循环。 */
export function observeClusterLayout(container: HTMLElement, itemSelector: string, measure: () => void): () => void {
  let frame = 0;
  let disposed = false;
  const items = new Set<Element>();
  const ancestors = new Set<Element>();
  const schedule = () => {
    if (disposed || frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  };
  const resize = new ResizeObserver(schedule);
  resize.observe(container);

  function syncItems() {
    const current = new Set(container.querySelectorAll(itemSelector));
    for (const item of items) {
      if (current.has(item)) continue;
      resize.unobserve(item);
      items.delete(item);
    }
    for (const item of current) {
      if (items.has(item)) continue;
      items.add(item);
      resize.observe(item);
    }
  }

  const mutation = new MutationObserver((records) => {
    const relevant = records.some((record) => {
      const target = record.target;
      return target === container || ancestors.has(target as Element)
        || (target instanceof Element && Boolean(target.closest(itemSelector)));
    });
    if (!relevant) return;
    syncItems();
    schedule();
  });
  mutation.observe(container, { childList: true, subtree: true, attributes: true });
  // 间距、列数等 CSS 变量写在外层；滚动容器的尺寸不变时不会触发 ResizeObserver。
  for (let parent = container.parentElement; parent; parent = parent.parentElement) {
    ancestors.add(parent);
    mutation.observe(parent, { attributes: true, attributeFilter: ['style', 'class'] });
  }
  syncItems();
  measure();
  schedule();
  window.addEventListener('resize', schedule);

  return () => {
    disposed = true;
    if (frame) window.cancelAnimationFrame(frame);
    resize.disconnect();
    mutation.disconnect();
    window.removeEventListener('resize', schedule);
  };
}
