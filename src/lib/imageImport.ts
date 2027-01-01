import { invoke } from '@tauri-apps/api/core';
import { useAppStore } from '../stores/appStore';
import type { ImageBrowserItem } from '../utils/v16Types';
import { getWorkspaceOwner } from './configProfiles';
import { createFastShortcutItemsFromPaths, createShortcutItemsFromPaths } from './createShortcutItems';
import { iconDropDisplayName, isAbsoluteFilePath } from './iconDrop';
import { imageCardPatch, isImageFilePath } from './imageCard';
import { showLauncherNotice } from './notify';

export async function saveImageCopy(path: string) {
  const copy = await invoke<string>('save_image_card_copy', { path });
  if (!copy || !isAbsoluteFilePath(copy)) throw new Error('未取得图片副本路径');
  return copy;
}

/** 每个来源只复制一次。限制并行读写，按原始选择顺序创建项目。 */
export async function prepareImageCopies(paths: string[]) {
  const copies = new Map<string, string>();
  const failures: string[] = [];
  if (useAppStore.getState().imageBrowser.autoSaveImageCopy !== false) {
    const sources = new Set(paths);
    const queue = sources.values();
    async function copyNext() {
      for (const path of queue) {
        try {
          if (!isAbsoluteFilePath(path)) throw new Error('未获取完整路径，请用「添加图片」选择原图。');
          copies.set(path, await saveImageCopy(path));
        } catch (error) {
          failures.push(`「${iconDropDisplayName(path)}」${String(error)}`);
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, sources.size) }, copyNext));
  }
  function notify(message: string) {
    if (failures.length) {
      showLauncherNotice(`${failures.length} 张图片未保存副本，仍使用原路径。${failures[0]}`, { durationMs: 8000 });
    } else {
      showLauncherNotice(copies.size ? `${message}，已保留副本` : message);
    }
  }
  return { copies, notify };
}

/** 添加前就确定最终路径，避免后续的文件信息回填覆盖副本，也适用于链接目录转发。 */
export async function addImageCards(groupId: string, directoryId: string, paths: string[], owner = getWorkspaceOwner()) {
  if (!paths.length || owner !== getWorkspaceOwner()) return;
  const clean = paths.map(path => path.trim()).filter(Boolean);
  if (!clean.length) return;
  // 普通图片的显示名直接取自原路径。混选快捷方式时仍先解析真实目标。
  const items = clean.every(isImageFilePath)
    ? createFastShortcutItemsFromPaths(clean)
    : await createShortcutItemsFromPaths(clean);
  if (owner !== getWorkspaceOwner()) return;
  const images = items.filter(item => item.type === 'file' && isImageFilePath(item.path));
  const { copies, notify } = await prepareImageCopies(images.map(item => item.path));
  const state = useAppStore.getState();
  const target = state.groups.find(group => group.id === groupId)?.directories.find(dir => dir.id === directoryId);
  if (owner !== getWorkspaceOwner() || !target || !['normal', 'link'].includes(target.kind ?? 'normal')) {
    showLauncherNotice('目标目录已变更，未添加图片。');
    return;
  }
  for (const item of images) {
    Object.assign(item, imageCardPatch());
    item.path = copies.get(item.path) ?? item.path;
  }
  state.addItems(groupId, directoryId, items);
  notify(images.length === items.length ? `已添加 ${items.length} 张图片` : `已添加 ${items.length} 个项目`);
}

export async function addBrowserImages(items: ImageBrowserItem[], groupId: string, owner = getWorkspaceOwner()) {
  if (!items.length || owner !== getWorkspaceOwner()) return;
  const { copies, notify } = await prepareImageCopies(items.map(item => item.path));
  const state = useAppStore.getState();
  if (owner !== getWorkspaceOwner() || !state.imageBrowser.groups.some(group => group.id === groupId)) {
    showLauncherNotice('图片分组已变更，未添加图片。');
    return;
  }
  // 按原路径去重，合并到最新列表，避免慢速复制覆盖同时添加、改名或删除的条目。
  const before = state.imageBrowserItems.length;
  state.addImageBrowserItems(items.map(item => {
    const copyPath = copies.get(item.path);
    return copyPath ? { ...item, copyPath } : item;
  }));
  const added = useAppStore.getState().imageBrowserItems.length - before;
  if (added) notify(`已添加 ${added} 张图片`);
}
