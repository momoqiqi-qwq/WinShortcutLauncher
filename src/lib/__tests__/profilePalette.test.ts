import { describe, expect, it } from 'vitest';
import { DEFAULT_GLOBAL_SEARCH_SETTINGS } from '../../utils/v16Types';
import type { AppConfig, Group } from '../../types';
import { buildProfilePaletteEntries, isProfileScopedPaletteEntry } from '../profilePalette';
import { buildPaletteEntries } from '../commandPalette';

const groupsA: Group[] = [{
  id: 'group-work',
  name: '工作',
  order: 0,
  directories: [
    { id: 'dir-project', name: '前端项目', order: 0, kind: 'normal', items: [{ id: 'item-launcher', name: '月启动器', path: 'C:\\Work\\Yue', type: 'file', order: 0 }] },
    { id: 'dir-notes', name: '灵感便签', order: 1, kind: 'notes', items: [], note: '完善全局搜索' },
  ],
}];

describe('profile palette entries (V226 全配置搜索)', () => {
  it('只在配置之间共享项目类条目，设置/命令/主题/字体不重复', () => {
    const entries = buildProfilePaletteEntries([
      { id: 'profile-a', name: '工作配置', config: { groups: groupsA } as Partial<AppConfig> },
    ], DEFAULT_GLOBAL_SEARCH_SETTINGS);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every(isProfileScopedPaletteEntry)).toBe(true);
    expect(entries.some((entry) => entry.kind === 'setting')).toBe(false);
    expect(entries.some((entry) => entry.kind === 'command')).toBe(false);
  });

  it('给条目带上配置前缀与来源标签，usageKey 保持原样', () => {
    const entries = buildProfilePaletteEntries([
      { id: 'profile-a', name: '工作配置', color: '#39a6d8', config: { groups: groupsA } as Partial<AppConfig> },
    ], DEFAULT_GLOBAL_SEARCH_SETTINGS);
    const item = entries.find((entry) => entry.kind === 'item')!;
    expect(item.id).toBe('profile:profile-a:item:item-launcher');
    expect(item.profileName).toBe('工作配置');
    expect(item.profileColor).toBe('#39a6d8');
    expect(item.usageKey).toBe(buildPaletteEntries(groupsA, DEFAULT_GLOBAL_SEARCH_SETTINGS).find((entry) => entry.kind === 'item')!.usageKey);
  });

  it('同一份配置复制出的两个配置不会因为 id 相同互相顶掉', () => {
    const entries = buildProfilePaletteEntries([
      { id: 'profile-a', name: 'A', config: { groups: groupsA } as Partial<AppConfig> },
      { id: 'profile-b', name: 'B', config: { groups: groupsA } as Partial<AppConfig> },
    ], DEFAULT_GLOBAL_SEARCH_SETTINGS);
    const ids = entries.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('跳过当前配置、空配置和读不出数据的配置', () => {
    const entries = buildProfilePaletteEntries([
      { id: 'profile-a', name: 'A', config: { groups: groupsA } as Partial<AppConfig> },
      { id: 'profile-b', name: 'B', config: { groups: [] } as Partial<AppConfig> },
      { id: 'profile-c', name: 'C', config: null },
    ], DEFAULT_GLOBAL_SEARCH_SETTINGS, { excludeProfileIds: ['profile-a'] });
    expect(entries).toEqual([]);
  });

  it('没有名字时回落到「未命名配置」', () => {
    const entries = buildProfilePaletteEntries([
      { id: 'profile-x', name: '  ', config: { groups: groupsA } as Partial<AppConfig> },
    ], DEFAULT_GLOBAL_SEARCH_SETTINGS);
    expect(entries[0]?.profileName).toBe('未命名配置');
  });
});
