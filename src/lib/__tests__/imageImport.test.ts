import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { useAppStore } from '../../stores/appStore';
import { normalizeImageBrowserSettings } from '../../stores/appStore/normalizers';
import * as profiles from '../configProfiles';
import { addBrowserImages, addImageCards, saveImageCopy } from '../imageImport';
import { prepareImageMigration } from '../imageCopyMigration';
import { showLauncherNotice } from '../notify';
import { convertToImageCard } from '../shortcutRecovery';
import { uiConfirm } from '../uiDialog';

vi.mock('@tauri-apps/api/core', async original => ({
  ...await original<typeof import('@tauri-apps/api/core')>(), invoke: vi.fn(),
}));
vi.mock('../notify', () => ({ showLauncherNotice: vi.fn() }));
vi.mock('../uiDialog', () => ({ uiConfirm: vi.fn() }));

const state = useAppStore.getState;
const source = 'D:\\相册\\雪 山.PNG';
const copy = 'C:\\Data\\image-cards\\saved.png';
const photo = { id: 'photo', name: '雪 山.PNG', path: source, groupId: 'default', addedAt: 1 };
const add = (...paths: string[]) => addImageCards('group_default', 'dir_default', paths);
const cards = () => state().groups.find(g => g.id === 'group_default')!.directories[0].items;
const reload = () => state().importConfig(JSON.parse(JSON.stringify(state().exportConfig())));

