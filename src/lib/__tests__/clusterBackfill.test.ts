import { describe, expect, it } from 'vitest';
import { findClusterBackfills } from '../clusterBackfill';

const card = (id: string, width: number, height: number, cluster: string | undefined = 'blue') =>
  ({ id, width, height, cluster });
const firstRow = [card('a', 118, 138), card('b', 118, 127), card('image', 685, 328)];

describe('同色组合内补位', () => {
  it('两张新卡填进大图左侧，外框与下一行保持原位', () => {
    const result = findClusterBackfills([...firstRow, card('d', 118, 127), card('e', 118, 127), card('f', 118, 127)], 960, 16);
    expect([...result]).toEqual([['d', { left: 0, top: 154 }], ['e', { left: 134, top: 143 }]]);
  });

  it('宽卡可跨两个空位，按两列中较高的卡片留足间距', () => {
    expect(findClusterBackfills([...firstRow, card('wide', 252, 174)], 960, 16).get('wide')).toEqual({ left: 0, top: 154 });
  });

  it('较大成员放不下时换行，后续小成员仍可使用先前的空位', () => {
    const cards = [...firstRow, card('oversize', 400, 200), card('small', 118, 127)];
    expect([...findClusterBackfills(cards, 960, 16).keys()]).toEqual(['small']);
  });

  it('窄屏换行、异色及非组合卡片均不会借用原组的空位', () => {
    expect(findClusterBackfills([...firstRow, card('new', 118, 127)], 900, 16).size).toBe(0);
    for (const cluster of ['red', '']) {
      expect(findClusterBackfills([...firstRow, card('other', 118, 127, cluster), card('new', 118, 127)], 960, 16).size).toBe(0);
    }
  });
});
