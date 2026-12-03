import { describe, expect, it } from 'vitest';
import {
  clampClusterSegmentsToWidth,
  clampGroupSize,
  clampGroupTint,
  isHexColor,
  mergeColumnClusterSegments,
  moveClusterBlock,
  resolveClusterDropTarget,
  resolveColorFrameClusters,
  resolveColorFrameColors,
  tintColor,
} from '../colorFrames';

const AMBER = '#f59e0b';
const EMERALD = '#10b981';
const SKY = '#0ea5e9';
const PINK = '#ec4899';

describe('color frame blending', () => {
  it('accepts only well formed hex colors', () => {
    expect(isHexColor('#abc')).toBe(true);
    expect(isHexColor('#abcd')).toBe(true);
    expect(isHexColor('#aabbcc')).toBe(true);
    expect(isHexColor('#AABBCC88')).toBe(true);
    expect(isHexColor(' #aabbcc ')).toBe(true);
    expect(isHexColor('javascript:bad')).toBe(false);
    expect(isHexColor('#ab')).toBe(false);
    expect(isHexColor('var(--accent)')).toBe(false);
    expect(isHexColor(undefined)).toBe(false);
  });

  it('tints a color toward white while keeping its alpha', () => {
    expect(tintColor(AMBER, 0)).toBe(AMBER);
    expect(tintColor(AMBER, 0.22)).toBe('#f7b341');
    expect(tintColor('#8b5cf680', 0.5)).toBe('#c5aefb80');
    // 非法色值原样返回，绝不抛出或产生垃圾字符串。
    expect(tintColor('javascript:bad', 0.5)).toBe('javascript:bad');
  });

  it('clamps the group size and tint to their documented ranges', () => {
    expect(clampGroupSize(1)).toBe(2);
    expect(clampGroupSize(9)).toBe(6);
    expect(clampGroupSize(3.4)).toBe(3);
    expect(clampGroupSize(Number.NaN)).toBe(3);
    expect(clampGroupTint(-1)).toBe(0);
    expect(clampGroupTint(9)).toBe(0.6);
    expect(clampGroupTint(Number.NaN)).toBe(0.22);
  });

  it('passes every color through untouched in independent mode', () => {
    const colors = resolveColorFrameColors(
      [
        { id: 'a', color: AMBER },
        { id: 'b' },
        { id: 'c', color: SKY },
      ],
      { blend: 'independent', groupSize: 3, groupTint: 0.22 },
    );
    expect(colors).toEqual({ a: AMBER, c: SKY });
  });

  it('shares one base color family inside each adjacent group', () => {
    const colors = resolveColorFrameColors(
      [
        { id: 'a', color: AMBER },
        { id: 'b', color: EMERALD },
        { id: 'c', color: SKY },
        { id: 'd', color: PINK },
      ],
      { blend: 'adjacent', groupSize: 3, groupTint: 0.22 },
    );
    // 第一组三个共用琥珀基色，逐格变浅；第四个自成一组，用自己的颜色。
    expect(colors.a).toBe(AMBER);
    expect(colors.b).toBe('#f7b341');
    expect(colors.c).toBe('#f9c976');
    expect(colors.d).toBe(PINK);
  });

  it('uses the first colored member as the base and never invents colors', () => {
    const colors = resolveColorFrameColors(
      [
        { id: 'plain-1' },
        { id: 'colored', color: EMERALD },
        { id: 'plain-2' },
        { id: 'plain-3' },
      ],
      { blend: 'adjacent', groupSize: 3, groupTint: 0.3 },
    );
    expect(colors.colored).toBe(EMERALD);
    // 组内没有上色的项保持跟随主题，不会被基色染上。
    expect(Object.keys(colors)).toEqual(['colored']);
  });

  it('makes a group a single flat block when the tint is zero', () => {
    const colors = resolveColorFrameColors(
      [
        { id: 'a', color: AMBER },
        { id: 'b', color: EMERALD },
        { id: 'c', color: SKY },
      ],
      { blend: 'adjacent', groupSize: 4, groupTint: 0 },
    );
    expect(colors).toEqual({ a: AMBER, b: AMBER, c: AMBER });
  });

  it('starts a new group on every size boundary', () => {
    const colors = resolveColorFrameColors(
      [
        { id: 'a', color: AMBER },
        { id: 'b', color: EMERALD },
        { id: 'c', color: SKY },
        { id: 'd', color: PINK },
      ],
      { blend: 'adjacent', groupSize: 2, groupTint: 0 },
    );
    expect(colors).toEqual({ a: AMBER, b: AMBER, c: SKY, d: SKY });
  });

  it('caps how light the deepest member of a group can get', () => {
    const colors = resolveColorFrameColors(
      Array.from({ length: 6 }, (_, index) => ({ id: `i${index}`, color: AMBER })),
      { blend: 'adjacent', groupSize: 6, groupTint: 0.6 },
    );
    for (const value of Object.values(colors)) expect(isHexColor(value)).toBe(true);
    // 累计落差被压在 80% 以内，所以最后一格不会糊成纯白。
    expect(colors.i5).toBe(tintColor(AMBER, 0.8));
    expect(colors.i5).not.toBe('#ffffff');
  });

  it('returns an empty map for an empty list', () => {
    expect(resolveColorFrameColors([], { blend: 'adjacent', groupSize: 3, groupTint: 0.22 })).toEqual({});
  });
});

