import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '../../appStore';

/**
 * v253：父目录 / 子目录支持 Shift 连选与 Ctrl 追加选。
 *
 * 关键约束：多选只是「集合」，当前显示的内容仍然由 activeGroupId / activeDirectoryId 单值决定 ——
 * 所以每个用例都同时断言 active 有没有跟着动。
 */

function currentGroup() {
  const state = useAppStore.getState();
  return state.groups.find((group) => group.id === state.activeGroupId)!;
}

/** 某个父目录下子目录的显示顺序（和侧栏 / 顶栏用的是同一套 order 升序）。 */
function orderedDirectoryIds(groupId: string): string[] {
  const group = useAppStore.getState().groups.find((entry) => entry.id === groupId)!;
  return group.directories.slice().sort((a, b) => a.order - b.order).map((directory) => directory.id);
}

/** 取 [from, to] 在数组里的连续切片 —— 默认配置里本来就有好几个组/目录，不能写死期望值。 */
function sliceBetween(list: string[], from: string, to: string): string[] {
  const a = list.indexOf(from);
  const b = list.indexOf(to);
  const [start, end] = a <= b ? [a, b] : [b, a];
  return list.slice(start, end + 1);
}

describe('导航多选 · 子目录', () => {
  beforeEach(() => {
    useAppStore.getState().resetAll();
  });

  it('普通点是单选收敛：集合只剩这一项，active 跟着走', () => {
    const group = currentGroup();
    const first = group.directories.slice().sort((a, b) => a.order - b.order)[0].id;
    const second = useAppStore.getState().addDirectory(group.id, '第二页');

    useAppStore.getState().setActiveDirectory(first);
    expect(useAppStore.getState().selectedDirectoryIds).toEqual([first]);

    useAppStore.getState().setActiveDirectory(second);
    expect(useAppStore.getState().selectedDirectoryIds).toEqual([second]);
    expect(useAppStore.getState().activeDirectoryId).toBe(second);
  });

  it('Ctrl 点：未选中的追加进来，已选中的摘出去', () => {
    const group = currentGroup();
    const first = group.directories[0].id;
    const second = useAppStore.getState().addDirectory(group.id, '第二页');
    const third = useAppStore.getState().addDirectory(group.id, '第三页');

    useAppStore.getState().selectDirectory(first, 'single');
    useAppStore.getState().selectDirectory(second, 'toggle');
    useAppStore.getState().selectDirectory(third, 'toggle');
    expect(useAppStore.getState().selectedDirectoryIds).toEqual([first, second, third]);
    // Ctrl 点会移动焦点
    expect(useAppStore.getState().activeDirectoryId).toBe(third);

    useAppStore.getState().selectDirectory(second, 'toggle');
    expect(useAppStore.getState().selectedDirectoryIds).toEqual([first, third]);
    // 摘掉已选项不动当前显示
    expect(useAppStore.getState().activeDirectoryId).toBe(third);
  });

  it('Ctrl 把最后一项也摘掉时保留一项，导航不会「没有当前目录」', () => {
    const group = currentGroup();
    const first = group.directories[0].id;
    useAppStore.getState().selectDirectory(first, 'single');
    useAppStore.getState().selectDirectory(first, 'toggle');
    expect(useAppStore.getState().selectedDirectoryIds).toEqual([first]);
    expect(useAppStore.getState().activeDirectoryId).toBe(first);
  });

  it('Shift 连选：取起点到终点之间的所有子目录（按显示顺序，含两端）', () => {
    const group = currentGroup();
    const first = group.directories.slice().sort((a, b) => a.order - b.order)[0].id;
    const second = useAppStore.getState().addDirectory(group.id, '第二页');
    const third = useAppStore.getState().addDirectory(group.id, '第三页');
    const fourth = useAppStore.getState().addDirectory(group.id, '第四页');

    const order = orderedDirectoryIds(group.id);
    useAppStore.getState().selectDirectory(third, 'single');
    useAppStore.getState().selectDirectory(first, 'range');
    expect(useAppStore.getState().selectedDirectoryIds).toEqual(sliceBetween(order, first, third));
    expect(useAppStore.getState().activeDirectoryId).toBe(first);

    // 再 Shift 点第四项：起点恒是「上一次非 Shift 点的那项」（third），跟资源管理器一致 ——
    // 所以这一下是把范围重新从 third 量到 fourth，而不是把 first..third 加上 fourth。
    useAppStore.getState().selectDirectory(fourth, 'range');
    expect(useAppStore.getState().selectedDirectoryIds).toEqual(sliceBetween(order, third, fourth));
    expect(useAppStore.getState().activeDirectoryId).toBe(fourth);
  });

  it('Shift 起点在另一个父目录时退化成普通点', () => {
    const group = currentGroup();
    const otherGroupId = useAppStore.getState().groups.find((entry) => entry.id !== group.id)?.id
      ?? (useAppStore.getState().addGroup('另一组'), useAppStore.getState().activeGroupId);
    const otherDirectoryId = useAppStore.getState().addDirectory(otherGroupId, '别处');
    const hereId = group.directories[0].id;

    useAppStore.getState().selectDirectory(otherDirectoryId, 'single');
    useAppStore.getState().selectDirectory(hereId, 'range');
    expect(useAppStore.getState().selectedDirectoryIds).toEqual([hereId]);
    expect(useAppStore.getState().activeGroupId).toBe(group.id);
  });

  it('删掉多选里的目录后集合自动收敛，不留死 id', () => {
    const group = currentGroup();
    const first = group.directories[0].id;
    const second = useAppStore.getState().addDirectory(group.id, '第二页');

    useAppStore.getState().selectDirectory(first, 'single');
    useAppStore.getState().selectDirectory(second, 'toggle');
    expect(useAppStore.getState().selectedDirectoryIds).toEqual([first, second]);

    useAppStore.getState().deleteDirectory(second);
    expect(useAppStore.getState().selectedDirectoryIds).toEqual([first]);
  });
});

