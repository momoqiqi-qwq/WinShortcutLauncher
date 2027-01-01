import { describe, expect, it, vi } from 'vitest';
import { createConfigSaveQueue } from '../configSaveQueue';
import { touchesPersistedConfig } from '../persistedConfigFields';

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const tick = async () => { for (let i = 0; i < 12; ++i) await Promise.resolve(); };

describe('local config save queue', () => {
  it('serializes the same Windows path across sessions and manual export', async () => {
    const old = deferred();
    const written: string[] = [];
    const write = vi.fn(async (_path: string, contents: string) => {
      if (contents === 'old') await old.promise;
      written.push(contents);
      return true;
    });
    const save = createConfigSaveQueue(write);
    const first = save('C:/Backups/config.json', 'old', true);
    const newer = save('c:\\backups\\config.json', 'new');
    await tick();
    expect(write).toHaveBeenCalledTimes(1);
    old.resolve();
    await expect(first).resolves.toBe(true);
    await expect(newer).resolves.toBe(true);
    expect(written).toEqual(['old', 'new']);
  });

  it('always lets the disk writer decide whether to skip, including after external deletion', async () => {
    let disk: string | undefined;
    const write = vi.fn(async (_path: string, contents: string, skip: boolean) => {
      if (skip && disk === contents) return false;
      disk = contents;
      return true;
    });
    const save = createConfigSaveQueue(write);
    await expect(save('x.json', 'one', true)).resolves.toBe(true);
    await expect(save('x.json', 'one', true)).resolves.toBe(false);
    disk = undefined;
    await expect(save('x.json', 'one', true)).resolves.toBe(true);
    await expect(save('x.json', 'one', false)).resolves.toBe(true);
    expect(write).toHaveBeenCalledTimes(4);
  });

  it('a failed write leaves subsequent work runnable, and is retried', async () => {
    const blocked = deferred();
    const write = vi.fn<(_path: string, _value: string, _skip: boolean) => Promise<boolean>>()
      .mockImplementationOnce(async () => { await blocked.promise; return true; }).mockResolvedValue(true);
    const save = createConfigSaveQueue(write);
    const first = save('same.json', 'payload', true);
    const check = expect(first).rejects.toThrow('disk');
    const second = save('same.json', 'payload', true);
    blocked.reject(new Error('disk'));
    await check;
    await expect(second).resolves.toBe(true);
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('different backup paths do not block one another', async () => {
    const blocked = deferred();
    const write = vi.fn(async (path: string) => { if (path === 'a.json') await blocked.promise; return true; });
    const save = createConfigSaveQueue(write);
    const a = save('a.json', 'A');
    await expect(save('b.json', 'B')).resolves.toBe(true);
    blocked.resolve();
    await a;
  });

  it('a switch guard detects settings changes while ignoring temporary selection', () => {
    const groups: unknown[] = [];
    expect(touchesPersistedConfig({ groups, theme: 'light' }, { groups, theme: 'dark' })).toBe(true);
    expect(touchesPersistedConfig({ groups, selectedItemIds: ['a'] }, { groups, selectedItemIds: [] })).toBe(false);
  });
});
