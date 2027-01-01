import { describe, expect, it } from 'vitest';
import { searchPaletteEntries, scorePaletteEntry, type PaletteEntry } from '../commandPalette';
import { DEFAULT_GLOBAL_SEARCH_SETTINGS } from '../../utils/v16Types';

function generate() {
  const names = ['app Test', '苹果', 'app New', 'app Test', '应用', 'app old', '索引'];
  return Array.from({ length: 520 }, (_, index): PaletteEntry => ({
    id: 'entry' + index, kind: 'item', title: names[index % names.length],
    subtitle: 'folder', detail: 'sample/path/' + (index % 9), keywords: ['app', '工具'],
    favorite: index % 3 === 0, usageKey: 'entry' + index,
  }));
}
describe('bounded global search ranking', () => {
  it('matches the prior stable full-sort result at and below the limit', () => {
    const entries = generate();
    for (const query of ['', 'a', 'app', 'pingguo', '工具', 'no-match']) {
      for (const maxResults of [0, 1, 7, 80, 300, 1000, -1]) {
        const settings = { ...DEFAULT_GLOBAL_SEARCH_SETTINGS, maxResults, preferRecent: false };
        const expected = entries
          .map(entry => ({ ...entry, score: scorePaletteEntry(entry, query, settings) }))
          .filter(entry => entry.score > 0)
          .sort((l, r) => r.score - l.score || Number(Boolean(r.favorite)) - Number(Boolean(l.favorite))
            || String(l.title ?? '').localeCompare(String(r.title ?? ''), 'zh-Hans-CN'))
          .slice(0, settings.maxResults);
        expect(searchPaletteEntries(entries, query, settings, {})).toEqual(expected);
      }
    }
  });
});