describe('添加图片自动保留副本', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    state().resetAll();
    vi.mocked(invoke).mockResolvedValue(copy);
  });
  afterEach(() => vi.restoreAllMocks());

  it('新旧配置默认开启，具体图片在保存完成后才写入，名称和副本路径持久化', async () => {
    expect(state().imageBrowser.autoSaveImageCopy).toBe(true);
    expect(normalizeImageBrowserSettings({}).autoSaveImageCopy).toBe(true);
    let finish!: (path: string) => void;
    vi.mocked(invoke).mockImplementationOnce(() => new Promise<string>(resolve => { finish = resolve; }));
    const pending = add(source);
    expect(cards()).toHaveLength(0);
    expect(invoke).toHaveBeenCalledExactlyOnceWith('save_image_card_copy', { path: source });
    finish(copy);
    await pending;
    reload();
    expect(cards()).toHaveLength(1);
    expect(cards()[0]).toMatchObject({ name: '雪 山', type: 'file', path: copy, imageSize: { width: 240, height: 180 }, imageFit: 'cover' });
    expect(uiConfirm).not.toHaveBeenCalled();
    expect(invoke).toHaveBeenCalledOnce();
  });

  it('批量选图逐张处理，同一路径只保存一次，失败保留原路径并提示', async () => {
    const second = 'D:\\失败.jpg';
    vi.mocked(invoke).mockImplementation(async (_, args) => {
      if ((args as { path: string }).path === second) throw new Error('磁盘已满');
      return copy;
    });
    await add(source, second, source);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(cards().map(item => item.path)).toEqual([copy, second, copy]);
    expect(cards().map(item => item.name)).toEqual(['雪 山', '失败', '雪 山']);
    expect(showLauncherNotice).toHaveBeenCalledWith(expect.stringMatching(/1 张图片未保存副本.*失败.jpg.*磁盘已满/), expect.anything());
  });

  it('已关闭的选项重载后仍关闭，卡片和浏览器都只使用原文件', async () => {
    state().updateImageBrowser({ autoSaveImageCopy: false });
    reload();
    await add(source);
    await addBrowserImages([photo], 'default');
    expect(cards()[0].path).toBe(source);
    expect(cards()[0].imageSize).toBeDefined();
    expect(state().imageBrowserItems).toEqual([photo]);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('图片浏览器保留原文件路径和预览副本，复制过程中不覆盖其他更改', async () => {
    const pending = addBrowserImages([photo], 'default');
    const other = { ...photo, id: 'other', path: 'D:\\old.png', name: '已有条目' };
    state().addImageBrowserItems([other]);
    await pending;
    reload();
    expect(state().imageBrowserItems).toEqual([other, { ...photo, copyPath: copy }]);
    expect(invoke).toHaveBeenCalledOnce();
    expect(uiConfirm).not.toHaveBeenCalled();
  });

  it('切换配置或目标目录消失时不写入', async () => {
    const owner = vi.spyOn(profiles, 'getWorkspaceOwner');
    const pendingCards = add(source);
    const pendingBrowser = addBrowserImages([photo], 'default');
    owner.mockReturnValue({ profileId: 'next', session: 'new' });
    await Promise.all([pendingCards, pendingBrowser]);
    expect(cards()).toHaveLength(0);
    expect(state().imageBrowserItems).toHaveLength(0);
    const pending = add(source);
    useAppStore.setState({ groups: [] });
    await pending;
    expect(state().groups).toEqual([]);
  });

  it('转为图片卡片自动存副本，等待期间已被编辑的条目不改写', async () => {
    state().addItems('group_default', 'dir_default', [{ id: 'local', name: '自定义名称', type: 'file', path: source, order: 0 }]);
    const pending = convertToImageCard(cards()[0]);
    state().updateItem('local', { name: '新名称' });
    await pending;
    expect(cards()[0].path).toBe(source);
    expect(cards()[0].imageSize).toBeUndefined();
    await convertToImageCard(cards()[0]);
    expect(cards()[0]).toMatchObject({ path: copy, name: '新名称', imageFit: 'cover' });
    expect(uiConfirm).not.toHaveBeenCalled();
  });

  it('通过链接目录添加时源条目直接使用副本', async () => {
    useAppStore.setState({ groups: [...state().groups, {
      id: 'test-link', name: '链接', order: 2, directories: [{
        id: 'linked', name: '镜像', order: 0, kind: 'link', items: [],
        link: { profileId: '', groupId: 'group_default', directoryId: 'dir_default' },
      }],
    }] });
    await addImageCards('test-link', 'linked', [source]);
    expect(cards().map(item => item.path)).toEqual([copy]);
    expect(state().groups.find(g => g.id === 'test-link')!.directories[0].items.map(item => item.path)).toEqual([copy]);
  });

  it('启动迁移只补存可访问原图，失效原路径保持不变', async () => {
    const existing = { id: 'existing', name: '仍可访问', type: 'file' as const, path: source, imageSize: { width: 240, height: 180 }, order: 0 };
    const missing = { id: 'missing', name: '已经失效', type: 'file' as const, path: 'C:\\gone\\missing.png', imageSize: { width: 240, height: 180 }, order: 1 };
    state().addItems('group_default', 'dir_default', [existing, missing]);
    vi.mocked(invoke).mockImplementation(async (_, args) => {
      if ((args as { path: string }).path === missing.path) throw new Error('图片不存在');
      return copy;
    });

    const cfg = state().exportConfig();
    const [result] = await prepareImageMigration([cfg], saveImageCopy);
    expect(result.counts).toEqual({ updated: 1, existing: 0, unavailable: 1, browser: 0 });
    const items = result.config.groups.flatMap(g => g.directories.flatMap(d => d.items));
    expect(items.find(item => item.id === existing.id)?.path).toBe(copy);
    expect(items.find(item => item.id === missing.id)?.path).toBe(missing.path);
    expect(cards()[0].path).toBe(source);
  });

  it('工作区、存档、镜像和图片浏览器共用副本，保留原有框选和文件操作路径', async () => {
    const card = { id: 'a', path: source, name: '原名', type: 'file' as const, order: 0,
      imageSize: {width: 200, height: 250}, imageZoom: 2, imageCrop: { x: 0, y: 0, width: 0.5, height: 0.6 } };
    state().addItems('group_default', 'dir_default', [card, { ...card, id: 'linkitem:d:a', order: 1 }]);
    const cfg = { ...state().exportConfig(), imageBrowserItems: [photo] };
    const [live, saved] = await prepareImageMigration([cfg, cfg], saveImageCopy);
    expect(invoke).toHaveBeenCalledOnce();
    expect(saved.config).toEqual(live.config);
    expect(live.counts).toMatchObject({updated: 2, browser: 1});
    expect(live.config.imageBrowserItems).toEqual([{ ...photo, copyPath: copy }]);
    expect(live.config.groups.flatMap(g => g.directories.flatMap(d => d.items)).find(x => x.id === 'a'))
      .toEqual({ ...cfg.groups.flatMap(g => g.directories.flatMap(d => d.items)).find(x => x.id === 'a'), path: copy });
    const [again] = await prepareImageMigration([live.config], saveImageCopy);
    expect(again.config).toBe(live.config);
  });

  it('浏览器副本丢失时复用原图，明确关闭自动保存的配置和普通快捷方式不变', async () => {
    state().addItems('group_default', 'dir_default', [{id: 'file', path: 'D:\\file.jpg', type: 'file', name: 'file', order: 0}]);
    const cfg = { ...state().exportConfig(), imageBrowserItems: [{ ...photo, copyPath: 'D:\\missing.png' }] };
    const off = { ...cfg, imageBrowser: { ...state().imageBrowser, autoSaveImageCopy: false } };
    vi.mocked(invoke).mockRejectedValueOnce(new Error('missing'));
    const [result, skipped] = await prepareImageMigration([cfg, off], saveImageCopy);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(result.config.groups).toBe(cfg.groups);
    expect(result.config.imageBrowserItems?.[0]).toEqual({ ...photo, copyPath: copy });
    expect(skipped.config).toBe(off);
  });
});
