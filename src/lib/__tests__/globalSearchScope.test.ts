import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  GLOBAL_SEARCH_SCOPE_STORAGE_KEY,
  defaultGlobalSearchScopeFilters,
  normalizeGlobalSearchScopeFilters,
  readGlobalSearchScopeFilters,
  writeGlobalSearchScopeFilters,
} from '../globalSearchScope';

/**
 * node 环境里 localStorage 是只读 getter（Node 22 自带，默认不可用），
 * 所以用 defineProperty 换成内存版替身 —— 也能拿来模拟「存储被禁用」。
 */
function useStorage(storage: Storage | undefined): void {
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
}

function installMemoryStorage(): void {
  const data = new Map<string, string>();
  useStorage({
    getItem: (key: string) => (data.has(key) ? data.get(key)! : null),
    setItem: (key: string, value: string) => { data.set(key, String(value)); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => { data.clear(); },
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    get length() { return data.size; },
  } as Storage);
}

const OFF = { allProfiles: false, notesOnly: false, resultView: 'list' as const };

describe('global search scope filters (V234 / V276)', () => {
  beforeEach(() => installMemoryStorage());
  afterEach(() => useStorage(undefined));

  it('defaults to both switches off and the list view', () => {
    expect(readGlobalSearchScopeFilters()).toEqual(defaultGlobalSearchScopeFilters());
    expect(defaultGlobalSearchScopeFilters()).toEqual(OFF);
  });

  it('remembers the switches across reads', () => {
    writeGlobalSearchScopeFilters({ allProfiles: true });
    expect(readGlobalSearchScopeFilters()).toEqual({ allProfiles: true, notesOnly: false, resultView: 'list' });
    writeGlobalSearchScopeFilters({ notesOnly: true });
    expect(readGlobalSearchScopeFilters()).toEqual({ allProfiles: true, notesOnly: true, resultView: 'list' });
    writeGlobalSearchScopeFilters({ allProfiles: false });
    expect(readGlobalSearchScopeFilters()).toEqual({ allProfiles: false, notesOnly: true, resultView: 'list' });
  });

  it('remembers the grid view without touching the two switches', () => {
    writeGlobalSearchScopeFilters({ resultView: 'grid' });
    expect(readGlobalSearchScopeFilters()).toEqual({ allProfiles: false, notesOnly: false, resultView: 'grid' });
    writeGlobalSearchScopeFilters({ allProfiles: true });
    expect(readGlobalSearchScopeFilters()).toEqual({ allProfiles: true, notesOnly: false, resultView: 'grid' });
    writeGlobalSearchScopeFilters({ resultView: 'list' });
    expect(readGlobalSearchScopeFilters()).toEqual({ allProfiles: true, notesOnly: false, resultView: 'list' });
  });

  it('ignores corrupt stored JSON instead of throwing', () => {
    useStorage(localStorage);
    localStorage.setItem(GLOBAL_SEARCH_SCOPE_STORAGE_KEY, '{not json');
    expect(readGlobalSearchScopeFilters()).toEqual(OFF);
  });

  it('coerces non-boolean values to off and unknown views back to list', () => {
    expect(normalizeGlobalSearchScopeFilters({ allProfiles: 'yes' as never, notesOnly: 1 as never }))
      .toEqual(OFF);
    expect(normalizeGlobalSearchScopeFilters(null)).toEqual(OFF);
    expect(normalizeGlobalSearchScopeFilters({ resultView: 'cards' as never })).toEqual(OFF);
  });

  it('survives a disabled storage backend', () => {
    const broken = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    } as unknown as Storage;
    useStorage(broken);
    expect(readGlobalSearchScopeFilters()).toEqual(OFF);
    expect(writeGlobalSearchScopeFilters({ allProfiles: true })).toEqual({ allProfiles: true, notesOnly: false, resultView: 'list' });
  });
});
