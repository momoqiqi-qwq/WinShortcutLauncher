import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '../../appStore';
import type { Directory, ShortcutItem } from '../../../types';

function directory(id: string, order: number, ids: string[]): Directory {
  const items = ids.map((name, index): ShortcutItem => ({
    id: name, name, path: name, type: 'file', order: index,
  }));
  return { id, name: id, order, items };
}

const state = useAppStore.getState;
const dirs = () => state().groups[0].directories;

describe('项目操作不会误删或批量改写其它目录', () => {
  beforeEach(() => {
    state().resetAll();
    useAppStore.setState({ groups: [
      { id: 'g', name: '工作', order: 0, directories: [
        directory('source', 0, ['a', 'b', 'c']), directory('dest', 1, ['d']),
        { ...directory('note', 2, []), kind: 'notes' },
      ] },
      { id: 'other', name: '其它', order: 1, directories: [directory('ref', 0, ['e'])] },
    ] });
  });

  it('拒绝过期、重复、未知的拖动快照，正常排序仍更新序号', () => {
    const before = state();
    before.reorderItems('source', ['b', 'a']);
    before.reorderItems('source', ['b', 'a', 'a']);
    before.reorderItems('source', ['x', 'b', 'c']);
    before.reorderGroups(['g']);
    before.reorderDirectories('g', ['source', 'dest', 'dest']);
    expect(state()).toBe(before);
    before.reorderItems('source', ['b', 'a', 'c']);
    expect(dirs()[0].items.map(({ id, order }) => [id, order])).toEqual([['b', 0], ['a', 1], ['c', 2]]);
    expect(state().getItemById('c')).toBe(before.groups[0].directories[0].items[2]);
  });

  it('跨目录多选按选择顺序一次移动，去重、保留其它选中项', () => {
    useAppStore.setState({ selectedItemIds: ['c', 'e', 'a', 'b'] });
    const change = vi.fn();
    const stop = useAppStore.subscribe(change);
    try {
      expect(state().moveItemsToDirectory(['c', 'e', 'a', 'a', 'd', 'x'], 'dest')).toBe(3);
      expect(change).toHaveBeenCalledTimes(1);
    } finally { stop(); }
    expect(dirs()[0].items.map((item) => item.id)).toEqual(['b']);
    expect(dirs()[1].items.map((item) => item.id)).toEqual(['d', 'c', 'e', 'a']);
    expect(state().groups[1].directories[0].items).toEqual([]);
    expect(state().selectedItemIds).toEqual(['b']);
  });

  it('移动到已删除或非普通目录不丢项目，剪切后粘贴保留最新编辑', () => {
    state().cutItemsToClipboard(['b']);
    const before = state();
    before.moveItemToDirectory('b', 'missing');
    before.moveItemToDirectory('b', 'note');
    expect(before.pasteItemsToDirectory('missing')).toBe(0);
    expect(state()).toBe(before);
    before.updateItem('b', { name: '已修改' });
    expect(state().pasteItemsToDirectory('dest')).toBe(1);
    expect(dirs()[1].items[1]).toMatchObject({ id: 'b', name: '已修改', order: 1 });
  });

  it('更新和删除只修改受影响的分支，空操作不发通知', () => {
    const before = state();
    const [source, dest] = dirs();
    before.recordItemLaunch('missing');
    before.updateItem('a', { name: 'a' });
    before.setItemViewOrder([]);
    expect(state()).toBe(before);
    before.recordItemLaunch('b');
    expect(state().getItemById('b')?.launchCount).toBe(1);
    expect(dirs()[0].items[0]).toBe(source.items[0]);
    state().selectItems(['b', 'c']);
    state().deleteSelectedItems();
    expect(dirs()[0].items).toEqual([source.items[0]]);
    expect(dirs()[1]).toBe(dest);
    expect(state().groups[1]).toBe(before.groups[1]);
  });
});
