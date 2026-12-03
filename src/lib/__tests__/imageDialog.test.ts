import { describe, expect, it } from 'vitest';
import { DEFAULT_PICTURE_DIR, normalizePictureDir, resolvePictureDefaultPath } from '../imageDialog';

describe('image dialog default folder', () => {
  it('points at the dedicated picture folder', () => {
    expect(DEFAULT_PICTURE_DIR).toBe('E:\\Pictures\\Yue');
  });

  it('normalizes separators and trailing separators', () => {
    expect(normalizePictureDir('  E:/Pictures/Yue/  ')).toBe('E:\\Pictures\\Yue');
    expect(normalizePictureDir('E:\\Pictures\\Yue\\\\')).toBe('E:\\Pictures\\Yue');
    expect(normalizePictureDir('E:\\')).toBe('E:\\');
    expect(normalizePictureDir('   ')).toBe('');
    expect(normalizePictureDir(null)).toBe('');
  });

  it('only hands a path to the dialog when the folder really exists', async () => {
    const ok = await resolvePictureDefaultPath('E:\\Pictures\\Yue', async () => ({ exists: true, isDir: true }));
    expect(ok).toBe('E:\\Pictures\\Yue');
    expect(await resolvePictureDefaultPath('E:\\Pictures\\Yue', async () => ({ exists: false, isDir: true }))).toBeUndefined();
    expect(await resolvePictureDefaultPath('E:\\Pictures\\Yue', async () => ({ exists: true, isDir: false }))).toBeUndefined();
    expect(await resolvePictureDefaultPath('E:\\Pictures\\Yue', async () => undefined)).toBeUndefined();
    expect(await resolvePictureDefaultPath('E:\\Pictures\\Yue', async () => { throw new Error('probe failed'); })).toBeUndefined();
    expect(await resolvePictureDefaultPath('', async () => ({ exists: true, isDir: true }))).toBeUndefined();
  });
});
