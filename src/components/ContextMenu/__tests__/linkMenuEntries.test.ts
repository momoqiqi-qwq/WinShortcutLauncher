import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Directory, Group } from '../../../types';

// 菜单要等 useLayoutEffect 量完位置才上桌（SSR 不跑 effect），这里替换成「已就位」。
vi.mock('../useSmartMenuPosition', () => ({
  useSmartMenuPosition: () => ({ ref: { current: null }, style: {}, submenuClassName: '' }),
}));

const sourceDirectory: Directory = {
  id: 'd-src',
  name: '源子目录',
  order: 0,
  kind: 'normal',
  items: [{ id: 'i-1', name: '一号', type: 'url', path: 'https://a.example.com', order: 0 }],
};

const linkDirectory: Directory = {
  id: 'd-link',
  name: '链接子目录',
  order: 1,
  kind: 'link',
  items: [{ id: 'linkitem:d:d-link:i-1', name: '一号', type: 'url', path: 'https://a.example.com', order: 0 }],
  link: { profileId: 'p-src', profileName: '工作配置', groupId: 'g-src', directoryId: 'd-src' },
};

const groups: Group[] = [
  {
    id: 'g-main',
    name: '主目录',
    order: 0,
    directories: [
      { id: 'd-local', name: '本地子目录', order: 0, kind: 'normal', items: [] },
      linkDirectory,
    ],
  },
  {
    id: 'g-link',
    name: '链接父目录',
    order: 1,
    directories: [],
    link: { profileId: 'p-src', profileName: '工作配置', groupId: 'g-src' },
  },
];

let active: Directory = groups[0].directories[0];
const areaHidden: string[] = [];
afterEach(() => {
  active = groups[0].directories[0];
  areaHidden.length = 0;
});

// zustand 的 SSR 快照会退回 initialState，所以直接把 store 换成一份固定状态。
vi.mock('../../../stores/appStore', async () => {
  const state: Record<string, unknown> = {
    groups,
    experience: {
      groupContextMenuHiddenItems: [],
      directoryContextMenuHiddenItems: [],
      areaContextMenuHiddenItems: areaHidden,
    },
    navigationClipboard: null,
    getActiveGroup: () => groups[0],
    getActiveDirectory: () => active,
    activeGroupId: 'g-main',
    activeDirectoryId: 'd-local',
    notes: {},
    display: {},
    behavior: {},
    browserRouter: { customBrowsers: [] },
    mappedError: {},
    htmlError: {},
    itemClipboard: [],
  };
  const fallback = new Proxy(state, {
    get(target, key) {
      if (typeof key === 'string' && key in target) return target[key];
      return () => undefined;
    },
  });
  const useAppStore = (selector?: (value: unknown) => unknown) => (selector ? selector(fallback) : fallback);
  Object.assign(useAppStore, {
    getState: () => fallback,
    setState: () => undefined,
    subscribe: () => () => undefined,
  });
  return { useAppStore, selectGroups: (value: { groups: Group[] }) => value.groups,
    getEffectiveDisplay: (global: object, directory?: Directory) => ({ ...global, ...directory?.display }),
  };
});

const { GroupContextMenu } = await import('../GroupContextMenu');
const { DirectoryContextMenu } = await import('../DirectoryContextMenu');
const { AreaContextMenu } = await import('../AreaContextMenu');
const { NoteEditor } = await import('../../ContentArea/NoteEditor/NoteEditor');

function render(node: Parameters<typeof renderToStaticMarkup>[0]) {
  return renderToStaticMarkup(node);
}

describe('右键菜单按实际内容和操作能力显示', () => {
  const area = (sidebar = false) => render(createElement(AreaContextMenu, {
    menu: { kind: 'area', source: sidebar ? 'sidebar' : undefined, x: 8, y: 8 }, onClose: () => {},
  }));

  it.each(['notes', 'html', 'mapped', 'startMenu'] as const)('链接 %s 不提供普通目录的写入动作', kind => {
    active = { ...linkDirectory, linkKind: kind, mappedPath: 'mock' };
    const html = area();
    expect(html).not.toMatch(/粘贴项目|添加文本框|添加系统功能|添加图片/);
    if (kind === 'notes' || kind === 'html') {
      expect(html).not.toMatch(/添加文件|添加网址|图标大小|排序方式/);
    }
    if (kind === 'notes') expect(html).not.toMatch(/当前页面视图|刷新本页图标/);
    if (kind === 'html') expect(html).toMatch(/刷新 HTML 目录/);
    if (kind === 'startMenu') expect(html).toMatch(/添加网址/);
  });

  it('仅剩完整名称开关时不显示空菜单提示，链接入口独立控制', () => {
    areaHidden.push('createDirectory', 'directoryColumns', 'linkDirectory');
    expect(area(true)).toContain('完整子目录名称');
    expect(area(true)).not.toMatch(/全部隐藏|链接子目录…/);
    areaHidden.pop();
    expect(area(true)).toContain('链接子目录…');
  });

  it('空普通目录只展示可切换的方向，隐藏清空和无目标的合并项', () => {
    const html = render(createElement(DirectoryContextMenu, {
      menu: { kind: 'directory', directoryId: 'd-local', x: 8, y: 8 }, onClose: () => {},
    }));
    expect(html).toContain('空子目录切换为便签');
    expect(html).not.toMatch(/便签切换为普通子目录|清空子目录项目|合并到子目录/);
  });
});

