import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '../../appStore';

/**
 * v254：内容区的项目卡片支持 Shift 连选与 Ctrl 追加选。
 *
 * 和目录那套（navMultiSelect.test.ts）是同一组键位与同一条 rangeIds 规则：
 * 起点恒为「上一次非 Shift 点击的那张卡」，连按 Shift 是以同一个起点重新量范围，
 * 起点不在当前显示顺序里就退化成单点。
 */

const ORDER = ['a', 'b', 'c', 'd', 'e'];

function state() {
  return useAppStore.getState();
}

describe('项目多选 · Shift / Ctrl', () => {
  beforeEach(() => {
    useAppStore.getState().resetAll();
  });

  it('普通点是单选收敛，并记下连选起点', () => {
    state().selectItem('b', false);
    expect(state().selectedItemIds).toEqual(['b']);
    expect(state().itemSelectionAnchor).toBe('b');

    state().selectItem('d', false);
    expect(state().selectedItemIds).toEqual(['d']);
    expect(state().itemSelectionAnchor).toBe('d');
  });

  it('Ctrl 点：未选中的追加进来，已选中的摘出去', () => {
    state().selectItem('a', false);
    state().selectItem('b', true);
    state().selectItem('c', true);
    expect(state().selectedItemIds).toEqual(['a', 'b', 'c']);

    state().selectItem('b', true);
    expect(state().selectedItemIds).toEqual(['a', 'c']);
    // Ctrl 也会挪动起点，下一次 Shift 从最后点的这张量。
    expect(state().itemSelectionAnchor).toBe('b');
  });

  it('Shift 连选：按显示顺序取两端之间的一整段', () => {
    state().setItemViewOrder(ORDER);
    state().selectItem('b', false);
    state().selectItemRange('d');
    expect(state().selectedItemIds).toEqual(['b', 'c', 'd']);
    // 起点不动，还是 b。
    expect(state().itemSelectionAnchor).toBe('b');
  });

  it('连按 Shift 不越加越多：每次都从同一个起点重新量', () => {
    state().setItemViewOrder(ORDER);
    state().selectItem('b', false);

    state().selectItemRange('d');
    expect(state().selectedItemIds).toEqual(['b', 'c', 'd']);

    state().selectItemRange('e');
    expect(state().selectedItemIds).toEqual(['b', 'c', 'd', 'e']);

    // 往回缩也是从 b 开始量，而不是从 e。
    state().selectItemRange('c');
    expect(state().selectedItemIds).toEqual(['b', 'c']);
  });

  it('反向连选（从下往上）同样成立', () => {
    state().setItemViewOrder(ORDER);
    state().selectItem('d', false);
    state().selectItemRange('b');
    expect(state().selectedItemIds).toEqual(['b', 'c', 'd']);
    expect(state().itemSelectionAnchor).toBe('d');
  });

  it('起点不在当前显示顺序里（换了目录 / 改了搜索词）就退化成单点', () => {
    state().setItemViewOrder(ORDER);
    state().selectItem('a', false);

    state().setItemViewOrder(['x', 'y', 'z']);
    state().selectItemRange('y');

    expect(state().selectedItemIds).toEqual(['y']);
    expect(state().itemSelectionAnchor).toBe('y');
  });

  it('没有起点时 Shift 也退化成单点', () => {
    state().setItemViewOrder(ORDER);
    state().selectItemRange('c');
    expect(state().selectedItemIds).toEqual(['c']);
    expect(state().itemSelectionAnchor).toBe('c');
  });

  it('普通单击只清选择、仍留起点，下一次 Shift 还能连选', () => {
    state().setItemViewOrder(ORDER);
    // 卡片普通点击走的是 clearSelection + setItemSelectionAnchor。
    state().clearSelection();
    state().setItemSelectionAnchor('b');
    expect(state().selectedItemIds).toEqual([]);

    state().selectItemRange('d');
    expect(state().selectedItemIds).toEqual(['b', 'c', 'd']);
  });

  it('clearSelection / finishMultiSelect 把起点一起清掉', () => {
    state().selectItem('b', false);
    state().clearSelection();
    expect(state().itemSelectionAnchor).toBeNull();

    state().selectItem('c', false);
    state().finishMultiSelect();
    expect(state().itemSelectionAnchor).toBeNull();
    expect(state().selectedItemIds).toEqual([]);
  });

  it('显示顺序没变就不换引用，避免多余的订阅通知', () => {
    state().setItemViewOrder(ORDER);
    const first = state().itemViewOrder;
    state().setItemViewOrder(['a', 'b', 'c', 'd', 'e']);
    expect(state().itemViewOrder).toBe(first);

    state().setItemViewOrder(['a', 'c']);
    expect(state().itemViewOrder).toEqual(['a', 'c']);
  });
});
