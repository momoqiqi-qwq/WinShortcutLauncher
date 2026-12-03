import { convertFileSrc } from '@tauri-apps/api/core';

import { allowImagePreview, resolveImageCrop } from './imageCard';
import { isDirectImageSource } from './iconCache';
import type { ImageViewerEntry } from '../stores/imageViewerStore';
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
  await allowImagePreview(path);
  return convertFileSrc(path);
}

/**
 * 同目录里的其它图片。
 *
 * 用来支持预览里的 ← / → 翻页：打开时不阻塞首帧，等在看的这张先出来，
 * 再把整组补进列表（失败的单张直接跳过，不影响别人）。
 */
export async function collectDirectoryPreviews(items: readonly ShortcutItem[]): Promise<ImageViewerEntry[]> {
  const candidates = items.filter((entry) => !entry.textBox && Boolean(entry.imageSize) && entry.path?.trim());
  if (candidates.length < 2) return [];
  const resolved = await Promise.all(candidates.map(async (entry): Promise<ImageViewerEntry | null> => {
    try {
      return { src: await toPreviewSrc(entry.path), path: entry.path, name: entry.name || '图片', itemId: entry.id, crop: resolveImageCrop(entry) ?? undefined };
    } catch {
      return null;
    }
  }));
  return resolved.filter((entry): entry is ImageViewerEntry => entry !== null);
}

/** 目录里能进预览的项目（只有普通目录才有意义，开始菜单/映射目录是另一套数据）。 */
export function previewableItemsOfDirectory(directory: { kind?: string; items: ShortcutItem[] } | undefined | null): ShortcutItem[] {
  if (!directory) return [];
  if ((directory.kind ?? 'normal') !== 'normal') return [];
  return directory.items;
}
