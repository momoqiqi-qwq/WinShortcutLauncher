import { create } from 'zustand';
import type { ImageCropRect } from '../types';

/**
 * v199: 图片放大预览层。
 *
 * 独立于 `appStore` —— 这里全是瞬时 UI 状态（当前看第几张、要不要关），
 * 塞进主 store 只会被持久化写进配置文件，还会让每次开关都触发全量订阅。
 */

export interface ImageViewerEntry {
  /** 真正喂给 `<img>` 的地址：`convertFileSrc` 之后的 asset URL，或 http/data。 */
  src: string;
  /** 原始路径 / URL，OCR 要拿它去 Rust 读像素。 */
  path: string;
  /** 标题栏显示的名字。 */
  name: string;
  /**
   * v229: 这张图属于哪个项目（同一条路径可能挂在多个项目上）。
   *
   * 框选确认时，缩略图要写回**打开预览的那个项目**，所以必须带着 id 走。
   */
  itemId?: string;
  /**
   * v230: 这个项目已经在用的缩略图框。
   *
   * 再次点「框选」时要把它画出来（「修改框位置」状态），而不是从空白开始。
   */
  crop?: ImageCropRect;
}

interface ImageViewerState {
  open: boolean;
  entries: ImageViewerEntry[];
  index: number;
  openAt: (entries: ImageViewerEntry[], index?: number) => void;
  close: () => void;
  goto: (index: number) => void;
  step: (delta: number) => void;
  replaceEntries: (entries: ImageViewerEntry[]) => void;
}

export const useImageViewerStore = create<ImageViewerState>()((set, get) => ({
  open: false,
  entries: [],
  index: 0,
  openAt: (entries, index = 0) => {
    if (!entries.length) return;
    const safe = Math.min(Math.max(Math.trunc(index), 0), entries.length - 1);
    set({ open: true, entries, index: safe });
  },
  close: () => set({ open: false }),
  goto: (index) => {
    const { entries } = get();
    if (!entries.length) return;
    set({ index: Math.min(Math.max(Math.trunc(index), 0), entries.length - 1) });
  },
  step: (delta) => {
    const { entries, index } = get();
    if (entries.length < 2) return;
    const next = (index + delta + entries.length) % entries.length;
    set({ index: next });
  },
  // 同目录其它图片是「先开后补」的：打开时不阻塞首帧，补齐后按 path 找回当前这张。
  replaceEntries: (entries) => {
    const { open, entries: current, index } = get();
    if (!open || entries.length === 0) return;
    const anchor = current[index]?.path;
    const nextIndex = anchor ? entries.findIndex((item) => item.path === anchor) : -1;
    set({ entries, index: nextIndex >= 0 ? nextIndex : Math.min(index, entries.length - 1) });
  },
}));

/** 从任意地方打开预览（卡片双击、右键菜单都走它）。 */
export function openImagePreview(entry: ImageViewerEntry, others: ImageViewerEntry[] = []): void {
  const list = others.length ? others : [entry];
  const index = Math.max(0, list.findIndex((item) => item.path === entry.path));
  useImageViewerStore.getState().openAt(list, index);
}

export function closeImagePreview(): void {
  useImageViewerStore.getState().close();
}

/** 补齐同目录其它图片后调用 —— 当前正在看的那张不会跳走。 */
export function updateImagePreviewEntries(entries: ImageViewerEntry[]): void {
  useImageViewerStore.getState().replaceEntries(entries);
}

/** `useStableEdgeDock` 的 paused 判断用：预览层开着时不该触发贴边隐藏。 */
export function useImagePreviewOpen(): boolean {
  return useImageViewerStore((state) => state.open);
}
