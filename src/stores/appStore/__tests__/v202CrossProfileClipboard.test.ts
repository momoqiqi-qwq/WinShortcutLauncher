import { beforeEach, describe, expect, it } from 'vitest';
import { cloneConfig, useAppStore } from '../../appStore';
import type { ShortcutItem } from '../../../types';

function makeItem(id: string, name: string, order: number): ShortcutItem {
  return { id, name, path: `C:\\${name}.exe`, type: 'file', order };
}

function activeTarget() {
  const state = useAppStore.getState();
  const group = state.groups.find((entry) => entry.id === state.activeGroupId) ?? state.groups[0];
  const dir = group.directories.find((entry) => entry.id === state.activeDirectoryId) ?? group.directories[0];
  return { group, dir };
}

function directoryById(directoryId: string) {
  for (const group of useAppStore.getState().groups) {
    const dir = group.directories.find((entry) => entry.id === directoryId);
    if (dir) return dir;
  }
  return undefined;
}

/** 默认「常用」子目录自带一批 sys_ 系统快捷方式，只看测试自己塞进去的。 */
function seeded(directoryId: string): ShortcutItem[] {
  return (directoryById(directoryId)?.items ?? []).filter((item) => !item.id.startsWith('sys_'));
}

function firstDirectoryOf(config: { groups: { directories: { id: string }[] }[] }): string {
  return config.groups[0].directories[0].id;
}

/**
 * V202：项目剪贴板跨配置。
 *
 * 切换配置走的是 exportConfig → importConfig。以前 importConfig 一律 `itemClipboard: []`，
 * 于是「复制几个项目 → 切配置 → 想粘」必然落空。现在切换配置传 `keepItemClipboard`，
 * 剪贴板跟着人走；剪切模式跨配置没有移动语义，降级成复制。
 */
describe('V202 项目剪贴板跨配置粘贴', () => {
  beforeEach(() => {
    useAppStore.getState().resetAll();
  });

  it('复制项目后切换配置，剪贴板还在，粘贴得到新 id 的副本', () => {
    const { group, dir } = activeTarget();
    useAppStore.getState().addItems(group.id, dir.id, [makeItem('a1', 'Alpha', 0), makeItem('a2', 'Beta', 1)]);
    expect(useAppStore.getState().copyItemsToClipboard(['a1', 'a2'])).toBe(2);

    const nextConfig = cloneConfig();
    const nextDirId = firstDirectoryOf(nextConfig);
    useAppStore.getState().importConfig(nextConfig, { keepItemClipboard: true });

    expect(useAppStore.getState().itemClipboard.map((item) => item.name)).toEqual(['Alpha', 'Beta']);
    expect(useAppStore.getState().itemClipboardMode).toBe('copy');

    expect(useAppStore.getState().pasteItemsToDirectory(nextDirId)).toBe(2);
    const pasted = seeded(nextDirId);
    expect(pasted.map((item) => item.name)).toEqual(['Alpha', 'Beta']);
    // 跨配置粘贴是克隆：不能复用原 id，否则两份配置里会撞 id。
    expect(pasted.map((item) => item.id)).not.toContain('a1');
    expect(pasted.map((item) => item.id)).not.toContain('a2');
    // 复制模式可以连着粘多次，剪贴板留着（和 Ctrl+C 的既有行为一致）。
    expect(useAppStore.getState().itemClipboard).toHaveLength(2);
  });

  it('剪切（Ctrl+X）跨配置时降级成复制，粘出来的是副本', () => {
    const { group, dir } = activeTarget();
    useAppStore.getState().addItems(group.id, dir.id, [makeItem('b1', 'Gamma', 0)]);
    expect(useAppStore.getState().cutItemsToClipboard(['b1'])).toBe(1);
    expect(useAppStore.getState().itemClipboardMode).toBe('cut');

    const nextConfig = cloneConfig();
    const nextDirId = firstDirectoryOf(nextConfig);
    useAppStore.getState().importConfig(nextConfig, { keepItemClipboard: true });

    // 源目录留在原配置，移动不可能成立 —— 模式必须回落成复制。
    expect(useAppStore.getState().itemClipboardMode).toBe('copy');
    expect(useAppStore.getState().pasteItemsToDirectory(nextDirId)).toBe(1);
    const pasted = seeded(nextDirId);
    expect(pasted.map((item) => item.name)).toEqual(['Gamma']);
    expect(pasted[0].id).not.toBe('b1');
  });

  it('导入外部配置文件 / 恢复备份（不传 keepItemClipboard）仍然清空剪贴板', () => {
    const { group, dir } = activeTarget();
    useAppStore.getState().addItems(group.id, dir.id, [makeItem('c1', 'Delta', 0)]);
    useAppStore.getState().copyItemsToClipboard(['c1']);
    expect(useAppStore.getState().itemClipboard).toHaveLength(1);

    useAppStore.getState().importConfig(cloneConfig());

    expect(useAppStore.getState().itemClipboard).toEqual([]);
    expect(useAppStore.getState().itemClipboardMode).toBe('copy');
  });

  it('剪贴板为空时切换配置不产生状态差异', () => {
    const nextConfig = cloneConfig();
    const nextDirId = firstDirectoryOf(nextConfig);
    useAppStore.getState().importConfig(nextConfig, { keepItemClipboard: true });

    expect(useAppStore.getState().itemClipboard).toEqual([]);
    expect(useAppStore.getState().itemClipboardMode).toBe('copy');
    expect(useAppStore.getState().pasteItemsToDirectory(nextDirId)).toBe(0);
    expect(directoryById(nextDirId)).toBeTruthy();
  });
});
