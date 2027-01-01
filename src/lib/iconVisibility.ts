// 每个滚动容器和预加载距离共用一个观察器。元素一旦进入预加载区就停止观察。
type WatchGroup = {
  observer: IntersectionObserver;
  callbacks: Map<Element, () => void>;
};

const groups = new WeakMap<Node, Map<number, WatchGroup>>();

export function whenIconVisible(element: Element | null, rootSelector: string, margin: number, ready: () => void) {
  if (!element || typeof IntersectionObserver === 'undefined') {
    ready();
    return;
  }
  const root = element.closest(rootSelector);
  const key = root ?? element.ownerDocument;
  const byMargin = groups.get(key) ?? new Map<number, WatchGroup>();
  groups.set(key, byMargin);
  try {
    let group = byMargin.get(margin);
    if (!group) {
      const callbacks = new Map<Element, () => void>();
      const observer = new IntersectionObserver((records) => {
        for (const record of records) {
          if (record.isIntersecting) callbacks.get(record.target)?.();
        }
      }, { root, rootMargin: `${margin}px 0px` });
      group = { observer, callbacks };
      byMargin.set(margin, group);
    }
    const { observer, callbacks } = group;
    const stop = () => {
      if (callbacks.get(element) !== show) return;
      callbacks.delete(element);
      observer.unobserve(element);
      if (!callbacks.size) {
        observer.disconnect();
        byMargin.delete(margin);
      }
    };
    const show = () => { stop(); ready(); };
    observer.observe(element);
    callbacks.set(element, show);
    return stop;
  } catch {
    ready();
  }
}