// v156: 同色相邻成组框的分组规则（与顶部父目录的成组框同一套）。
describe('color frame clusters', () => {
  it('groups adjacent items that share the same color', () => {
    expect(
      resolveColorFrameClusters([
        { id: 'a', color: AMBER },
        { id: 'b', color: AMBER },
        { id: 'c', color: SKY },
      ]),
    ).toEqual([{ id: 'cluster-a', color: AMBER, itemIds: ['a', 'b'] }]);
  });

  it('compares colors case-insensitively but keeps the first spelling', () => {
    expect(
      resolveColorFrameClusters([
        { id: 'a', color: '#F59E0B' },
        { id: 'b', color: '#f59e0b' },
      ]),
    ).toEqual([{ id: 'cluster-a', color: '#F59E0B', itemIds: ['a', 'b'] }]);
  });

  it('never groups a single colored item or uncolored neighbours', () => {
    expect(resolveColorFrameClusters([{ id: 'a', color: AMBER }])).toEqual([]);
    expect(resolveColorFrameClusters([{ id: 'a' }, { id: 'b' }])).toEqual([]);
  });

  it('breaks a run when a different color sits in between', () => {
    expect(
      resolveColorFrameClusters([
        { id: 'a', color: AMBER },
        { id: 'b', color: AMBER },
        { id: 'c', color: SKY },
        { id: 'd', color: AMBER },
        { id: 'e', color: AMBER },
      ]).map((cluster) => cluster.itemIds),
    ).toEqual([['a', 'b'], ['d', 'e']]);
  });

  it('returns nothing for an empty list', () => {
    expect(resolveColorFrameClusters([])).toEqual([]);
  });
});

