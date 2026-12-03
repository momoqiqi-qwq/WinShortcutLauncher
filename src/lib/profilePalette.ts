import type { AppConfig } from '../types';
import type { GlobalSearchSettings } from '../utils/v16Types';
import { buildPaletteEntries, type PaletteEntry } from './commandPalette';

/**
 * V226: 跨配置搜索（全局搜索右上角「全配置」开关）。
 *
 * 一个配置里的项目、父目录、子目录、便签都只属于那个配置，别的配置想搜到就只能把它的
 * 配置数据一起读进来。这里只负责「把某个配置的 groups 变成一批带配置标记的条目」，
 * 读取 IndexedDB 的部分留在调用方（GlobalSearch），这个文件保持纯函数、可测。
 */
export interface ProfilePaletteSource {
  id: string;
  name: string;
  /** 配置行颜色（`#RGB` / `#RRGGBB` / `#RRGGBBAA`），没设置就没有。 */
  color?: string;
  config: Partial<AppConfig> | null | undefined;
}

export interface ProfilePaletteOptions {
  /** 当前正在使用的配置 id —— 它的条目本来就在列表里，不用再算一遍。 */
  excludeProfileIds?: Iterable<string>;
}

/**
 * 只有项目类的条目跟着配置走。设置 / 命令 / 主题 / 字体是全局的，
 * 每个配置重复一遍只会在结果里刷屏，所以跨配置时一并丢掉。
 */
export function isProfileScopedPaletteEntry(entry: PaletteEntry) {
  return entry.kind === 'item' || entry.kind === 'group' || entry.kind === 'directory' || entry.kind === 'note';
}

export function buildProfilePaletteEntries(
  sources: ProfilePaletteSource[],
  settings: GlobalSearchSettings,
  options: ProfilePaletteOptions = {},
): PaletteEntry[] {
  const excluded = new Set(options.excludeProfileIds ?? []);
  const entries: PaletteEntry[] = [];
  for (const source of Array.isArray(sources) ? sources : []) {
    if (!source || !source.id || excluded.has(source.id)) continue;
    const groups = Array.isArray(source.config?.groups) ? source.config!.groups : [];
    if (!groups.length) continue;
    const profileName = typeof source.name === 'string' && source.name.trim() ? source.name : '未命名配置';
    for (const entry of buildPaletteEntries(groups, settings)) {
      if (!isProfileScopedPaletteEntry(entry)) continue;
      entries.push({
        ...entry,
        // 不同配置里可能出现同 id 的项目（整份配置是复制来的），带上配置前缀当 React key 才不会互相顶掉。
        id: `profile:${source.id}:${entry.id}`,
        // usageKey 保持原样：启动统计按项目 id 记录，跨配置看到的是同一个项目的真实使用频率。
        profileId: source.id,
        profileName,
        profileColor: source.color,
      });
    }
  }
  return entries;
}
