import { invoke } from '@tauri-apps/api/core';

const memoryIconCache = new Map<string, string>();

export function getCachedIcon(key?: string) {
  if (!key) return undefined;
  return memoryIconCache.get(key);
}

export function putCachedIcon(key: string, icon?: string) {
  if (!key || !icon) return;
  memoryIconCache.set(key, icon);
}

export function isImageLike(icon?: string) {
  if (!icon) return false;
  return icon.startsWith('data:image/') || /\.(png|jpe?g|webp|gif|bmp|svg|ico)$/i.test(icon);
}

export async function resolveItemIcon(item: { icon?: string; path?: string; name?: string; type?: string }) {
  if (item.icon) return item.icon;
  const key = item.path || item.name || '';
  const cached = getCachedIcon(key);
  if (cached) return cached;
  if (!item.path) return undefined;
  try {
    const icon = await invoke<string>('get_file_icon', { path: item.path });
    if (icon) putCachedIcon(key, icon);
    return icon;
  } catch {
    return undefined;
  }
}
