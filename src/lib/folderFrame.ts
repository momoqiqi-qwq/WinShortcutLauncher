import type { FolderFrameCard, FolderFrameMode, ShortcutItem } from '../types';
import { listMappedFolder, type MappedEntry } from './mappedFolder';

/**
 * 「文件夹框卡片」：项目一旦带上 `item.folderFrame`，就不再画成「一个文件夹图标 + 名字」，
 * 而是把卡片本身变成一个方框，框里直接列出这个文件夹里有什么（v272）。
 *
 * 两种列法：
 * - `folders`：只列子文件夹 —— 拿来当「项目入口」，点进去就是那一层；
 * - `all`：子文件夹和文件都列 —— 拿来当「抽屉」，一眼看全这一层里有什么。
 *
 * 和图片卡片一样是**项目级**的（跟着项目走，能排序、能拖进别的子目录），尺寸也走同一套
 * 拖拽手柄（八个方向），所以手感完全一致。没有这个字段的文件夹项目一切照旧。
 *
 * 列内容复用已有的 `list_mapped_folder` 后端命令（原本给「映射文件夹子目录」用），
 * 它只做「校验是个存在的文件夹 → 列一层」，对任意文件夹都成立，所以这条线不用碰 Rust。
 */

export const FOLDER_FRAME_DEFAULT_WIDTH = 220;
export const FOLDER_FRAME_DEFAULT_HEIGHT = 260;
export const FOLDER_FRAME_MIN_WIDTH = 120;
export const FOLDER_FRAME_MIN_HEIGHT = 120;
export const FOLDER_FRAME_MAX_WIDTH = 1200;
export const FOLDER_FRAME_MAX_HEIGHT = 1200;

/**
 * 框里最多画多少条。
 *
 * 一个文件夹可能有几千项，全画进 DOM 会让整张卡片卡住（卡片本身在网格里，还会跟着
 * 拖拽重排）。超出这个数就不再画，卡片上显示「还有 N 项」，想看全的点开真实文件夹。
 */
export const FOLDER_FRAME_LIST_LIMIT = 200;

/** 默认列法：只列子文件夹（最常用的「项目入口」场景）。 */
export const FOLDER_FRAME_DEFAULT_MODE: FolderFrameMode = 'folders';

const FOLDER_FRAME_MODES: FolderFrameMode[] = ['folders', 'all'];

/** 只认两个合法值；脏值一律回到默认。 */
export function normalizeFolderFrameMode(value: unknown): FolderFrameMode {
  return FOLDER_FRAME_MODES.includes(value as FolderFrameMode) ? (value as FolderFrameMode) : FOLDER_FRAME_DEFAULT_MODE;
}

/** 把任意输入夹进合法区间；缺项按默认值补齐。 */
export function clampFolderFrameSize(size: Partial<FolderFrameCard> | undefined | null): FolderFrameCard {
  const rawWidth = Number(size?.width);
  const rawHeight = Number(size?.height);
  const width = Number.isFinite(rawWidth) ? Math.round(rawWidth) : FOLDER_FRAME_DEFAULT_WIDTH;
  const height = Number.isFinite(rawHeight) ? Math.round(rawHeight) : FOLDER_FRAME_DEFAULT_HEIGHT;
  return {
    width: Math.min(FOLDER_FRAME_MAX_WIDTH, Math.max(FOLDER_FRAME_MIN_WIDTH, width)),
    height: Math.min(FOLDER_FRAME_MAX_HEIGHT, Math.max(FOLDER_FRAME_MIN_HEIGHT, height)),
    mode: normalizeFolderFrameMode(size?.mode)
  };
}

export function defaultFolderFrame(mode: FolderFrameMode = FOLDER_FRAME_DEFAULT_MODE): FolderFrameCard {
  return {
    width: FOLDER_FRAME_DEFAULT_WIDTH,
    height: FOLDER_FRAME_DEFAULT_HEIGHT,
    mode: normalizeFolderFrameMode(mode)
  };
}

/**
 * 这个项目当前的文件夹框设置；不是文件夹框（或者不是文件夹项目）就返回 null。
 *
 * `type` 必须是 folder 且路径非空：别的类型就算带了 folderFrame 字段也不认，
 * 免得配置里留下的脏字段把一张图片卡片改成方框。
 */
export function resolveFolderFrame(
  item: Pick<ShortcutItem, 'type' | 'path' | 'folderFrame'> | null | undefined
): FolderFrameCard | null {
  if (!item?.folderFrame) return null;
  if (item.type !== 'folder') return null;
  if (!(item.path ?? '').trim()) return null;
  return clampFolderFrameSize(item.folderFrame);
}

export function isFolderFrameItem(item: Pick<ShortcutItem, 'type' | 'path' | 'folderFrame'> | null | undefined): boolean {
  return resolveFolderFrame(item) !== null;
}

/** 这个项目能不能「一键变成文件夹框」：文件夹项目，且还没变成框。 */
export function canBecomeFolderFrame(
  item: Pick<ShortcutItem, 'type' | 'path' | 'folderFrame'> | null | undefined
): boolean {
  if (!item) return false;
  if (item.type !== 'folder') return false;
  if (!(item.path ?? '').trim()) return false;
  return !item.folderFrame;
}

/** 变成文件夹框要落盘的补丁。 */
export function folderFramePatch(mode: FolderFrameMode = FOLDER_FRAME_DEFAULT_MODE): Partial<ShortcutItem> {
  return { folderFrame: defaultFolderFrame(mode) };
}

/** 只改「列什么」，尺寸保持不动。 */
export function folderFrameModePatch(
  current: FolderFrameCard | null | undefined,
  mode: FolderFrameMode
): Partial<ShortcutItem> {
  const size = clampFolderFrameSize(current);
  return { folderFrame: { ...size, mode: normalizeFolderFrameMode(mode) } };
}

/** 还原成普通「图标 + 名字」卡片的补丁。 */
export function folderFrameOffPatch(): Partial<ShortcutItem> {
  return { folderFrame: undefined };
}

/**
 * 读这个文件夹里要列的东西。
 *
 * `folders` 模式只留 isDir 的项；`all` 模式全留（后端已经按名称小写排好序）。
 * 顺序刻意保持不变：后端的排序和资源管理器看到的一致，再排一次会让用户心里对不上。
 */
export async function listFolderFrameEntries(root: string, mode: FolderFrameMode): Promise<MappedEntry[]> {
  const trimmed = (root ?? '').trim();
  if (!trimmed) return [];
  const entries = await listMappedFolder(trimmed);
  const list = Array.isArray(entries) ? entries : [];
  return normalizeFolderFrameMode(mode) === 'folders' ? list.filter((entry) => entry.isDir) : list;
}

/** 卡片上那一行提示（悬停 tooltip 用）。 */
export function folderFrameModeLabel(mode: FolderFrameMode): string {
  return normalizeFolderFrameMode(mode) === 'folders' ? '子文件夹' : '全部文件';
}
