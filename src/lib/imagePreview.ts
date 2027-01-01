import { convertFileSrc } from '@tauri-apps/api/core';

import { allowImagePreview, resolveImageCrop } from './imageCard';
import { isDirectImageSource } from './iconCache';
import { useImageViewerStore, type ImageViewerEntry } from '../stores/imageViewerStore';
import type { ShortcutItem } from '../types';

/**
 * v199: 图片放大预览的公共入口逻辑。
 *
 * 卡片双击和右键菜单都要把「项目路径」变成能直接喂给 `<img>` 的地址：
 * 本地文件必须先进 asset 协议作用域（`allow_image_preview`），否则是一张空图；
 * http / data 这类本来就直连的来源原样返回。
 */
export async function toPreviewSrc(path: string): Promise<string> {
  if (isDirectImageSource(path)) return path;
  return convertFileSrc(await allowImagePreview(path));
}

function previewEntry(item: ShortcutItem, src: string): ImageViewerEntry {
  return {
    src, path: item.path.trim(), name: item.name || '图片', itemId: item.id,
    crop: resolveImageCrop(item) ?? undefined,
  };
}

let previewRequest = 0;

/** 先显示当前卡片。其它图片按路径去重、限并发授权，关闭或另开预览时停止派发。 */
export async function openCardPreview(item: ShortcutItem, directory?: { kind?: string; items: ShortcutItem[] }) {
  const request = ++previewRequest;
  const viewer = useImageViewerStore.getState;
  const previous = viewer().entries;
  const path = item.path.trim();
  const src = await toPreviewSrc(path);
  if (request !== previewRequest || viewer().entries !== previous) return;
  const initial = [previewEntry(item, src)];
  viewer().openAt(initial);
  const candidates = previewableItemsOfDirectory(directory).filter(
    (entry) => !entry.textBox && entry.imageSize && entry.path?.trim(),
  );
  if (candidates.length < 2 || !candidates.some((entry) => entry.id === item.id && entry.path.trim() === path)) return;

  const sources = new Map<string, string>([[path, src]]);
  const paths = new Set(candidates.map((entry) => entry.path.trim()));
  paths.delete(path);
  const queue = paths.values();
  const current = () => request === previewRequest && viewer().open && viewer().entries === initial;
  async function loadNext() {
    while (current()) {
      const next = queue.next();
      if (next.done) break;
      try {
        sources.set(next.value, await toPreviewSrc(next.value));
      } catch {
        // 单张不可读不影响其它图片翻页。
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, paths.size) }, loadNext));
  if (!current()) return;
  const entries: ImageViewerEntry[] = [];
  for (const entry of candidates) {
    const source = sources.get(entry.path.trim());
    if (source) entries.push(previewEntry(entry, source));
  }
  viewer().replaceEntries(entries);
}

/** 目录里能进预览的项目（只有普通目录才有意义，开始菜单/映射目录是另一套数据）。 */
export function previewableItemsOfDirectory(directory: { kind?: string; items: ShortcutItem[] } | undefined | null): ShortcutItem[] {
  if (!directory) return [];
  if ((directory.kind ?? 'normal') !== 'normal') return [];
  return directory.items;
}
