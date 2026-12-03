import { beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke: invokeMock }));

import { copyDroppedHtml } from '../useWebsiteDropController';
import { useAppStore } from '../../stores/appStore';

const page = {
  name: 'demo.html', stem: 'demo', path: 'C:\\Pages\\demo.html',
  extension: 'html', relative: 'demo.html', directory: '', isIndex: false,
};

describe('HTML drop: copy before showing cards', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    useAppStore.getState().resetAll();
    useAppStore.setState({
      groups: [
        { id: 'local', name: '本地', order: 0, directories: [{ id: 'normal', name: '常用', order: 0, items: [] }] },
        { id: 'pages', name: '页面', order: 1, directories: [{ id: 'html', name: '演示', order: 0, kind: 'html', htmlPath: 'C:\\Pages', htmlView: { recursive: false }, items: [] }] },
      ],
      activeGroupId: 'local', activeDirectoryId: 'normal',
      htmlPages: {}, htmlError: {}, htmlLoading: {}, htmlLoadedAt: {},
    });
  });

  it('copies into the receiving folder and displays that directory only after the scan', async () => {
    let finishCopy!: (result: unknown) => void;
    invokeMock.mockImplementation((command: string) => {
      if (command === 'copy_html_into_folder') return new Promise((resolve) => { finishCopy = resolve; });
      if (command === 'list_html_folder') return Promise.resolve([page]);
      return Promise.resolve('C:\\Pages');
    });
    const drop = copyDroppedHtml('html', ['  D:\\demo.html  ']);
    expect(invokeMock).toHaveBeenCalledExactlyOnceWith('copy_html_into_folder', { path: 'C:\\Pages', sources: ['D:\\demo.html'] });
    expect(useAppStore.getState().activeDirectoryId).toBe('normal');
    expect(useAppStore.getState().getHtmlPages('html')).toEqual([]);
    finishCopy({ copied: [page.path], skipped: [], containsFolders: false });
    await drop;
    expect(invokeMock.mock.calls.map(([command]) => command)).toEqual(['copy_html_into_folder', 'allow_html_preview', 'list_html_folder']);
    expect(useAppStore.getState().activeGroupId).toBe('pages');
    expect(useAppStore.getState().activeDirectoryId).toBe('html');
    expect(useAppStore.getState().getHtmlPages('html')).toEqual([page]);
  });

  it('enables recursive scanning when a page folder was imported', async () => {
    invokeMock.mockImplementation((command: string) => Promise.resolve(command === 'copy_html_into_folder'
      ? { copied: ['C:\\Pages\\project'], skipped: [], containsFolders: true }
      : command === 'list_html_folder' ? [page] : 'C:\\Pages'));
    await copyDroppedHtml('html', ['D:\\project']);
    expect(invokeMock).toHaveBeenCalledWith('list_html_folder', { path: 'C:\\Pages', recursive: true });
  });

  it('keeps the current view when nothing was copied or copying fails', async () => {
    invokeMock.mockResolvedValue({ copied: [], skipped: ['不是 HTML'] });
    await copyDroppedHtml('html', ['D:\\image.png']);
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().activeDirectoryId).toBe('normal');
    invokeMock.mockRejectedValue(new Error('写入失败'));
    await copyDroppedHtml('html', ['D:\\demo.html']);
    expect(useAppStore.getState().activeDirectoryId).toBe('normal');
  });

  it('rescans after an older pending scan so the newly copied page cannot be lost', async () => {
    let finishOldScan!: (result: unknown) => void;
    let scans = 0;
    invokeMock.mockImplementation((command: string) => {
      if (command === 'copy_html_into_folder') return Promise.resolve({ copied: [page.path], skipped: [] });
      if (command === 'list_html_folder') {
        scans += 1;
        if (scans === 1) return new Promise((resolve) => { finishOldScan = resolve; });
        return Promise.resolve([page]);
      }
      return Promise.resolve('C:\\Pages');
    });
    const oldScan = useAppStore.getState().refreshHtmlFolder('html');
    await vi.waitFor(() => expect(scans).toBe(1));
    const drop = copyDroppedHtml('html', ['D:\\demo.html']);
    await Promise.resolve();
    finishOldScan([]);
    await Promise.all([oldScan, drop]);
    expect(scans).toBe(2);
    expect(useAppStore.getState().getHtmlPages('html')).toEqual([page]);
  });
});
