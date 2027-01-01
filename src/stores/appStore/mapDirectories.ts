import type { Directory, Group } from '../../types';

/** 只复制实际变化的分支；没命中时保持工作区引用，避免触发订阅及保存。 */
export function mapDirectories(groups: Group[], mapper: (directory: Directory) => Directory): Group[] {
  let next: Group[] | undefined;
  for (const [index, group] of groups.entries()) {
    let directories: Directory[] | undefined;
    for (const [position, directory] of group.directories.entries()) {
      const updated = mapper(directory);
      if (updated === directory) continue;
      directories ??= group.directories.slice();
      directories[position] = updated;
    }
    if (!directories) continue;
    next ??= groups.slice();
    next[index] = { ...group, directories };
  }
  return next ?? groups;
}
