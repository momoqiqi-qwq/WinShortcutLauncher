import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

/**
 * v179: 设置侧栏宽度可左右自由拖动。
 *
 * 宽度存在 localStorage 里（`yue-launcher-settings-nav-width`），
 * 没存过就不写变量，让 CSS 的默认值（150px）生效，这样以后改默认值不会被旧存档钉死。
 *
 * 两个坑：
 * 1. 设置面板整体有 `zoom: var(--settings-ui-scale)`，`clientX` 是屏幕像素，
 *    而 grid 列宽是未缩放像素，所以要除以 zoom 因子（用 nav 的视觉宽 / 布局宽算）。
 * 2. 面板宽度有限，拖到特别宽会把内容挤没，所以上限再压一层「可用宽 − 260px」。
 */

const STORAGE_KEY = 'yue-launcher-settings-nav-width';
const DEFAULT_NAV_WIDTH = 150;
const MIN_NAV_WIDTH = 110;
const MAX_NAV_WIDTH = 360;
const CONTENT_MIN_WIDTH = 260;

function clampNavWidth(value: number, max = MAX_NAV_WIDTH) {
  return Math.round(Math.max(MIN_NAV_WIDTH, Math.min(max, value)));
}

function readStoredWidth(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return null;
    return clampNavWidth(parsed);
  } catch {
    return null;
  }
}

function writeStoredWidth(width: number | null) {
  try {
    if (width === null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, String(width));
  } catch {}
}

interface UseSettingsNavResizeOptions {
  navRef: RefObject<HTMLElement | null>;
  /** 面板没打开时不要接管拖拽（nav 可能还没挂载）。 */
  enabled?: boolean;
}

export function useSettingsNavResize({ navRef, enabled = true }: UseSettingsNavResizeOptions) {
  const [navWidth, setNavWidth] = useState<number | null>(() => readStoredWidth());
  const [dragging, setDragging] = useState(false);
  const widthRef = useRef<number | null>(navWidth);
  const cleanupRef = useRef<(() => void) | null>(null);

  widthRef.current = navWidth;

  useEffect(() => () => cleanupRef.current?.(), []);

  const startNavResize = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (!enabled || event.button !== 0) return;
    const nav = navRef.current;
    if (!nav) return;
    // 双击复位必须在这里处理：pointerdown 里 preventDefault 之后浏览器不会再派发 dblclick。
    if (event.detail >= 2) {
      setNavWidth(null);
      writeStoredWidth(null);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}

    // zoom 因子：视觉宽 / 布局宽。取不到就按 1 处理。
    const zoom = nav.offsetWidth > 0 ? nav.getBoundingClientRect().width / nav.offsetWidth : 1;
    const scale = zoom > 0.2 && Number.isFinite(zoom) ? zoom : 1;
    const layoutWidth = nav.parentElement?.clientWidth ?? MAX_NAV_WIDTH;
    const maxWidth = Math.max(MIN_NAV_WIDTH, Math.min(MAX_NAV_WIDTH, layoutWidth / scale - CONTENT_MIN_WIDTH));

    const startX = event.clientX;
    const startWidth = widthRef.current ?? Math.round(nav.offsetWidth / scale);
    let liveWidth = startWidth;

    setDragging(true);
    document.body.classList.add('settings-nav-resizing');

    const handleMove = (moveEvent: PointerEvent) => {
      liveWidth = clampNavWidth(startWidth + (moveEvent.clientX - startX) / scale, maxWidth);
      setNavWidth(liveWidth);
    };
    const handleUp = () => {
      cleanupRef.current?.();
      setDragging(false);
      document.body.classList.remove('settings-nav-resizing');
      writeStoredWidth(liveWidth);
    };

    cleanupRef.current = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      cleanupRef.current = null;
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  }, [enabled, navRef]);

  const resetNavWidth = useCallback(() => {
    setNavWidth(null);
    writeStoredWidth(null);
  }, []);

  const layoutStyle: CSSProperties = navWidth === null
    ? {}
    : ({ '--settings-nav-width': `${navWidth}px` } as CSSProperties);

  return { navWidth, dragging, layoutStyle, startNavResize, resetNavWidth };
}
