import { describe, expect, it } from 'vitest';
import { packCardRects, type PackCardSize } from '../gridPacking';

const card = (id: string, width: number, height: number): PackCardSize => ({ id, width, height });

describe('packCardRects 自动填充空位', () => {
  it('宽图换行后，后面的网址仍能补进第一行', () => {
    const layout = packCardRects([
      card('a', 172, 176), card('b', 172, 140), card('c', 172, 122),
      card('wide', 910, 492), card('site', 172, 122),
    ], 1100, 16);
    expect(layout.positions.site).toEqual({ x: 564, y: 0 });
    // 宽图能在第一个长标题右边放下，无需等到整行结束。
    expect(layout.positions.wide).toEqual({ x: 188, y: 156 });
    expect(layout.height).toBe(648);
  });

  it('竖图旁的小卡片会在文字框下方补位，跨列图片避开所有已占用的区域', () => {
    const layout = packCardRects([
      card('tall', 405, 477), card('text', 433, 145), card('link', 171, 124),
      card('one', 171, 124), card('two', 171, 124), card('next', 476, 312),
    ], 1050, 17);
    expect(layout.positions.one).toEqual({ x: 872, y: 141 });
    expect(layout.positions.two).toEqual({ x: 422, y: 162 });
    expect(layout.positions.next).toEqual({ x: 422, y: 303 });
    expect(layout.height).toBe(615);
  });

  it('同一行从左往右排，卡片之间留出间距', () => {
    const result = packCardRects([card('a', 100, 100), card('b', 100, 100)], 400, 10);
    expect(result.positions.a).toEqual({ x: 0, y: 0 });
    expect(result.positions.b).toEqual({ x: 110, y: 0 });
    expect(result.height).toBe(100);
  });

  it('一行放不下就换行，并且回头填上矮卡片下方的空位', () => {
    const result = packCardRects([card('a', 100, 100), card('b', 100, 140), card('c', 100, 100)], 220, 10);
    expect(result.positions.a).toEqual({ x: 0, y: 0 });
    expect(result.positions.b).toEqual({ x: 110, y: 0 });
    // a 只有 100 高、b 有 140 高：c 不硬换到整行下面，而是塞进 a 下方那块空位。
    expect(result.positions.c).toEqual({ x: 0, y: 110 });
    expect(result.height).toBe(210);
  });

  it('后面的小卡片回头填上高卡片下方 / 旁边的洞', () => {
    // 第一行：a 高 200，b 只有 100，b 下面留了一块 100 高的洞。
    const cards = [card('a', 100, 200), card('b', 100, 100), card('c', 100, 100)];
    const result = packCardRects(cards, 210, 10);
    expect(result.positions.a).toEqual({ x: 0, y: 0 });
    expect(result.positions.b).toEqual({ x: 110, y: 0 });
    // c 先看 y=0（被 a、b 占满），再看 y=110 —— 正好塞进 b 下面。
    expect(result.positions.c).toEqual({ x: 110, y: 110 });
    expect(result.height).toBe(210);
  });

  it('不会让两张卡片重叠', () => {
    const cards = [
      card('a', 120, 260),
      card('b', 90, 90),
      card('c', 140, 70),
      card('d', 80, 200),
      card('e', 100, 100),
    ];
    const result = packCardRects(cards, 300, 12);
    const placed = cards.map((entry) => ({
      id: entry.id,
      x: result.positions[entry.id].x,
      y: result.positions[entry.id].y,
      width: entry.width,
      height: entry.height,
    }));
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        const a = placed[i];
        const b = placed[j];
        const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
        expect(overlap).toBe(false);
      }
    }
  });

  it('卡片比容器还宽时按容器宽度摆，不会跑到右边看不见的地方', () => {
    const result = packCardRects([card('wide', 500, 80)], 200, 10);
    expect(result.positions.wide).toEqual({ x: 0, y: 0 });
    expect(result.overflowWidth).toBe(0);
  });

  it('空列表返回空坐标和 0 高度', () => {
    expect(packCardRects([], 400, 10)).toEqual({ positions: {}, height: 0, overflowWidth: 400 });
  });

  it('保留传入顺序，每个 id 都有坐标', () => {
    const ids = ['x1', 'x2', 'x3', 'x4', 'x5', 'x6'];
    const result = packCardRects(ids.map((id, index) => card(id, 90 + index * 10, 80 + index * 20)), 320, 8);
    expect(Object.keys(result.positions)).toEqual(ids);
  });
});

describe('large-grid fast paths', () => {
  it('places 1,000 same-sized cards in the original left-to-right order', () => {
    const cards = Array.from({ length: 1000 }, (_, i) => card('uniform' + i, 100, 80));
    const result = packCardRects(cards, 320, 10);
    for (let i = 0; i < cards.length; i++) {
      expect(result.positions[cards[i].id]).toEqual({ x: (i % 3) * 110, y: Math.floor(i / 3) * 90 });
    }
    expect(result.height).toBe(333 * 90 + 80);
    expect(result.overflowWidth).toBe(0);
  });
  it('packs a narrow column of varied full-width heights without gaps or overlap', () => {
    const cards = Array.from({ length: 300 }, (_, i) => card('column' + i, 500, 12 + (i % 7)));
    const result = packCardRects(cards, 150, 5);
    let y = 0;
    for (const c of cards) {
      expect(result.positions[c.id]).toEqual({ x: 0, y });
      y += c.height + 5;
    }
    expect(result.height).toBe(y - 5);
    expect(result.overflowWidth).toBe(0);
  });
});