describe('导航多选 · 父目录', () => {
  beforeEach(() => {
    useAppStore.getState().resetAll();
  });

  it('Ctrl 追加两个父目录，active 跟到最后点的那个', () => {
    const base = useAppStore.getState().groups[0].id;
    useAppStore.getState().addGroup('第二组');
    const second = useAppStore.getState().groups[1].id;

    useAppStore.getState().selectGroup(base, 'single');
    useAppStore.getState().selectGroup(second, 'toggle');
    expect(useAppStore.getState().selectedGroupIds).toEqual([base, second]);
    expect(useAppStore.getState().activeGroupId).toBe(second);
    // 切组时子目录集合跟着换成新组的第一个目录
    expect(useAppStore.getState().selectedDirectoryIds).toHaveLength(1);
  });

  it('Shift 连选跨三个父目录，子目录只保留当前组的第一个', () => {
    const ids = [useAppStore.getState().groups[0].id];
    useAppStore.getState().addGroup('第二组');
    useAppStore.getState().addGroup('第三组');
    ids.push(...useAppStore.getState().groups.slice(1).map((group) => group.id));

    const order = useAppStore.getState().groups.map((group) => group.id);
    useAppStore.getState().selectGroup(ids[0], 'single');
    useAppStore.getState().selectGroup(ids[2], 'range');
    expect(useAppStore.getState().selectedGroupIds).toEqual(sliceBetween(order, ids[0], ids[2]));
    expect(useAppStore.getState().selectedGroupIds.length).toBeGreaterThanOrEqual(3);
    expect(useAppStore.getState().activeGroupId).toBe(ids[2]);
    expect(useAppStore.getState().selectedDirectoryIds).toHaveLength(1);
  });

  it('程序切换（搜索跳转、新建目录）会把导航多选收回单项', () => {
    const ids = [useAppStore.getState().groups[0].id];
    useAppStore.getState().addGroup('第二组');
    ids.push(useAppStore.getState().groups[1].id);

    useAppStore.getState().selectGroup(ids[0], 'single');
    useAppStore.getState().selectGroup(ids[1], 'toggle');
    expect(useAppStore.getState().selectedGroupIds).toHaveLength(2);

    useAppStore.getState().setActiveGroup(ids[0]);
    expect(useAppStore.getState().selectedGroupIds).toEqual([ids[0]]);
    expect(useAppStore.getState().selectedDirectoryIds).toHaveLength(1);
  });

  it('clearNavSelection 把集合收回当前 active', () => {
    const ids = [useAppStore.getState().groups[0].id];
    useAppStore.getState().addGroup('第二组');
    ids.push(useAppStore.getState().groups[1].id);
    useAppStore.getState().selectGroup(ids[1], 'single');
    useAppStore.getState().selectGroup(ids[0], 'toggle');

    useAppStore.getState().clearNavSelection();
    expect(useAppStore.getState().selectedGroupIds).toEqual([useAppStore.getState().activeGroupId]);
    expect(useAppStore.getState().selectedDirectoryIds).toEqual([useAppStore.getState().activeDirectoryId]);
    expect(useAppStore.getState().navSelectionAnchor).toBeNull();
  });
});


describe('导航多选 · 纯函数边界', () => {
  it('anchor 编码 / 解码对称，非法值一律当没有起点', async () => {
    const { navAnchorKey, parseNavAnchor } = await import('../../../lib/navSelection');
    expect(parseNavAnchor(navAnchorKey('group', 'g1'))).toEqual({ kind: 'group', id: 'g1' });
    expect(parseNavAnchor(navAnchorKey('directory', 'd1'))).toEqual({ kind: 'directory', id: 'd1' });
    expect(parseNavAnchor(null)).toBeNull();
    expect(parseNavAnchor('')).toBeNull();
    expect(parseNavAnchor('x:1')).toBeNull();
    expect(parseNavAnchor('d:')).toBeNull();
    expect(parseNavAnchor('nocolon')).toBeNull();
  });

  it('rangeIds 在端点不在列表里时返回空，让调用方退化成普通点', async () => {
    const { rangeIds } = await import('../../../lib/navSelection');
    expect(rangeIds(['a', 'b', 'c'], 'a', 'c')).toEqual(['a', 'b', 'c']);
    expect(rangeIds(['a', 'b', 'c'], 'c', 'a')).toEqual(['a', 'b', 'c']);
    expect(rangeIds(['a', 'b', 'c'], 'a', 'zzz')).toEqual([]);
    expect(rangeIds(['a', 'b', 'c'], 'a', 'a')).toEqual(['a']);
  });

  it('toggleId 追加到末尾、摘除保持其余顺序', async () => {
    const { toggleId } = await import('../../../lib/navSelection');
    expect(toggleId(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleId(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });
});