describe('右键菜单里的链接入口（渲染级）', () => {
  it('链接便签展示只读全文，普通便签仍能编辑', () => {
    const linked = render(createElement(NoteEditor, { directory:{...linkDirectory, linkKind:'notes', note:'源正文'} }));
    const normal = render(createElement(NoteEditor, { directory:{...sourceDirectory, kind:'notes', note:'本地正文'} }));
    expect(linked).toContain('readonly=""');
    expect(linked).toContain('链接便签 · 只读');
    expect(linked).toContain('源正文');
    expect(normal).not.toContain('readonly=""');
  });

  it.each(['mapped', 'html'] as const)('链接 %s 不提供会被同步撤销的更换文件夹入口', (kind) => {
    linkDirectory.linkKind = kind;
    const html = render(createElement(DirectoryContextMenu, {
      menu:{kind:'directory', directoryId:'d-link', x:10,y:10}, onClose:()=>{},
    }));
    delete linkDirectory.linkKind;
    expect(html).not.toContain('重新选择文件夹');
    expect(html).toContain('定位到源子目录');
  });
  it('子目录栏空白右键隐藏链接父目录，内容区与父目录右键保持入口', () => {
    const sidebar = render(createElement(AreaContextMenu, {
      menu: { kind: 'area', source: 'sidebar', x: 10, y: 10 }, onClose: () => {},
    }));
    const content = render(createElement(AreaContextMenu, {
      menu: { kind: 'area', x: 10, y: 10 }, onClose: () => {},
    }));
    expect(sidebar).not.toContain('链接父目录…');
    expect(content).toContain('链接父目录…');
    expect(sidebar).toContain('新建子目录');
  });
  it('父目录右键有「链接子目录」「链接父目录」', () => {
    const html = render(createElement(GroupContextMenu, {
      menu: { kind: 'group', groupId: 'g-main', x: 10, y: 10 },
      onClose: () => {},
    }));
    expect(html).toContain('链接子目录…');
    expect(html).toContain('链接父目录…');
  });

  it('链接父目录的右键有同步与解除，且提示链接来源', () => {
    const html = render(createElement(GroupContextMenu, {
      menu: { kind: 'group', groupId: 'g-link', x: 10, y: 10 },
      onClose: () => {},
    }));
    expect(html).toContain('立即同步链接');
    expect(html).toContain('解除链接');
    expect(html).toContain('链接自：');
  });

  it('链接子目录的右键有同步、换源、定位、解除', () => {
    const html = render(createElement(DirectoryContextMenu, {
      menu: { kind: 'directory', directoryId: 'd-link', x: 10, y: 10 },
      onClose: () => {},
    }));
    expect(html).toContain('立即同步链接');
    expect(html).toContain('更换链接源…');
    expect(html).toContain('定位到源子目录');
    expect(html).toContain('解除链接');
    expect(html).toContain('链接自：');
  });

  it('普通子目录不会出现链接管理项', () => {
    const html = render(createElement(DirectoryContextMenu, {
      menu: { kind: 'directory', directoryId: 'd-local', x: 10, y: 10 },
      onClose: () => {},
    }));
    expect(html).not.toContain('更换链接源…');
    expect(html).not.toContain('定位到源子目录');
  });

  // v246：侧栏空白处与内容区空白处各管一摊，条目零交叉。
  it('侧栏空白只给目录结构类，内容区空白只给项目与视图类', () => {
    const sidebar = render(createElement(AreaContextMenu, {
      menu: { kind: 'area', source: 'sidebar', x: 10, y: 10 }, onClose: () => {},
    }));
    const content = render(createElement(AreaContextMenu, {
      menu: { kind: 'area', x: 10, y: 10 }, onClose: () => {},
    }));

    for (const label of ['新建子目录', '子目录列数', '完整子目录名称']) {
      expect(sidebar).toContain(label);
      expect(content).not.toContain(label);
    }
    for (const label of ['粘贴项目', '链接父目录…', '添加文件', '添加文件夹', '添加图片', '添加文本框', '添加EXE', '添加网址', '添加系统功能', '图标大小', '查看方式', '排序方式', '刷新本页图标']) {
      expect(content).toContain(label);
      expect(sidebar).not.toContain(label);
    }
  });
});