describe('moving a whole cluster block', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];

  it('inserts the block before the target while keeping its own order', () => {
    expect(moveClusterBlock(ids, ['d', 'e'], 'a', true)).toEqual(['d', 'e', 'a', 'b', 'c']);
    expect(moveClusterBlock(ids, ['a', 'b'], 'd', true)).toEqual(['c', 'a', 'b', 'd', 'e']);
  });

  it('inserts the block after the target', () => {
    expect(moveClusterBlock(ids, ['a', 'b'], 'c', false)).toEqual(['c', 'a', 'b', 'd', 'e']);
    expect(moveClusterBlock(ids, ['d', 'e'], 'c', false)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('keeps the full list and never loses or duplicates an id', () => {
    const next = moveClusterBlock(ids, ['b', 'c'], 'e', false);
    expect(next).toHaveLength(ids.length);
    expect([...next].sort()).toEqual([...ids].sort());
  });

  it('ignores a target inside the block or missing from the list', () => {
    expect(moveClusterBlock(ids, ['a', 'b'], 'b', true)).toBe(ids);
    expect(moveClusterBlock(ids, ['a', 'b'], 'zzz', true)).toBe(ids);
  });

  it('ignores a block that is not a real group', () => {
    expect(moveClusterBlock(ids, ['a'], 'c', true)).toBe(ids);
    expect(moveClusterBlock(ids, [], 'c', true)).toBe(ids);
  });
});

// v259: 单列布局里「每个成员各套一圈框」的修复 —— 同一列纵向叠着的段并成一个框。
describe('merging stacked segments into one column frame', () => {
  const stacked = [
    { left: 0, top: 0, width: 200, height: 40 },
    { left: 0, top: 48, width: 200, height: 40 },
    { left: 0, top: 96, width: 200, height: 40 },
  ];

  it('turns a vertical run into a single tall frame', () => {
    expect(mergeColumnClusterSegments(stacked)).toEqual([{ left: 0, top: 0, width: 200, height: 136 }]);
  });

  it('keeps a single segment untouched', () => {
    expect(mergeColumnClusterSegments([stacked[0]])).toEqual([stacked[0]]);
    expect(mergeColumnClusterSegments([])).toEqual([]);
  });

  it('keeps wrapped rows apart when the row widths differ', () => {
    const wrapped = [
      { left: 0, top: 0, width: 260, height: 40 },
      { left: 0, top: 48, width: 130, height: 40 },
    ];
    expect(mergeColumnClusterSegments(wrapped)).toEqual(wrapped);
  });

  it('still merges whole rows of a multi column grid', () => {
    const rows = [
      { left: 0, top: 0, width: 260, height: 40 },
      { left: 0, top: 48, width: 260, height: 40 },
    ];
    expect(mergeColumnClusterSegments(rows)).toEqual([{ left: 0, top: 0, width: 260, height: 88 }]);
  });

  it('tolerates sub pixel rounding and sorts by vertical position', () => {
    expect(
      mergeColumnClusterSegments([
        { left: 0.4, top: 96, width: 200.6, height: 40 },
        { left: 0, top: 0, width: 200, height: 40 },
      ]),
    ).toEqual([{ left: 0, top: 0, width: 201, height: 136 }]);
  });

  it('does not mutate the measured segments', () => {
    const input = [...stacked].reverse();
    const snapshot = JSON.parse(JSON.stringify(input));
    mergeColumnClusterSegments(input);
    expect(input).toEqual(snapshot);
  });
});

// v260: pad 外扩出来的右边界越过了容器的 padding box（侧栏就是 clientWidth + 1），
// 描边被 overflow 裁掉，右边看着「没有边」。只收紧右边界。
describe('clamping frame segments to the visible width', () => {
  it('trims the edge that overhangs the padding box', () => {
    expect(clampClusterSegmentsToWidth([{ left: 0, top: 0, width: 202, height: 136 }], 201)).toEqual([
      { left: 0, top: 0, width: 201, height: 136 },
    ]);
  });

  it('leaves segments that already fit untouched', () => {
    const inside = { left: 4, top: 8, width: 150, height: 60 };
    expect(clampClusterSegmentsToWidth([inside], 201)).toEqual([inside]);
  });

  it('keeps left, top and height intact', () => {
    const [segment] = clampClusterSegmentsToWidth([{ left: 6, top: 12, width: 210, height: 90 }], 200);
    expect(segment).toEqual({ left: 6, top: 12, width: 194, height: 90 });
  });

  it('ignores a missing or unusable limit', () => {
    const segments = [{ left: 0, top: 0, width: 202, height: 40 }];
    expect(clampClusterSegmentsToWidth(segments, 0)).toEqual(segments);
    expect(clampClusterSegmentsToWidth(segments, -5)).toEqual(segments);
    expect(clampClusterSegmentsToWidth(segments, Number.NaN)).toEqual(segments);
    expect(clampClusterSegmentsToWidth(segments, Number.POSITIVE_INFINITY)).toEqual(segments);
  });

  it('does not mutate the input segments', () => {
    const input = [{ left: 0, top: 0, width: 202, height: 40 }];
    const snapshot = JSON.parse(JSON.stringify(input));
    clampClusterSegmentsToWidth(input, 201);
    expect(input).toEqual(snapshot);
  });
});

describe('cluster drag target from the original layout', () => {
  const row = ['a', 'b', 'c', 'd'].map((id, index) => ({ id, left: index * 110, top: 0, width: 100, height: 80 }));

  it('inserts on either side of a card and in gaps', () => {
    expect(resolveClusterDropTarget(row, ['a', 'b'], 225, 40)).toEqual({ id: 'c', before: true });
    expect(resolveClusterDropTarget(row, ['a', 'b'], 300, 40)).toEqual({ id: 'c', before: false });
    expect(resolveClusterDropTarget(row, ['a', 'b'], 325, 40)).toEqual({ id: 'c', before: false });
  });

  it('restores the original order over the source group', () => {
    expect(resolveClusterDropTarget(row, ['a', 'b'], 150, 40)).toBeNull();
    expect(resolveClusterDropTarget(row.slice(0, 2), ['a', 'b'], 300, 40)).toBeNull();
    expect(resolveClusterDropTarget([], ['a', 'b'], 0, 0)).toBeNull();
  });

  it('uses vertical halves in a single column regardless of horizontal position', () => {
    const column = row.map((rect, index) => ({ ...rect, left: 0, top: index * 90 }));
    expect(resolveClusterDropTarget(column, ['a', 'b'], 90, 185)).toEqual({ id: 'c', before: true });
    expect(resolveClusterDropTarget(column, ['a', 'b'], 10, 255)).toEqual({ id: 'c', before: false });
  });

  it('supports wrapped rows and unequal card sizes', () => {
    const wrapped = [...row.slice(0, 2), { id: 'c', left: 0, top: 100, width: 180, height: 150 }];
    expect(resolveClusterDropTarget(wrapped, ['a', 'b'], 10, 110)).toEqual({ id: 'c', before: true });
    expect(resolveClusterDropTarget(wrapped, ['a', 'b'], 170, 200)).toEqual({ id: 'c', before: false });
    expect(resolveClusterDropTarget(wrapped, ['a', 'b'], 40, 260)).toEqual({ id: 'c', before: false });
  });
});
