import { describe, expect, it } from 'vitest';
import { applyProfileOrder, makeUniqueProfileName, normalizeProfileName, sortProfilesByOrder, type ConfigProfileMeta } from '../configProfiles';

function profile(id: string, createdAt: number, order?: number): ConfigProfileMeta {
  return { id, name: id, createdAt, updatedAt: createdAt, ...(order === undefined ? {} : { order }) };
}

describe('config profile helpers', () => {
  it('normalizes profile names without allowing multiline labels', () => {
    expect(normalizeProfileName('  Work\n  Profile  ')).toBe('Work Profile');
    expect(normalizeProfileName('')).toBe('未命名配置');
  });

  it('creates deterministic unique display names without loading profile configs', () => {
    const names = ['工作', '工作 (2)', '游戏'];
    expect(makeUniqueProfileName('工作', names)).toBe('工作 (3)');
    expect(makeUniqueProfileName('测试', names)).toBe('测试');
  });
});

describe('config profile drag ordering (v187)', () => {
  it('keeps the legacy createdAt order while no profile has an order yet', () => {
    const rows = [profile('b', 20), profile('a', 10), profile('c', 30)];
    expect(sortProfilesByOrder(rows).map((row) => row.id)).toEqual(['a', 'b', 'c']);
  });

  it('sorts by order and pushes unordered (new) profiles to the end', () => {
    const rows = [profile('new', 5), profile('second', 20, 1), profile('first', 30, 0)];
    expect(sortProfilesByOrder(rows).map((row) => row.id)).toEqual(['first', 'second', 'new']);
  });

  it('renumbers the whole list 0..n-1 in the dragged order', () => {
    const rows = [profile('a', 10, 0), profile('b', 20, 1), profile('c', 30, 2)];
    const next = applyProfileOrder(rows, ['c', 'a', 'b']);
    expect(next.map((row) => [row.id, row.order])).toEqual([['c', 0], ['a', 1], ['b', 2]]);
  });

  it('ignores unknown and duplicated ids, and appends omitted profiles', () => {
    const rows = [profile('a', 10, 0), profile('b', 20, 1), profile('c', 30, 2)];
    const next = applyProfileOrder(rows, ['b', 'b', 'ghost']);
    expect(next.map((row) => row.id)).toEqual(['b', 'a', 'c']);
    expect(next.map((row) => row.order)).toEqual([0, 1, 2]);
  });

  it('returns identical objects when the dragged order did not change', () => {
    const rows = [profile('a', 10, 0), profile('b', 20, 1)];
    const next = applyProfileOrder(rows, ['a', 'b']);
    expect(next[0]).toBe(rows[0]);
    expect(next[1]).toBe(rows[1]);
  });
});
