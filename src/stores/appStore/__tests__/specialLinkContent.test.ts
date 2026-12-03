import { beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke: invokeMock }));

import { useAppStore } from '../../appStore';

describe('特殊子目录链接的运行时内容', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    useAppStore.getState().resetAll();
    useAppStore.setState({ groups:[{ id:'g', name:'G', order:0, directories:[{
      id:'linked', name:'特殊链接', order:0, kind:'link', linkKind:'mapped',
      link:{profileId:'', groupId:'source', directoryId:'source-dir'}, mappedPath:'C:\\Mapped', items:[],
    }] }] });
  });

  it('映射链接使用同步的路径扫描并提供运行时项目', async () => {
    invokeMock.mockResolvedValue([{ name:'工具.exe', path:'C:\\Mapped\\工具.exe', extension:'exe' }]);
    expect(await useAppStore.getState().refreshMappedFolder('linked')).toBe(1);
    expect(invokeMock).toHaveBeenCalledWith('list_mapped_folder', {root:'C:\\Mapped'});
    expect(useAppStore.getState().getMappedItems('linked')[0].name).toBe('工具.exe');
  });

  it('HTML 链接使用同步的路径授权并扫描页面', async () => {
    const groups = useAppStore.getState().groups;
    useAppStore.setState({ groups:[{...groups[0], directories:[{
      ...groups[0].directories[0], linkKind:'html', htmlPath:'C:\\Pages', htmlView:{recursive:false},
    }] }] });
    invokeMock.mockImplementation(async (command: string) => command === 'list_html_folder'
      ? [{name:'index.html', stem:'index', path:'C:\\Pages\\index.html', extension:'html', relative:'index.html', directory:'C:\\Pages', isIndex:true}]
      : 'C:\\Pages');
    expect(await useAppStore.getState().refreshHtmlFolder('linked')).toBe(1);
    expect(invokeMock).toHaveBeenCalledWith('allow_html_preview', {path:'C:\\Pages'});
    expect(invokeMock).toHaveBeenCalledWith('list_html_folder', {path:'C:\\Pages', recursive:false});
    expect(useAppStore.getState().getHtmlPages('linked')[0].stem).toBe('index');
  });
});
