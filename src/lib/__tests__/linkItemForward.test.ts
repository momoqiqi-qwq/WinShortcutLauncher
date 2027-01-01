import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Group, ShortcutItem } from '../../types';

const profileConfigs = new Map<string, { groups: unknown }>();
let activeProfileId: string | null = 'profile-active';
const savedConfigs: string[] = [];

vi.mock('../configProfiles', () => ({
  getActiveConfigProfileId: () => activeProfileId,
  getConfigProfileConfig: async (id: string) => profileConfigs.get(id) ?? null,
  saveConfigProfileConfig: async (id: string, config: unknown) => {
    savedConfigs.push(id);
    profileConfigs.set(id, config as { groups: unknown });
    return { id };
  },
}));

const { useAppStore } = await import('../../stores/appStore');
const { invalidateLinkSourceCache, syncDirectoryLinks } = await import('../linkSyncRunner');
const { LINKED_ITEM_PREFIX, isMirroredItemId } = await import('../directoryLinks');

function item(id: string, name: string, order = 0): ShortcutItem {
  return { id, name, path: `C:\\${name}.exe`, type: 'file', order };
}

async function waitFor(check: () => boolean, timeoutMs = 1500) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return check();
}

/** 同配置：主目录里放一个源子目录，再放一个链接子目录指向它。 */
function sameProfileGroups(sourceKind: 'normal' | 'html' = 'normal'): Group[] {
  return [
    {
      id: 'g-src',
      name: '源',
      order: 0,
      directories: [
        {
          id: 'd-src',
          name: '工具',
          order: 0,
          kind: sourceKind,
          ...(sourceKind === 'html' ? { htmlPath: 'C:\\html' } : {}),
          items: [item('i-a', 'A', 0)],
        },
      ],
    },
    {
      id: 'g-main',
      name: '主目录',
      order: 1,
      directories: [
        {
          id: 'd-link',
          name: '工具',
          order: 0,
          kind: 'link',
          link: { profileId: '', groupId: 'g-src', directoryId: 'd-src' },
          items: [],
        },
      ],
    },
  ];
}

function directoryOf(groups: Group[], directoryId: string) {
  return groups.flatMap((group) => group.directories).find((directory) => directory.id === directoryId);
}

describe('v287: 往链接目录添加项目会写进源目录', () => {
  beforeEach(() => {
    profileConfigs.clear();
    savedConfigs.length = 0;
    activeProfileId = 'profile-active';
    invalidateLinkSourceCache();
    useAppStore.setState({ groups: sameProfileGroups() });
  });

  it('同配置链接子目录：源里多一项，链接里以镜像形式出现，本地不留副本', () => {
    useAppStore.getState().addItems('g-main', 'd-link', [item('i-new', '新项目')]);

    const groups = useAppStore.getState().groups;
    const source = directoryOf(groups, 'd-src')!;
    const link = directoryOf(groups, 'd-link')!;

    expect(source.items.map((entry) => entry.id)).toEqual(['i-a', 'i-new']);
    expect(link.items.length).toBe(2);
    expect(link.items.some((entry) => entry.id === 'i-new')).toBe(false);
    expect(link.items.every((entry) => isMirroredItemId(entry.id))).toBe(true);
    expect(link.items.some((entry) => entry.id === `${LINKED_ITEM_PREFIX}d:d-link:i-new`)).toBe(true);
    expect(link.items.map((entry) => entry.name)).toEqual(['A', '新项目']);
  });

  it('源不是普通目录（html）时不转发，退回本地添加', () => {
    useAppStore.setState({ groups: sameProfileGroups('html') });
    useAppStore.getState().addItems('g-main', 'd-link', [item('i-new', '新项目')]);

    const groups = useAppStore.getState().groups;
    expect(directoryOf(groups, 'd-src')!.items.map((entry) => entry.id)).toEqual(['i-a']);
    expect(directoryOf(groups, 'd-link')!.items.map((entry) => entry.id)).toEqual(['i-new']);
  });

  it('普通目录照旧只加自己，不碰别人', () => {
    useAppStore.getState().addItems('g-src', 'd-src', [item('i-new', '新项目')]);
    const groups = useAppStore.getState().groups;
    expect(directoryOf(groups, 'd-src')!.items.map((entry) => entry.id)).toEqual(['i-a', 'i-new']);
    expect(directoryOf(groups, 'd-link')!.items).toEqual([]);
  });

  it('链接父目录里镜像出来的子目录：写进源父目录下的源子目录', async () => {
    useAppStore.setState({
      groups: [
        {
          id: 'g-src',
          name: '源',
          order: 0,
          directories: [
            { id: 'd-src', name: '工具', order: 0, kind: 'normal', items: [item('i-a', 'A', 0)] },
          ],
        },
        {
          id: 'g-mirror',
          name: '源',
          order: 1,
          link: { profileId: '', groupId: 'g-src' },
          directories: [],
        },
      ],
    });
    await syncDirectoryLinks();

    const mirroredId = useAppStore
      .getState()
      .groups.find((group) => group.id === 'g-mirror')!
      .directories[0].id;
    expect(mirroredId.startsWith('linkdir:')).toBe(true);

    useAppStore.getState().addItems('g-mirror', mirroredId, [item('i-new', '新项目')]);

    const groups = useAppStore.getState().groups;
    expect(directoryOf(groups, 'd-src')!.items.map((entry) => entry.id)).toEqual(['i-a', 'i-new']);
    const mirrored = directoryOf(groups, mirroredId)!;
    expect(mirrored.items.length).toBe(2);
    expect(mirrored.items.every((entry) => isMirroredItemId(entry.id))).toBe(true);
  });

  it('跨配置源：写回那份存档，再同步进链接目录', async () => {
    profileConfigs.set('profile-src', {
      groups: [
        {
          id: 'g-src',
          name: '源',
          order: 0,
          directories: [{ id: 'd-src', name: '工具', order: 0, kind: 'normal', items: [item('i-a', 'A', 0)] }],
        },
      ],
    });
    useAppStore.setState({
      groups: [
        {
          id: 'g-main',
          name: '主目录',
          order: 0,
          directories: [
            {
              id: 'd-link',
              name: '工具',
              order: 0,
              kind: 'link',
              link: { profileId: 'profile-src', groupId: 'g-src', directoryId: 'd-src' },
              items: [],
            },
          ],
        },
      ],
    });

    useAppStore.getState().addItems('g-main', 'd-link', [item('i-new', '新项目')]);

    const synced = await waitFor(() => (directoryOf(useAppStore.getState().groups, 'd-link')?.items.length ?? 0) === 2);
    expect(synced).toBe(true);
    expect(savedConfigs).toEqual(['profile-src']);

    const savedGroups = profileConfigs.get('profile-src')!.groups as Group[];
    expect(directoryOf(savedGroups, 'd-src')!.items.map((entry) => entry.id)).toEqual(['i-a', 'i-new']);
    const link = directoryOf(useAppStore.getState().groups, 'd-link')!;
    expect(link.items.every((entry) => isMirroredItemId(entry.id))).toBe(true);
  });
});
