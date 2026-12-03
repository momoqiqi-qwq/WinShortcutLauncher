import { useEffect, useRef, type RefObject } from 'react';

/**
 * v179: 设置侧栏的「光标」动画。
 *
 * 参考 `E:\E-Develop-Project\时间管理软件` 里的 `src/selectionGlow.js`：
 * 选中态不再画在按钮自己身上，而是由一个绝对定位的高亮块滑过去，
 * 位置变化用 transform 做弹簧位移（cubic-bezier(.34,1.56,.64,1)），
 * 尺寸变化单独做一条更平滑的曲线，读起来像一根光标在列表里滑动。
 *
 * 与参考实现的两点差异：
 * 1. 这里只认 React 的激活项，不做 DOM 轮询 —— activeTab 变了才重算；
 * 2. 面板关闭时把最后的位置记到模块级 Map 里，下次打开沿用（3 秒内），
 *    所以重新打开设置时高亮块是从上次那一格滑回来的，而不是直接闪现。
 */

const SLIDE_MS = 460;
const SIZE_MS = 340;
const SLIDE_EASING = 'cubic-bezier(.34, 1.56, .64, 1)';
const SIZE_EASING = 'cubic-bezier(.22, .8, .22, 1)';
const REMEMBER_MS = 3000;

interface CursorBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

const remembered = new Map<string, { box: CursorBox; at: number }>();

interface UseSettingsNavCursorOptions {
  navRef: RefObject<HTMLElement | null>;
  cursorRef: RefObject<HTMLElement | null>;
  /** 用来找当前激活项的选择器，例如 'button.active'。 */
  selector: string;
  /** 激活项变化时传一个新值即可触发重算（一般是 activeTab）。 */
  activeKey: string;
  /** 面板是否打开；关闭时记住位置，打开时滑回来。 */
  active: boolean;
  /** 减少动画时直接落位，不做位移。 */
  reduceMotion?: boolean;
  /** 记住位置用的 key，空字符串表示不记忆。 */
  persistKey?: string;
}

export function useSettingsNavCursor({
  navRef,
  cursorRef,
  selector,
  activeKey,
  active,
  reduceMotion = false,
  persistKey = '',
}: UseSettingsNavCursorOptions) {
  const boxRef = useRef<CursorBox | null>(null);
  const animationsRef = useRef<Animation[]>([]);

  useEffect(() => {
    const nav = navRef.current;
    const cursor = cursorRef.current;
    if (!nav || !cursor) return;
    let disposed = false;

    const stop = () => {
      for (const animation of animationsRef.current) animation.cancel();
      animationsRef.current = [];
    };

    const remember = () => {
      if (!persistKey || !boxRef.current) return;
      remembered.set(persistKey, { box: { ...boxRef.current }, at: performance.now() });
    };

    function sync(animate: boolean) {
      if (disposed || !nav || !cursor) return;
      const target = nav.querySelector<HTMLElement>(selector);
      if (!target || target.offsetParent === null) {
        stop();
        cursor.classList.remove('on');
        boxRef.current = null;
        return;
      }
      const next: CursorBox = {
        left: target.offsetLeft,
        top: target.offsetTop,
        width: target.offsetWidth,
        height: target.offsetHeight,
      };
      const previous = boxRef.current;
      if (previous
        && cursor.classList.contains('on')
        && Math.abs(previous.left - next.left) < 0.5
        && Math.abs(previous.top - next.top) < 0.5
        && Math.abs(previous.width - next.width) < 0.5
        && Math.abs(previous.height - next.height) < 0.5) {
        return;
      }

      let from: CursorBox | null = previous && cursor.classList.contains('on') ? previous : null;
      if (!from && persistKey) {
        const saved = remembered.get(persistKey);
        remembered.delete(persistKey);
        if (saved && performance.now() - saved.at < REMEMBER_MS) from = saved.box;
      }

      stop();
      cursor.style.left = `${next.left}px`;
      cursor.style.top = `${next.top}px`;
      cursor.style.width = `${next.width}px`;
      cursor.style.height = `${next.height}px`;
      cursor.classList.add('on');
      nav.classList.add('has-nav-cursor');
      boxRef.current = next;

      if (!animate || !from || reduceMotion || typeof cursor.animate !== 'function') return;

      const dx = from.left - next.left;
      const dy = from.top - next.top;
      if (Math.abs(dx) + Math.abs(dy) > 0.5) {
        animationsRef.current.push(cursor.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
          { duration: SLIDE_MS, easing: SLIDE_EASING },
        ));
      }
      if (Math.abs(from.width - next.width) + Math.abs(from.height - next.height) > 0.5) {
        animationsRef.current.push(cursor.animate(
          [{ width: `${from.width}px`, height: `${from.height}px` }, { width: `${next.width}px`, height: `${next.height}px` }],
          { duration: SIZE_MS, easing: SIZE_EASING },
        ));
      }
    }

    // 首帧先落位（不带动画），避免打开面板时先画在 0,0 再滑过来。
    sync(false);
    const frame = window.requestAnimationFrame(() => sync(true));

    const observer = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => sync(false))
      : null;
    observer?.observe(nav);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      remember();
      stop();
    };
    // activeKey 变化 = 切分类；active 变化 = 面板开关。
  }, [active, activeKey, cursorRef, navRef, persistKey, reduceMotion, selector]);

  // 面板真正卸载时也留一次位置，供下次打开滑回来。
  useEffect(() => {
    if (!persistKey) return;
    return () => {
      const box = boxRef.current;
      if (box) remembered.set(persistKey, { box: { ...box }, at: performance.now() });
    };
  }, [persistKey]);

  // 减少动画 / 关闭动画时把残留的动画清掉，避免高亮块停在半路。
  useEffect(() => {
    if (!reduceMotion) return;
    for (const animation of animationsRef.current) animation.cancel();
    animationsRef.current = [];
  }, [reduceMotion]);
}
