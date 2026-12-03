import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { EyeOff, Layers, Settings2 } from 'lucide-react';
import type { WindowControlId } from '../../types';
import './WindowControlMenu.css';

/**
 * V267：右键顶栏功能按钮后弹出的小菜单。
 *
 * 只回答一件事：**这个按钮现在藏不藏、藏在哪几份配置里**。
 * 定位用「顶栏布局像素」—— .app-main-layer 带 zoom，clientX/Y 是视口 CSS 像素，
 * 换算在 TopBar 里做（与三个下拉面板的 place() 同一套换算），这里只管落在哪个点、别出界。
 */
export interface WindowControlMenuAnchor {
  id: WindowControlId;
  label: string;
  hint?: string;
  /** 已经换算成顶栏布局像素的落点。 */
  x: number;
  y: number;
  /** 可用空间（同样是布局像素），用来把菜单收进窗口内。 */
  viewportWidth: number;
  viewportHeight: number;
}

export interface WindowControlMenuProps {
  anchor: WindowControlMenuAnchor;
  /** 一共有几份配置（菜单里显示「N 个配置」）。 */
  profileCount: number;
  onHideCurrent: (id: WindowControlId) => void;
  onHideAll: (id: WindowControlId) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function WindowControlMenu({
  anchor,
  profileCount,
  onHideCurrent,
  onHideAll,
  onOpenSettings,
  onClose,
}: WindowControlMenuProps) {
  const nodeRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState({ left: anchor.x, top: anchor.y });

  useLayoutEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    const edge = 6;
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const left = Math.max(edge, Math.min(anchor.x, anchor.viewportWidth - width - edge));
    const top = Math.max(edge, Math.min(anchor.y, anchor.viewportHeight - height - edge));
    setPosition({ left, top });
    const first = node.querySelector<HTMLButtonElement>('[role="menuitem"]');
    first?.focus({ preventScroll: true });
  }, [anchor.id, anchor.x, anchor.y, anchor.viewportWidth, anchor.viewportHeight]);

  useEffect(() => {
    function handlePointerDown(event: globalThis.PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('.window-control-menu')) return;
      // 右键另一个按钮：交给那个按钮自己开新菜单，别先关一下再开，会闪。
      if (event.button === 2 && target.closest('.window-control-button')) return;
      onClose();
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }
    function handleWindowBlur() {
      onClose();
    }
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('resize', handleWindowBlur);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('resize', handleWindowBlur);
    };
  }, [onClose]);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const menu = event.currentTarget;
    const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    if (!items.length) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowDown') nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
    else if (event.key === 'ArrowUp') nextIndex = currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = items.length - 1;
    else return;
    event.preventDefault();
    items[nextIndex]?.focus({ preventScroll: true });
  }

  return (
    <div
      ref={nodeRef}
      className="window-control-menu"
      style={{ left: position.left, top: position.top }}
      role="menu"
      aria-label={`「${anchor.label}」按钮菜单`}
      data-no-drag
      onKeyDown={handleKeyDown}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}
    >
      <div className="window-control-menu-head">
        <strong>{anchor.label}</strong>
        <small>{anchor.hint ?? '隐藏后可在 设置 → 界面 → 右上角功能按钮 里恢复'}</small>
      </div>
      <button type="button" role="menuitem" className="window-control-menu-item" onClick={() => onHideCurrent(anchor.id)}>
        <EyeOff size={14} aria-hidden="true" />
        <span>在当前配置隐藏</span>
        <kbd>仅本配置</kbd>
      </button>
      <button type="button" role="menuitem" className="window-control-menu-item" onClick={() => onHideAll(anchor.id)}>
        <Layers size={14} aria-hidden="true" />
        <span>在所有配置隐藏</span>
        <kbd>{profileCount} 个配置</kbd>
      </button>
      <div className="window-control-menu-sep" role="separator" />
      <button type="button" role="menuitem" className="window-control-menu-item is-quiet" onClick={onOpenSettings}>
        <Settings2 size={14} aria-hidden="true" />
        <span>打开显示设置</span>
      </button>
    </div>
  );
}
