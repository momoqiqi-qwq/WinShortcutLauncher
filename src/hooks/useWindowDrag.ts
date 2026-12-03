import type { MouseEvent } from 'react';
import { useCallback } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';

const NO_DRAG_SELECTOR = [
  'button',
  'input',
  'select',
  'textarea',
  'a',
  '[role="button"]',
  '[data-no-drag]',
  '.item-card',
  // v227: 成组框的四条边是「抓整组拖动」的把手，不能顺带把窗口拖走。
  '.item-color-cluster-handle',
  '.top-tab',
  '.side-tab',
  '.menu-surface',
  '.modal-backdrop',
  '.modal-card',
  '.icon-button',
  '.settings-panel',
  '.global-search-backdrop',
  '.global-search-modal',
  '.transfer-station-panel',
  '.station-item',
  // 图片预览是固定浮层；其中的双击、拖动和滚轮都属于图片交互，
  // 不能冒泡到 app-shell 后被误识别成窗口拖动。
  '.image-viewer'
].join(',');

export function useWindowDrag() {
  return useCallback((event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (!target || target.closest(NO_DRAG_SELECTOR)) return;
    getCurrentWindow().startDragging().catch((error) => console.warn('start dragging failed', error));
  }, []);
}
