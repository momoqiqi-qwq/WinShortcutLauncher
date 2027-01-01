import { PINYIN_SYLLABLE_DATA, PINYIN_TABLE_END, PINYIN_TABLE_START } from './pinyinSyllables';

export type SearchTextMatch = 'exact' | 'prefix' | 'contains' | null;

const SEARCH_CACHE_LIMIT = 12000;
const normalizedCache = new Map<string, string>();
type Pinyin = { full: string; initials: string };
const pinyinCache = new Map<string, Pinyin>();
const overridesByFirst = new Map<string, typeof PHRASE_OVERRIDES>();
let syllableTable: string[] | undefined;

// Common polyphonic phrases where character-by-character transliteration is often wrong.
// Keep this list deliberately small: arbitrary names still fall back to the generated ICU table.
const PHRASE_OVERRIDES: ReadonlyArray<readonly [string, string, string]> = [
  ['命令面板', 'minglingmianban', 'mmlb'], // Preserve the v109 command-palette alias.
  ['重庆', 'chongqing', 'cq'],
  ['重复', 'chongfu', 'cf'],
  ['重新', 'chongxin', 'cx'],
  ['重启', 'chongqi', 'cq'],
  ['银行', 'yinhang', 'yh'],
  ['行业', 'hangye', 'hy'],
  ['行号', 'hanghao', 'hh'],
  ['音乐', 'yinyue', 'yy'],
  ['乐器', 'yueqi', 'yq'],
  ['长沙', 'changsha', 'cs'],
  ['长安', 'changan', 'ca'],
  ['长城', 'changcheng', 'cc'],
];

for (const override of PHRASE_OVERRIDES) {
  const first = override[0][0];
  overridesByFirst.set(first, [...(overridesByFirst.get(first) ?? []), override]);
}

function cacheValue<T>(cache: Map<string, T>, key: string, value: T) {
  cache.set(key, value);
  if (cache.size <= SEARCH_CACHE_LIMIT) return value;
  let remaining = Math.ceil(SEARCH_CACHE_LIMIT * 0.2);
  for (const oldest of cache.keys()) {
    cache.delete(oldest);
    remaining -= 1;
    if (remaining <= 0) break;
  }
  return value;
}

function getSyllableTable() {
  syllableTable ??= PINYIN_SYLLABLE_DATA.split('|');
  return syllableTable;
}

function pinyinForHan(char: string) {
  const codePoint = char.codePointAt(0) ?? 0;
  if (codePoint < PINYIN_TABLE_START || codePoint >= PINYIN_TABLE_END) return '';
  return getSyllableTable()[codePoint - PINYIN_TABLE_START] ?? '';
}

function readPhraseOverride(value: string, index: number) {
  return overridesByFirst.get(value[index])?.find(([word]) => value.startsWith(word, index));
}

export function normalizeSearchText(value: unknown) {
  const text = typeof value === 'string' ? value : String(value ?? '');
  const cached = normalizedCache.get(text);
  if (cached !== undefined) return cached;
  return cacheValue(
    normalizedCache,
    text,
    /^[\x00-\x7f]*$/.test(text)
      ? text.toLowerCase().replace(/[^a-z0-9]+/g, '')
      : text.toLocaleLowerCase('zh-CN').replace(/[^\p{L}\p{N}]+/gu, ''),
  );
}

export function getPinyin(value: string): Readonly<Pinyin> {
  const cached = pinyinCache.get(value);
  if (cached !== undefined) return cached;
  if (/^[\x00-\x7f]*$/.test(value)) {
    const full = normalizeSearchText(value);
    return cacheValue(pinyinCache, value, { full, initials: full });
  }
  let full = '';
  let initials = '';
  for (let index = 0; index < value.length;) {
    const override = readPhraseOverride(value, index);
    if (override) {
      full += override[1];
      initials += override[2];
      index += override[0].length;
      continue;
    }
    const codePoint = value.codePointAt(index);
    if (codePoint === undefined) break;
    const char = String.fromCodePoint(codePoint);
    const syllable = /[a-z0-9]/i.test(char) ? char.toLowerCase() : /\p{Script=Han}/u.test(char) ? pinyinForHan(char) : '';
    full += syllable;
    initials += syllable.charAt(0);
    index += char.length;
  }
  return cacheValue(pinyinCache, value, { full, initials });
}

export function toFullPinyin(value: string) {
  return getPinyin(value).full;
}

export function toPinyinInitials(value: string) {
  return getPinyin(value).initials;
}

export function getSearchTextVariants(value: unknown, aliases: readonly string[] = []) {
  const text = typeof value === 'string' ? value : String(value ?? '');
  return Array.from(new Set([
    normalizeSearchText(text),
    toFullPinyin(text),
    toPinyinInitials(text),
    ...aliases.map((alias) => normalizeSearchText(alias)),
  ].filter(Boolean)));
}

export function matchSearchText(value: unknown, query: string, aliases: readonly string[] = []): SearchTextMatch {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return null;
  let best: SearchTextMatch = null;
  for (const variant of getSearchTextVariants(value, aliases)) {
    if (variant === normalizedQuery) return 'exact';
    if (variant.startsWith(normalizedQuery)) best = 'prefix';
    else if (variant.includes(normalizedQuery) && best === null) best = 'contains';
  }
  return best;
}

export function searchTextMatches(value: unknown, query: string, aliases: readonly string[] = []) {
  const needle = normalizeSearchText(query);
  if (!needle) return false;
  const text = typeof value === 'string' ? value : String(value ?? '');
  if (normalizeSearchText(text).includes(needle)) return true;
  if (/[^\x00-\x7f]/.test(text)) {
    const { full, initials } = getPinyin(text);
    if (full.includes(needle) || initials.includes(needle)) return true;
  }
  return aliases.some((alias) => normalizeSearchText(alias).includes(needle));
}
