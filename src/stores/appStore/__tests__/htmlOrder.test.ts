import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '../../appStore';
import { normalizeGroups } from '../normalizers';
import { restorePersistedState } from '../persistence';
import { applyLinkSources } from '../../../lib/directoryLinks';
import { sortHtmlPages, type HtmlPage } from '../../../lib/htmlFolder';

describe('HTML 卡片顺序保存', () => {
  beforeEach(() => useAppStore.getState().resetAll());
  afterEach(() => useAppStore.getState().resetAll());

  it('目录换位后经配置恢复和重新扫描仍按相同顺序展示', () => {
    const group = useAppStore.getState().groups.find((entry) => entry.id === 'group_default')!;
    const id = useAppStore.getState().addDirectory(group.id, 'HTML', 'html');
    useAppStore.getState().reorderHtmlPages(id, ['b.html', 'a.html']);
    const restored = restorePersistedState(JSON.parse(JSON.stringify({ groups: useAppStore.getState().groups })));
    const directory = restored.groups.flatMap((entry) => entry.directories).find((entry) => entry.id === id)!;
    expect(directory.htmlOrder).toEqual(['b.html', 'a.html']);
    const rescanned = ['a.html', 'b.html', 'new.html'].map((path) => ({ path } as HtmlPage));
    expect(sortHtmlPages(rescanned, directory.htmlOrder).map((page) => page.path)).toEqual(['b.html', 'a.html', 'new.html']);
    expect(restored.groups.flatMap((entry) => entry.directories).filter((entry) => entry.id !== id)
      .every((entry) => !entry.htmlOrder)).toBe(true);
  });

  it('旧配置无排序字段；普通目录不会接收 HTML 排序', () => {
    const group = useAppStore.getState().groups.find((entry) => entry.id === 'group_default')!;
    const id = group.directories[0].id;
    useAppStore.getState().reorderHtmlPages(id, ['a.html']);
    expect(useAppStore.getState().groups.find((entry) => entry.id === group.id)!.directories[0].htmlOrder).toBeUndefined();
    expect(normalizeGroups([{ id: 'g', directories: [{ id: 'd', kind: 'html', items: [] }] }])[0].directories[0].htmlOrder)
      .toBeUndefined();
  });

  it('链接 HTML 目录继承初始排序，之后保留自己的排列，换源时重置', () => {
    const source = normalizeGroups([{ id: 'src', directories: [{ id: 'html', name: 'HTML', kind: 'html', htmlPath: 'C:/html', htmlOrder: ['b', 'a'] }] }]);
    const target = normalizeGroups([{ id: 'dst', directories: [{ id: 'linked', kind: 'link', link: { profileId: 'p', groupId: 'src', directoryId: 'html' } }] }]);
    const first = applyLinkSources(target, () => source);
    expect(first.groups[0].directories[0].htmlOrder).toEqual(['b', 'a']);
    first.groups[0].directories[0].htmlOrder = ['a', 'b'];
    const reloaded = normalizeGroups(JSON.parse(JSON.stringify(first.groups)));
    const second = applyLinkSources(reloaded, () => source);
    expect(second.groups[0].directories[0].htmlOrder).toEqual(['a', 'b']);
    // 旧字段在配置规范化后可能需要同步一次，之后应当稳定。
    expect(applyLinkSources(second.groups, () => source).changed).toBe(false);
    source[0].directories[0].htmlPath = 'C:/other';
    expect(applyLinkSources(second.groups, () => source).groups[0].directories[0].htmlOrder).toEqual(['b', 'a']);
  });
});
