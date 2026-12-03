import type { Directory } from '../types';
import { getDirectoryContentKind } from './directoryLinks';

export function getUniqueDirectoryName(existingNames: readonly string[], requestedName: string) {
  const base = requestedName.trim() || '新目录';
  const normalizedNames = new Set(existingNames.map((name) => name.trim().toLocaleLowerCase('zh-CN')));
  if (!normalizedNames.has(base.toLocaleLowerCase('zh-CN'))) return base;

  let index = 2;
  while (normalizedNames.has(`${base} ${index}`.toLocaleLowerCase('zh-CN'))) index += 1;
  return `${base} ${index}`;
}

export function getDirectoryDisplayCount(
  directory: Directory,
  siblingDirectories: readonly Directory[],
  startMenuCount = 0,
  mappedCount = 0,
  htmlCount = 0,
) {
  const kind = getDirectoryContentKind(directory);
  // 镜像子目录的条目是运行时扫出来的，数量由调用方传入。
  if (kind === 'startMenu') return startMenuCount;
  if (kind === 'mapped') return mappedCount;
  if (kind === 'html') return htmlCount;
  if (kind === 'all' && directory.kind !== 'link') {
    return siblingDirectories
      .filter((entry) => (entry.kind ?? 'normal') === 'normal')
      .reduce((sum, entry) => sum + entry.items.length, 0);
  }
  if (kind === 'notes') {
    const note = directory.note ?? '';
    return note ? note.split('\n').length : 0;
  }
  return directory.items.length;
}

/** v176: 特殊子目录名称右上角的类型文字。 */
export function getDirectoryKindLabel(directory: Directory): string | null {
  switch (directory.kind) {
    case 'all': return '全部';
    case 'notes': return '便签';
    case 'startMenu': return '开始菜单';
    case 'mapped': return '映射';
    case 'html': return 'HTML';
    case 'link': return '链接';
    default: return null;
  }
}
