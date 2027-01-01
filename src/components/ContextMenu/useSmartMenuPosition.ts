import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

interface Position {
  left: number;
  top: number;
  ready: boolean;
  submenuSide: 'left' | 'right';
}

function getUiScale() {
  const fromWindow = (window as unknown as { __launcherUiScale?: number; __launcherMainScale?: number }).__launcherMainScale ?? (window as unknown as { __launcherUiScale?: number }).__launcherUiScale;
  if (typeof fromWindow === 'number' && Number.isFinite(fromWindow) && fromWindow > 0) return fromWindow;
  const cssValue = getComputedStyle(document.documentElement).getPropertyValue('--main-ui-scale') || getComputedStyle(document.documentElement).getPropertyValue('--ui-scale');
  const parsed = Number(cssValue.trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function clamp(value: number, min: number, max: number) {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

function getRawViewportSize() {
  const rawWidth = Math.min(
    window.innerWidth || Number.POSITIVE_INFINITY,
    document.documentElement.clientWidth || Number.POSITIVE_INFINITY
  );
  const rawHeight = Math.min(
    window.innerHeight || Number.POSITIVE_INFINITY,
    document.documentElement.clientHeight || Number.POSITIVE_INFINITY
  );
  return {
    width: Number.isFinite(rawWidth) ? rawWidth : window.innerWidth,
    height: Number.isFinite(rawHeight) ? rawHeight : window.innerHeight,
  };
}

function getViewportSize(scale: number) {
  const raw = getRawViewportSize();
  return { width: raw.width / scale, height: raw.height / scale };
}

/**
 * Submenus normally stay aligned to the hovered row and therefore expand downward.
 * Only when their rendered bottom would leave the viewport do we translate the whole
 * submenu upward by the minimum required amount. This avoids clipping the last rows
 * while preserving the user's spatial relationship with the parent menu item.
 */
function fitVisibleSubmenus(menuElement: HTMLDivElement, margin: number) {
  const scale = getUiScale();
  const viewport = getRawViewportSize();
  const marginPx = margin * scale;
  const submenus = menuElement.querySelectorAll<HTMLElement>('.text-submenu, .directory-submenu');
  const maxSubmenuHeight = Math.max(80, (viewport.height - marginPx * 2) / scale);

  submenus.forEach((submenu) => {
    const row = submenu.parentElement;
    if (row?.parentElement?.classList.contains('item-menu-scroll')) {
      const menu = menuElement.getBoundingClientRect();
      const anchor = (row.getBoundingClientRect().top - menu.top) / scale - menuElement.clientTop;
      submenu.style.setProperty('--submenu-anchor', `${anchor - 6}px`);
      const left = menu.left - marginPx;
      const right = viewport.width - menu.right - marginPx;
      const useLeft = menuElement.classList.contains('submenu-open-left');
      // 窗口过窄时让子菜单覆盖一部分主菜单，避免文字被挤成几像素宽。
      const available = Math.max(0, (useLeft ? left : right) / scale);
      const minimum = submenu.classList.contains('color-preset-submenu') ? 248 : 190;
      const room = Math.min(Math.max(available, minimum), (viewport.width - 2 * marginPx) / scale);
      const edge = `calc(100% - ${Math.max(0, room - available)}px)`;
      submenu.style.left = useLeft ? 'auto' : edge;
      submenu.style.right = useLeft ? edge : 'auto';
      submenu.style.maxWidth = `${room}px`;
      submenu.style.setProperty('--submenu-room', `${room}px`);
    }
    submenu.style.maxHeight = `${maxSubmenuHeight}px`;
    submenu.style.overflowY = 'auto';
    submenu.style.setProperty('--submenu-shift-y', '0px');
    const rect = submenu.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const shift = clamp(0, (marginPx - rect.top) / scale, (viewport.height - marginPx - rect.bottom) / scale);
    submenu.style.setProperty('--submenu-shift-y', `${shift}px`);
  });
}

export function useSmartMenuPosition(x: number, y: number, margin = 8, estimatedSubmenuWidth = 280) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<Position>({ left: x, top: y, ready: false, submenuSide: 'right' });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const menuElement = element;

    function updatePosition() {
      const scale = getUiScale();
      const viewport = getViewportSize(scale);
      menuElement.style.setProperty('--menu-available-width', `${Math.max(1, viewport.width - margin * 2)}px`);
      const rect = menuElement.getBoundingClientRect();
      const measuredWidth = rect.width > 0 ? rect.width : menuElement.offsetWidth;
      const measuredHeight = rect.height > 0 ? rect.height : menuElement.offsetHeight;
      const menuWidth = Math.max(1, measuredWidth / scale);
      const menuHeight = Math.max(1, measuredHeight / scale);
      const sx = x / scale;
      const sy = y / scale;
      const pointerGap = 2;

      const canOpenRight = sx + pointerGap + menuWidth + margin <= viewport.width;
      const canOpenLeft = sx - pointerGap - menuWidth >= margin;

      let left = canOpenRight || !canOpenLeft ? sx + pointerGap : sx - pointerGap - menuWidth;
      // Always prefer opening downward. If it would cross the bottom edge, shift the
      // entire menu upward just enough to fit instead of flipping it above the pointer.
      let top = sy + pointerGap;

      left = clamp(left, margin, viewport.width - menuWidth - margin);
      top = clamp(top, margin, viewport.height - menuHeight - margin);

      const hasSpaceRight = left + menuWidth + estimatedSubmenuWidth + margin <= viewport.width;
      const hasSpaceLeft = left - estimatedSubmenuWidth - margin >= margin;
      let submenuSide: Position['submenuSide'] = !hasSpaceRight && hasSpaceLeft ? 'left' : 'right';
      if (!hasSpaceRight && !hasSpaceLeft && menuElement.querySelector('.item-menu-scroll')) {
        // 主菜单如果停在窗口中间，左右可能都装不下二级菜单。打开时一次让出空间，
        // 不等悬停后再移动主菜单，否则鼠标会从操作行滑出。
        const freeWidth = Math.max(0, viewport.width - menuWidth - 2 * margin);
        const reserve = Math.min(freeWidth, Math.max(248, menuWidth));
        const moreOnLeft = left - margin > freeWidth / 2;
        submenuSide = moreOnLeft ? 'left' : 'right';
        left = moreOnLeft ? Math.max(left, margin + reserve)
          : Math.min(left, viewport.width - margin - menuWidth - reserve);
        left = Math.max(margin, left);
      }

      setPosition({ left, top, ready: true, submenuSide });
      window.requestAnimationFrame(() => fitVisibleSubmenus(menuElement, margin));
    }

    updatePosition();
    const observer = new MutationObserver(() => {
      window.requestAnimationFrame(() => fitVisibleSubmenus(menuElement, margin));
    });
    observer.observe(menuElement, { childList: true, subtree: true });
    window.addEventListener('resize', updatePosition);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updatePosition);
    };
  }, [x, y, margin, estimatedSubmenuWidth]);

  // Runs after React inserts/removes a conditional submenu, before paint.
  function fitSubmenus() {
    if (ref.current) fitVisibleSubmenus(ref.current, margin);
  }
  useLayoutEffect(fitSubmenus);

  const style: CSSProperties = {
    left: position.left,
    top: position.top,
    opacity: position.ready ? 1 : 0
  };

  const submenuClassName = position.submenuSide === 'left' ? 'submenu-open-left' : 'submenu-open-right';

  return { ref, style, submenuClassName, submenuSide: position.submenuSide, fitSubmenus };
}
