import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { useAppStore } from '../stores/appStore';
import type { ShortcutItem } from '../types';
import { isMirroredItemId } from './directoryLinks';
import { isFolderMirrorItemId } from './folderMirror';
import { isAbsoluteFilePath } from './iconDrop';
import { IMAGE_CARD_EXTENSIONS, isImageFilePath } from './imageCard';
import { pictureDialogDefaultPath } from './imageDialog';
import { toPreviewSrc } from './imagePreview';
import { showLauncherNotice } from './notify';
import { uiConfirm } from './uiDialog';

export const SHORTCUT_RELOAD_EVENT = 'launcher-reload-shortcut';
const programPath = /\.(exe|cmd|bat|ps1|msc|cpl|lnk)$/i;

function localTarget(item: ShortcutItem) {
  if (item.type === 'url' || item.type === 'text') return null;
  const path = item.path.trim().replace(/^"([^"]+)"$/, '$1');
  if (!isAbsoluteFilePath(path) || path.includes('"')) return null;
  if (item.type === 'command' && (!programPath.test(path) || /\.(exe|cmd|bat|ps1|msc|cpl|lnk)\s/i.test(path))) return null;
  return { path, kind: item.type === 'folder' ? 'folder' : 'file' };
}

export function canRelocate(item: ShortcutItem) {
  return !isMirroredItemId(item.id) && !isFolderMirrorItemId(item.id) && Boolean(localTarget(item));
}

function checkCurrentItem(item: ShortcutItem) {
  if (useAppStore.getState().getItemById(item.id) !== item) {
    throw new Error('项目已变更或不在当前配置中，请转到原项目重新操作。');
  }
}

async function checkImage(path: string) {
  if (!isImageFilePath(path)) throw new Error('请选择支持的图片格式。');
  const image = new Image();
  image.src = await toPreviewSrc(path);
  await image.decode().catch(() => { throw new Error('无法读取这张图片，请检查文件是否完整。'); });
}

export async function relocateShortcut(item: ShortcutItem, replaceImage = false) {
  try {
    if (isMirroredItemId(item.id) || isFolderMirrorItemId(item.id)) throw new Error('请在源目录中操作。');
    checkCurrentItem(item);
    const directory = item.type === 'folder';
    const image = Boolean(item.imageSize);
    const label = image ? '图片' : directory ? '文件夹' : '文件';
    const parent = item.path.slice(0, Math.max(0, item.path.lastIndexOf('\\'), item.path.lastIndexOf('/')));
    const picked = await open({
      multiple: false, directory,
      title: replaceImage ? '更换图片' : `重新定位${label} · ${item.name}`,
      defaultPath: isAbsoluteFilePath(item.path) ? await pictureDialogDefaultPath(parent) : undefined,
      ...(image ? { filters: [{ name: '图片', extensions: IMAGE_CARD_EXTENSIONS }] } : {}),
    });
    if (!picked || Array.isArray(picked)) return false;
    const path = picked.trim();
    if (!isAbsoluteFilePath(path) || await invoke('get_path_kind', { path }) !== (directory ? 'folder' : 'file')) {
      throw new Error(`无法访问所选${label}，请检查路径。`);
    }
    if (image) await checkImage(path);
    checkCurrentItem(item);
    if (path === item.path) {
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SHORTCUT_RELOAD_EVENT, { detail: item.id }));
    } else {
      useAppStore.getState().updateItem(item.id, {
        path,
        ...(item.type === 'command' && !programPath.test(path) ? { type: 'file' as const } : {}),
        ...(replaceImage ? { imageCrop: undefined, imageZoom: undefined } : {}),
      });
    }
    showLauncherNotice(replaceImage ? `「${item.name}」的图片已更换` : `已重新定位「${item.name}」`);
    return true;
  } catch (error) {
    showLauncherNotice(`${String(error)} 原路径未更改。`);
    return false;
  }
}

export async function saveImageCardCopy(item: ShortcutItem) {
  if (!item.imageSize || !canRelocate(item)) return;
  try {
    checkCurrentItem(item);
    const confirmed = await uiConfirm(
      '卡片将改用 Yue 数据目录中的副本，原图不变。原图移动、修改或删除都不会影响副本。删除卡片不会删除副本。',
      `为「${item.name}」保存独立副本？`, '保存副本',
    );
    if (!confirmed) return;
    checkCurrentItem(item);
    await checkImage(item.path);
    const path = await invoke<string>('save_image_card_copy', { path: item.path });
    await checkImage(path);
    checkCurrentItem(item);
    useAppStore.getState().updateItem(item.id, { path });
    showLauncherNotice(`「${item.name}」已使用独立副本`);
  } catch (error) {
    showLauncherNotice(`未切换到副本：${String(error)}`);
  }
}

export async function ensureShortcutTarget(item: ShortcutItem) {
  const target = localTarget(item);
  if (!target) return true;
  const kind = await invoke<string>('get_path_kind', { path: target.path });
  if (kind === target.kind) return true;
  if (isMirroredItemId(item.id)) throw new Error('原路径不可用，请在链接的源目录中重新定位。');
  if (isFolderMirrorItemId(item.id)) throw new Error('原路径不可用，请刷新目录或检查源文件夹。');
  checkCurrentItem(item);
  const confirmed = await uiConfirm(
    `${target.path}\n\n目标可能已移动，或磁盘暂时未连接。可以选择新位置，也可以取消并保留原路径。`,
    `无法访问「${item.name}」`, '重新定位',
  );
  if (confirmed) await relocateShortcut(item);
  return false;
}
