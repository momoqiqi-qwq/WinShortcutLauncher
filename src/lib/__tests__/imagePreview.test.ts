import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { openCardPreview } from '../imagePreview';
import { useImageViewerStore } from '../../stores/imageViewerStore';
import type { ShortcutItem } from '../../types';

vi.mock('@tauri-apps/api/core', async (original) => ({
  ...await original<typeof import('@tauri-apps/api/core')>(),
  invoke: vi.fn(),
  convertFileSrc: (path: string) => 'asset:' + path,
}));
const viewer = useImageViewerStore.getState;
const card = (id: string, path = id): ShortcutItem => ({
  id, name: id, type: 'file', path, order: 0, imageSize: { width: 180, height: 180 },
});

describe('图片预览的异步授权', () => {
  beforeEach(() => {
    viewer().close();
    vi.mocked(invoke).mockReset();
  });

  it('相同路径只加载一次，保留卡片身份、裁剪和原顺序，跳过坏图', async () => {
    const crop = { x: 0, y: 0, width: 0.5, height: 0.5 };
    const selected = { ...card('second', 'same'), imageCrop: crop };
    const items = [card('first', 'same'), card('bad'), selected, card('last')];
    vi.mocked(invoke).mockImplementation(async (_, args) => {
      const { path } = args as { path: string };
      if (path === 'bad') throw new Error('missing');
      return path;
    });
    await openCardPreview(selected, { items });
    expect(invoke).toHaveBeenCalledTimes(3);
    expect(viewer().entries.map((entry) => entry.itemId)).toEqual(['first', 'second', 'last']);
    expect(viewer().entries[viewer().index]).toMatchObject({ itemId: 'second', crop });
  });

  it('预览关闭后停止派发，较晚返回的旧目录不能覆盖重开的同一张图', async () => {
    let release!: (path: string) => void;
    const pending = new Promise<string>((resolve) => { release = resolve; });
    const items = Array.from({ length: 20 }, (_, index) => card(String(index)));
    vi.mocked(invoke).mockResolvedValueOnce('0').mockReturnValue(pending);
    const old = openCardPreview(items[0], { items });
    await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(5));
    expect(viewer().entries).toHaveLength(1);
    viewer().close();
    expect(viewer().entries).toHaveLength(0);
    vi.mocked(invoke).mockResolvedValueOnce('0');
    await openCardPreview(items[0]);
    release('old');
    await old;
    expect(invoke).toHaveBeenCalledTimes(6);
    expect(viewer().entries).toHaveLength(1);
    expect(viewer().entries[0].src).toBe('asset:0');
  });
});
