import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const state = {
    groups: [] as any[],
    addItems: vi.fn((groupId: string, directoryId: string, items: any[]) => {
      const group = state.groups.find((g) => g.id === groupId);
      const dir = group?.directories.find((d: any) => d.id === directoryId);
      if (dir) dir.items.push(...items);
    }),
  };
  return { state };
});

vi.mock('../../stores/appStore', () => ({ useAppStore: { getState: () => h.state } }));

vi.mock('../configProfiles', () => ({
  getActiveConfigProfileId: () => 'p-active',
  getConfigProfileConfig: vi.fn(),
  saveConfigProfileConfig: vi.fn(),
}));

import { getConfigProfileConfig, saveConfigProfileConfig } from '../configProfiles';
import { landLinkDropItems, normalizeLinkUrl } from '../linkDropLanding';
import type { LinkDropItem } from '../linkDrop';

function item(id: string, url: string, target?: any): LinkDropItem {
  return {
    id,
    url,
    title: 'T ' + id,
    sourceType: 'tab',
    capturedAt: '2026-11-22T12:00:00.000Z',
    receivedAt: 2,
    read: false,
    target,
  } as LinkDropItem;
}

const target = (over: Record<string, string> = {}) => ({
  profileId: 'p-active',
  profileName: '工作',
  groupId: 'g1',
  groupName: '开发',
  directoryId: 'd1',
  directoryName: '工具',
  ...over,
});

beforeEach(() => {
  h.state.groups = [
    {
      id: 'g1',
      name: '开发',
      directories: [{ id: 'd1', name: '工具', order: 0, items: [] }],
    },
  ];
  h.state.addItems.mockClear();
  vi.mocked(getConfigProfileConfig).mockReset();
  vi.mocked(saveConfigProfileConfig).mockReset();
});

describe('normalizeLinkUrl', () => {
  it('去掉 hash、结尾斜杠、www 和默认端口', () => {
    expect(normalizeLinkUrl('https://www.GitHub.com/foo/#x')).toBe('https://github.com/foo');
    expect(normalizeLinkUrl('https://example.com/')).toBe('https://example.com/');
    expect(normalizeLinkUrl('http://example.com:80/a')).toBe('http://example.com/a');
    expect(normalizeLinkUrl('https://example.com:8443/a?b=1')).toBe('https://example.com:8443/a?b=1');
    expect(normalizeLinkUrl('')).toBe('');
  });
});

describe('landLinkDropItems', () => {
  it('当前配置：写进目标子目录，id 带 link- 前缀', async () => {
    const out = await landLinkDropItems([item('a1', 'https://x.dev/one', target())]);
    expect(out).toEqual({ landed: ['a1'], duplicates: [], failed: [] });
    expect(h.state.addItems).toHaveBeenCalledTimes(1);
    const [groupId, directoryId, items] = h.state.addItems.mock.calls[0];
    expect(groupId).toBe('g1');
    expect(directoryId).toBe('d1');
    expect(items[0]).toMatchObject({ name: 'T a1', path: 'https://x.dev/one', type: 'url' });
    // v269: id 带随机后缀，同一条 url 落到不同目录时不会撞车
    expect(items[0].id).toMatch(/^link-a1-[a-z0-9]{4,5}$/);
    expect(h.state.groups[0].directories[0].items).toHaveLength(1);
  });

  it('同一子目录里已有同一链接就跳过，并算 duplicates', async () => {
    h.state.groups[0].directories[0].items.push({
      id: 'keep',
      name: 'old',
      path: 'https://x.dev/one/',
      type: 'url',
      order: 0,
    });
    const out = await landLinkDropItems([item('a1', 'https://x.dev/one#top', target())]);
    expect(out.landed).toEqual([]);
    expect(out.duplicates).toEqual(['a1']);
    expect(h.state.addItems).not.toHaveBeenCalled();
  });

  it('目标子目录不存在 → failed，不写入', async () => {
    const out = await landLinkDropItems([item('a1', 'https://x.dev/one', target({ directoryId: 'gone' }))]);
    expect(out.failed).toHaveLength(1);
    expect(h.state.addItems).not.toHaveBeenCalled();
  });

  it('没有 enabled 的落点（已落地 / 无 target）不动', async () => {
    const out = await landLinkDropItems([
      item('a1', 'https://x.dev/one'),
      { ...item('a2', 'https://x.dev/two', target()), landedAt: 123 },
    ]);
    expect(out).toEqual({ landed: [], duplicates: [], failed: [] });
    expect(h.state.addItems).not.toHaveBeenCalled();
  });
});

describe('landLinkDropItems 跨配置', () => {
  it('读存档 → 改 → 写回，不动当前配置', async () => {
    const saved = {
      groups: [{ id: 'g9', name: '别处', directories: [{ id: 'd9', name: '收', order: 0, items: [] }] }],
    };
    vi.mocked(getConfigProfileConfig).mockResolvedValue(saved as any);

    const out = await landLinkDropItems([
      item('b1', 'https://y.dev/z', target({ profileId: 'p-other', groupId: 'g9', directoryId: 'd9' })),
    ]);

    expect(out.landed).toEqual(['b1']);
    expect(h.state.addItems).not.toHaveBeenCalled();
    expect(saveConfigProfileConfig).toHaveBeenCalledTimes(1);
    const [profileId, config] = vi.mocked(saveConfigProfileConfig).mock.calls[0];
    expect(profileId).toBe('p-other');
    expect((config as any).groups[0].directories[0].items).toHaveLength(1);
    // 已保存的对象必须是新对象，别把存档里的同一引用改坏
    expect(saved.groups[0].directories[0].items).toHaveLength(1);
  });

  it('写盘失败 → 从 landed 里撤回，进 failed', async () => {
    vi.mocked(getConfigProfileConfig).mockResolvedValue({
      groups: [{ id: 'g9', name: '别处', directories: [{ id: 'd9', name: '收', order: 0, items: [] }] }],
    } as any);
    vi.mocked(saveConfigProfileConfig).mockRejectedValue(new Error('disk full'));

    const out = await landLinkDropItems([
      item('b1', 'https://y.dev/z', target({ profileId: 'p-other', groupId: 'g9', directoryId: 'd9' })),
    ]);
    expect(out.landed).toEqual([]);
    expect(out.failed).toEqual([{ id: 'b1', url: 'https://y.dev/z', reason: 'disk full' }]);
  });
});
describe('v269 回归', () => {
  it('同一条 url 先后落到两个目录 → 两张卡片 id 不同', async () => {
    h.state.groups[0].directories.push({ id: 'd2', name: '文档', order: 1, items: [] });
    await landLinkDropItems([item('a1', 'https://x.dev/one', target())]);
    await landLinkDropItems([item('a1', 'https://x.dev/one', target({ directoryId: 'd2', directoryName: '文档' }))]);
    const [d1] = h.state.groups[0].directories;
    const d2 = h.state.groups[0].directories[1];
    expect(d1.items).toHaveLength(1);
    expect(d2.items).toHaveLength(1);
    expect(d1.items[0].id).not.toBe(d2.items[0].id);
  });

  it('空链接不落地，记 failed', async () => {
    const out = await landLinkDropItems([item('a1', '   ', target())]);
    expect(out.landed).toEqual([]);
    expect(out.failed).toEqual([{ id: 'a1', url: '   ', reason: '链接是空的' }]);
    expect(h.state.addItems).not.toHaveBeenCalled();
  });
});
