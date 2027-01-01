import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { useAppStore } from '../../stores/appStore';
import type { ShortcutItem } from '../../types';
import { launchShortcutItem } from '../launchShortcut';
import { canRelocate, relocateShortcut, saveImageCardCopy } from '../shortcutRecovery';
import { uiConfirm } from '../uiDialog';

vi.mock('@tauri-apps/api/core', async (importOriginal) => ({
  ...await importOriginal<typeof import('@tauri-apps/api/core')>(),
  invoke: vi.fn(),
  convertFileSrc: (path: string) => `asset:${path}`,
}));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({}) }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));
vi.mock('../uiDialog', () => ({ uiConfirm: vi.fn() }));

const original: ShortcutItem = {
  id: 'relink-me', name: '项目参考', type: 'file', path: 'C:\\Old folder\\参考.pdf', order: 0,
  pinned: true, launchCount: 4, color: '#123456',
};
const nextPath = 'D:\\归档\\参考.pdf';

function addItem(changes: Partial<ShortcutItem> = {}) {
  const store = useAppStore.getState();
  const group = store.groups.find((entry) => entry.id === 'group_default')!;
  store.addItems(group.id, group.directories[0].id, [{ ...original, ...changes }]);
  return store.getItemById(original.id)!;
}

describe('失效的本地快捷项目', () => {
  afterEach(() => vi.unstubAllGlobals());

  beforeEach(() => {
    vi.resetAllMocks();
    useAppStore.getState().resetAll();
    vi.mocked(uiConfirm).mockResolvedValue(true);
    vi.mocked(open).mockResolvedValue(nextPath);
    vi.mocked(invoke).mockImplementation(async (command, args) => {
      const path = (args as { path?: string })?.path;
      if (command === 'get_path_kind') return path === nextPath ? 'file' : 'unknown';
      if (command === 'launch_item' && path === original.path) throw new Error('ShellExecuteW 启动失败，错误码：2');
    });
  });

  it('路径失效时不交给命令行，选回文件后仅更新路径，不自动启动或计数', async () => {
    const item = addItem();
    await launchShortcutItem(item, true);
    expect(uiConfirm).toHaveBeenCalledWith(expect.stringContaining(item.path), expect.any(String), '重新定位');
    expect(useAppStore.getState().getItemById(item.id)).toEqual({ ...item, path: nextPath });
    expect(invoke).not.toHaveBeenCalledWith('launch_item', expect.anything());
  });

  it('取消文件选择后保留原卡片', async () => {
    const item = addItem();
    vi.mocked(open).mockResolvedValue(null);
    await launchShortcutItem(item);
    expect(open).toHaveBeenCalledOnce();
    expect(useAppStore.getState().getItemById(item.id)).toEqual(item);
  });

  it('路径仍在但启动失败时保留原错误，不误报丢失', async () => {
    const item = addItem({ path: nextPath });
    vi.mocked(invoke).mockImplementation(async (command) => {
      if (command === 'get_path_kind') return 'file';
      throw new Error('没有权限');
    });
    await expect(launchShortcutItem(item)).rejects.toThrow('没有权限');
    expect(uiConfirm).not.toHaveBeenCalled();
  });

  it('选择文件夹时不能写入文件路径；正确的文件夹能保留文件夹框', async () => {
    const item = addItem({ type: 'folder', path: 'E:\\资料', folderFrame: { width: 192, height: 160, mode: 'all' } });
    expect(await relocateShortcut(item)).toBe(false);
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ directory: true }));
    vi.mocked(open).mockResolvedValue('D:\\资料');
    vi.mocked(invoke).mockResolvedValue('folder');
    expect(await relocateShortcut(item)).toBe(true);
    expect(useAppStore.getState().getItemById(item.id)).toEqual({ ...item, path: 'D:\\资料' });
  });

  it('切换配置或编辑期间不写入同 id 的项目', async () => {
    const item = addItem();
    vi.mocked(open).mockImplementationOnce(async () => {
      useAppStore.getState().updateItem(item.id, { path: 'E:\\other.pdf' });
      return nextPath;
    });
    expect(await relocateShortcut(item)).toBe(false);
    expect(useAppStore.getState().getItemById(item.id)?.path).toBe('E:\\other.pdf');
    await expect(launchShortcutItem({ ...item })).rejects.toThrow('当前配置');
    expect(uiConfirm).not.toHaveBeenCalled();
  });

  it('图片解码失败不改路径，定位保留裁剪，更换才重置', async () => {
    const item = addItem({ path: 'C:\\图片\\原图.png', imageSize: { width: 460, height: 318 }, imageZoom: 2,
      imageCrop: { x: 0.2, y: 0.1, width: 0.5, height: 0.5 } });
    const decode = vi.fn().mockRejectedValueOnce(new Error('bad image')).mockResolvedValue(undefined);
    vi.stubGlobal('Image', class { decode = decode; });
    vi.mocked(invoke).mockImplementation(async (command, args) => command === 'get_path_kind' ? 'file' : (args as { path: string }).path);
    vi.mocked(open).mockResolvedValue('D:\\新位置.png');
    expect(await relocateShortcut(item)).toBe(false);
    expect(useAppStore.getState().getItemById(item.id)).toBe(item);
    expect(await relocateShortcut(item)).toBe(true);
    const fixed = useAppStore.getState().getItemById(item.id)!;
    expect(fixed).toEqual({ ...item, path: 'D:\\新位置.png' });
    expect(invoke).not.toHaveBeenCalledWith('save_image_card_copy', expect.anything());
    vi.mocked(open).mockResolvedValue('D:\\另一张.png');
    vi.mocked(invoke).mockImplementation(async (command, args) => {
      if (command === 'get_path_kind') return 'file';
      if (command === 'save_image_card_copy') return 'D:\\独立副本.png';
      return (args as { path: string }).path;
    });
    expect(await relocateShortcut(fixed, true)).toBe(true);
    expect(invoke).toHaveBeenCalledWith('save_image_card_copy', { path: 'D:\\另一张.png' });
    expect(useAppStore.getState().getItemById(item.id)).toEqual({ ...item, path: 'D:\\独立副本.png', imageCrop: undefined, imageZoom: undefined });
  });

  it('不把网址、带参数命令或只读镜像当成可重定位文件', () => {
    expect(canRelocate({ ...original, path: 'C:\\资料\\app.exe 说明.png' })).toBe(true);
    expect(canRelocate({ ...original, type: 'command', path: 'C:\\Program Files\\editor.exe' })).toBe(true);
    for (const path of ['https://example.org', 'shell:startup', 'C:\\App.exe --edit', '"C:\\App.exe" --edit', 'calc']) {
      expect(canRelocate({ ...original, type: 'command', path })).toBe(false);
    }
    for (const id of ['linkitem:d:d1:a', 'mapped:abc', 'startmenu:abc']) expect(canRelocate({ ...original, id })).toBe(false);
  });

  it('改选文档后仍然可以再次定位', async () => {
    const item = addItem({ type: 'command', path: 'C:\\工具.exe' });
    expect(await relocateShortcut(item)).toBe(true);
    const updated = useAppStore.getState().getItemById(item.id)!;
    expect(updated.type).toBe('file');
    expect(canRelocate(updated)).toBe(true);
  });

  it('副本解码失败时不切换，取消不复制', async () => {
    const item = addItem({ path: 'C:\\原图.png', imageSize: { width: 300, height: 200 } });
    vi.mocked(uiConfirm).mockResolvedValueOnce(false);
    await saveImageCardCopy(item);
    expect(invoke).not.toHaveBeenCalled();
    const decode = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('损坏'));
    vi.stubGlobal('Image', class { decode = decode; });
    vi.mocked(invoke).mockImplementation(async (command, args) => command === 'save_image_card_copy' ? 'D:\\副本.png' : (args as { path: string }).path);
    await saveImageCardCopy(item);
    expect(decode).toHaveBeenCalledTimes(2);
    expect(useAppStore.getState().getItemById(item.id)).toBe(item);
  });
});
