import { invoke } from '@tauri-apps/api/core';
import { DEFAULT_ADD_IMAGE_DIR } from '../utils/v16Types';

/**
 * v248：图片选择对话框的默认目录。
 *
 * 图片平时都收在 E:\Pictures\Yue，从「添加图片」进来时不该每次从文档目录或上次的位置找起。
 * 目录被改名、换机器、盘没挂上时宁可不传 defaultPath 让系统自己决定，
 * 也不要塞一个死路径给 rfd —— 那种情况下对话框会停在不可预期的位置。
 */
export const DEFAULT_PICTURE_DIR = DEFAULT_ADD_IMAGE_DIR;

/** 收拾成对话框能吃的形式：去空白、统一反斜杠、去掉尾部多余分隔符（盘根 `E:\\` 保留）。 */
export function normalizePictureDir(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/\//g, '\\').replace(/\\+$/, '');
  if (!trimmed) return '';
  return /^[a-zA-Z]:$/.test(trimmed) ? trimmed + '\\' : trimmed;
}

export type PathProbe = (path: string) => Promise<{ exists?: boolean; isDir?: boolean } | null | undefined>;

/** 只有目录真的在，才把它当 defaultPath 用。 */
export async function resolvePictureDefaultPath(dir: string, probe: PathProbe): Promise<string | undefined> {
  const normalized = normalizePictureDir(dir);
  if (!normalized) return undefined;
  try {
    const info = await probe(normalized);
    return info && info.exists && info.isDir ? normalized : undefined;
  } catch {
    return undefined;
  }
}

/** 绑定到 `get_file_info` 命令的现成版本，调用处直接用。 */
export async function pictureDialogDefaultPath(dir: string = DEFAULT_PICTURE_DIR): Promise<string | undefined> {
  return resolvePictureDefaultPath(dir, (path) => invoke<{ exists: boolean; isDir: boolean }>('get_file_info', { path }));
}
