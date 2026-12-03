import { afterEach, describe, expect, it, vi } from 'vitest';
import { observeClusterLayout } from '../observeClusterLayout';

afterEach(() => vi.unstubAllGlobals());

function harness() {
  class Node {
    parentElement: Node | null = null;
    constructor(public card = false) {}
    closest() { return this.card ? this : null; }
  }
  let children = [new Node(true), new Node(true)];
  const ancestor = new Node();
  const container = Object.assign(new Node(), { querySelectorAll: () => children, parentElement: ancestor });
  let onResize: () => void;
  let onMutation: (records: { target: Node }[]) => void;
  const observe = vi.fn();
  const unobserve = vi.fn();
  const disconnectResize = vi.fn();
  const disconnectMutation = vi.fn();
  const callbacks = new Map<number, FrameRequestCallback>();
  let id = 0;
  const addEventListener = vi.fn();
  const removeEventListener = vi.fn();
  vi.stubGlobal('Element', Node);
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { onResize = callback; }
    observe = observe;
    unobserve = unobserve;
    disconnect = disconnectResize;
  });
  vi.stubGlobal('MutationObserver', class {
    constructor(callback: typeof onMutation) { onMutation = callback; }
    observe() {}
    disconnect = disconnectMutation;
  });
  vi.stubGlobal('window', {
    requestAnimationFrame: (callback: FrameRequestCallback) => { callbacks.set(++id, callback); return id; },
    cancelAnimationFrame: (frame: number) => callbacks.delete(frame),
    addEventListener, removeEventListener,
  });
  const flush = () => {
    const pending = [...callbacks.values()];
    callbacks.clear();
    pending.forEach((callback) => callback(0));
  };
  return {
    container: container as unknown as HTMLElement, ancestor, children, Node, observe, unobserve,
    disconnectResize, disconnectMutation, callbacks, flush, removeEventListener,
    resize: () => onResize(),
    mutate: (target: Node) => onMutation([{ target }]),
    replace: (next: Node[]) => { children = next; },
  };
}

describe('发光框布局监听', () => {
  it('立即测量并监听容器与卡片，连续变化合并到一帧', () => {
    const h = harness();
    const measure = vi.fn();
    const stop = observeClusterLayout(h.container, '.card', measure);
    expect(measure).toHaveBeenCalledTimes(1);
    expect(h.observe).toHaveBeenCalledTimes(3);
    h.resize(); h.mutate(h.children[0]); h.resize();
    expect(h.callbacks.size).toBe(1);
    h.flush();
    expect(measure).toHaveBeenCalledTimes(2);
    stop();
  });

  it('跟踪卡片替换与容器拖动状态，忽略覆盖层自己的渲染', () => {
    const h = harness();
    const measure = vi.fn();
    const stop = observeClusterLayout(h.container, '.card', measure);
    h.flush(); measure.mockClear();
    h.mutate(new h.Node()); h.flush();
    expect(measure).not.toHaveBeenCalled();
    const replacement = new h.Node(true);
    h.replace([replacement]); h.mutate(h.container as never); h.flush();
    expect(h.unobserve).toHaveBeenCalledTimes(2);
    expect(h.observe).toHaveBeenCalledWith(replacement);
    expect(measure).toHaveBeenCalledTimes(1);
    stop();
  });

  it('卸载清理观察器、事件和排队测量', () => {
    const h = harness();
    const measure = vi.fn();
    const stop = observeClusterLayout(h.container, '.card', measure);
    stop(); h.flush(); h.resize(); h.flush();
    expect(measure).toHaveBeenCalledTimes(1);
    expect(h.disconnectResize).toHaveBeenCalledOnce();
    expect(h.disconnectMutation).toHaveBeenCalledOnce();
    expect(h.removeEventListener).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(h.callbacks.size).toBe(0);
  });

  it('祖先 CSS 变量改变间距时重新测量，不依赖容器或卡片变大', () => {
    const h = harness();
    const measure = vi.fn();
    const stop = observeClusterLayout(h.container, '.card', measure);
    h.flush(); measure.mockClear();
    h.mutate(h.ancestor); h.flush();
    expect(measure).toHaveBeenCalledOnce();
    stop();
  });
});
