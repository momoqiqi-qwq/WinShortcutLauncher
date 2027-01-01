import { describe, expect, it } from 'vitest';
import { gridNeighbor, gridReadingOrder } from '../gridNavigation';
import { packCardRects } from '../gridPacking';

describe('混排网格的选择与导航', () => {
  const sizes = [
    { id: 'a', width: 172, height: 124 },
    { id: 'b', width: 172, height: 124 },
    { id: 'c', width: 172, height: 124 },
    { id: 'wide', width: 910, height: 492 },
    { id: 'site', width: 172, height: 124 },
  ];
  const ids = sizes.map(card => card.id);
  const { positions } = packCardRects(sizes, 1100, 16);
  const cards = sizes.map(card => ({ ...card, ...positions[card.id] }));

  it('上移的网址先于大图进入连选范围，不改动原始排序', () => {
    expect(gridReadingOrder(ids, positions)).toEqual(['a', 'b', 'c', 'site', 'wide']);
    expect(ids).toEqual(['a', 'b', 'c', 'wide', 'site']);
    expect(gridReadingOrder(['a', 'new'], positions)).toEqual(['a', 'new']);
  });

  it('按方向找相邻卡片，到达边缘不跳到另一行', () => {
    expect(gridNeighbor(cards, 'c', 'ArrowRight')).toBe('site');
    expect(gridNeighbor(cards, 'site', 'ArrowDown')).toBe('wide');
    expect(gridNeighbor(cards, 'wide', 'ArrowUp')).toBe('c');
    expect(gridNeighbor(cards, 'wide', 'ArrowLeft')).toBe('wide');
    expect(gridNeighbor(cards, 'site', 'ArrowRight')).toBe('site');
  });

  it('一旁的高图覆盖两行时，向下仍沿原列移动', () => {
    const mixed = [
      { id: 'tall', x: 0, y: 0, width: 405, height: 477 },
      { id: 'link', x: 872, y: 0, width: 171, height: 124 },
      { id: 'one', x: 872, y: 141, width: 171, height: 124 },
      { id: 'two', x: 422, y: 162, width: 171, height: 124 },
    ];
    expect(gridNeighbor(mixed, 'link', 'ArrowDown')).toBe('one');
    expect(gridNeighbor(mixed, 'one', 'ArrowLeft')).toBe('two');
    expect(gridNeighbor(mixed, 'two', 'ArrowLeft')).toBe('tall');
  });
});
