import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig, Group } from '../../../types';

const profileConfigs = new Map<string, { groups: unknown }>();
let activeProfileId: string | null = 'profile-active';

vi.mock('../../../lib/configProfiles', () => ({
  getActiveConfigProfileId: () => activeProfileId,
  getConfigProfileConfig: async (id: string) => profileConfigs.get(id) ?? null,
}));

const { useAppStore } = await import('../../appStore');
const { syncDirectoryLinks, invalidateLinkSourceCache } = await import('../../../lib/linkSyncRunner');
const { isMirroredDirectoryId, isMirroredItemId } = await import('../../../lib/directoryLinks');

const SOURCE_PROFILE = 'profile-src';

function sourceGroups(): Group[] {
  return [
    {
      id: 'g-src',
      name: '工作',
      order: 0,
      directories: [
        {
          id: 'd-src-tools',
          name: '工具',
          order: 0,
          kind: 'normal',
          items: [
            { id: 'i-src-vscode', name: 'VSCode', path: 'C:\\VSCode.exe', type: 'file', order: 0 },
            { id: 'i-src-git', name: 'Git', path: 'C:\\Git.exe', type: 'file', order: 1 },
          ],
        },
      ],
    },
  ];
}

function resetStore() {
  const groups: Group[] = [
    {
      id: 'g-main',
      name: '主目录',
      order: 0,
      directories: [{ id: 'd-local', name: '本地', order: 0, kind: 'normal', items: [] }],
    },
  ];
  useAppStore.setState({ groups, activeGroupId: 'g-main', activeDirectoryId: 'd-local' });
}

async function waitFor(check: () => boolean, timeoutMs = 1500) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return check();
}

function linkDirectory() {
  return useAppStore
    .getState()
    .groups.flatMap((group) => group.directories)
    .find((directory) => directory.kind === 'link');
}

describe('链接子目录 / 链接父目录：跨配置生效', () => {
  beforeEach(() => {
    profileConfigs.clear();
    profileConfigs.set(SOURCE_PROFILE, { groups: sourceGroups() });
    activeProfileId = 'profile-active';
    invalidateLinkSourceCache();
    resetStore();
  });

  it('读取链接源时切换配置，旧目录树不会写回新工作区', async () => {
    useAppStore.getState().addLinkedDirectory('g-main', {
      profileId: SOURCE_PROFILE,
      groupId: 'g-src',
      directoryId: 'd-src-tools',
    });
    const running = syncDirectoryLinks();
    activeProfileId = 'other';
    resetStore();
    const fresh = useAppStore.getState().groups;
    await running;
    expect(useAppStore.getState().groups).toBe(fresh);
    expect(linkDirectory()).toBeUndefined();
  });

  it('新建链接子目录后，另一个配置里的项目会同步进来', async () => {
    const directoryId = useAppStore.getState().addLinkedDirectory('g-main', {
      profileId: SOURCE_PROFILE,
      profileName: '源配置',
      groupId: 'g-src',
      directoryId: 'd-src-tools',
    });
    expect(directoryId).toBeTruthy();

    const synced = await waitFor(() => (linkDirectory()?.items.length ?? 0) === 2);
    expect(synced).toBe(true);

    const target = linkDirectory()!;
    expect(target.name).toBe('工具');
    expect(target.items.map((item) => item.name)).toEqual(['VSCode', 'Git']);
    expect(target.items.every((item) => isMirroredItemId(item.id))).toBe(true);
    expect(target.link).toEqual({
      profileId: SOURCE_PROFILE,
      profileName: '源配置',
      // v256: 同步时顺手把源路径快照写回去，菜单里就能显示「源配置 › 工作 › 工具」。
      sourceLabel: '工作 › 工具',
      groupId: 'g-src',
      directoryId: 'd-src-tools',
    });
  });

  it('源配置里改了内容，链接会跟着更新（跨配置同步）', async () => {
    useAppStore.getState().addLinkedDirectory('g-main', {
      profileId: SOURCE_PROFILE,
      groupId: 'g-src',
      directoryId: 'd-src-tools',
    });
    await waitFor(() => (linkDirectory()?.items.length ?? 0) === 2);

    const nextSource = sourceGroups();
    nextSource[0].directories[0].name = '常用工具';
    nextSource[0].directories[0].items = [
      { id: 'i-src-zed', name: 'Zed', path: 'C:\\Zed.exe', type: 'file', order: 0 },
    ];
    profileConfigs.set(SOURCE_PROFILE, { groups: nextSource });
    invalidateLinkSourceCache();
    // 真实运行时由 useDirectoryLinkSync 的轮询 / 聚焦触发；这里手动触发一次同步。
    await useAppStore.getState().syncLinks();
    expect(linkDirectory()!.name).toBe('常用工具');
    expect(linkDirectory()!.items.map((item) => item.name)).toEqual(['Zed']);
  });

  it.each(['notes', 'startMenu', 'mapped', 'html', 'all'] as const)('特殊源 %s 支持同步、重载及解除链接', async (kind) => {
    const source = sourceGroups();
    Object.assign(source[0].directories[0], { kind, note: '来自源的便签', mappedPath: 'C:\\Files', htmlPath: 'C:\\Pages' });
    profileConfigs.set(SOURCE_PROFILE, { groups: source });
    const id = useAppStore.getState().addLinkedDirectory('g-main', {
      profileId: SOURCE_PROFILE, groupId: 'g-src', directoryId: 'd-src-tools',
    })!;
    expect(await waitFor(() => linkDirectory()?.linkKind === kind)).toBe(true);
    const exported = JSON.parse(JSON.stringify(useAppStore.getState().exportConfig()));
    useAppStore.getState().importConfig(exported);
    expect(linkDirectory()?.linkKind).toBe(kind);
    useAppStore.getState().renameDirectory(id, '自己的名称');
    await useAppStore.getState().syncLinks();
    expect(linkDirectory()?.name).toBe('自己的名称');
    expect(useAppStore.getState().detachLink({ kind:'directory', id })).toBe(true);
    const detached = useAppStore.getState().groups[0].directories.find(entry => entry.id === id)!;
    expect(detached.kind).toBe(kind === 'all' ? 'normal' : kind);
    expect(detached.link).toBeUndefined();
    expect(detached.linkKind).toBeUndefined();
  });

  it('链接父目录把源父目录的整组子目录搬过来', async () => {
    const groupId = useAppStore.getState().addLinkedGroup({
      profileId: SOURCE_PROFILE,
      groupId: 'g-src',
    });
    expect(groupId).toBeTruthy();

    const synced = await waitFor(() => {
      const group = useAppStore.getState().groups.find((entry) => entry.id === groupId);
      return Boolean(group?.directories.some((directory) => isMirroredDirectoryId(directory.id)));
    });
    expect(synced).toBe(true);

    const group = useAppStore.getState().groups.find((entry) => entry.id === groupId)!;
    expect(group.name).toBe('工作');
    expect(group.directories.map((directory) => directory.name)).toEqual(['工具']);
    expect(group.directories[0].items.map((item) => item.name)).toEqual(['VSCode', 'Git']);
    // 占位子目录已被真实内容顶掉。
    expect(group.directories.some((directory) => directory.id.startsWith('linkpending:'))).toBe(false);
  });

  it('切换配置时（exportConfig → importConfig）链接来源不丢', () => {
    useAppStore.getState().addLinkedDirectory('g-main', {
      profileId: SOURCE_PROFILE,
      profileName: '源配置',
      groupId: 'g-src',
      directoryId: 'd-src-tools',
    });
    const exported = useAppStore.getState().exportConfig() as AppConfig;
    const serialized = JSON.parse(JSON.stringify(exported)) as AppConfig;
    const link = serialized.groups
      .flatMap((group) => group.directories)
      .find((directory) => directory.kind === 'link');
    expect(link?.link?.groupId).toBe('g-src');
    expect(link?.link?.directoryId).toBe('d-src-tools');

    // 再导回来（模拟切走再切回），链接仍在，并且还能继续同步。
    useAppStore.getState().importConfig(serialized);
    expect(linkDirectory()?.link?.profileId).toBe(SOURCE_PROFILE);
  });

  it('链接子目录改名只改显示名：同步不会顶回源名称，源子目录仍是原名', async () => {
    useAppStore.getState().addLinkedDirectory('g-main', {
      profileId: SOURCE_PROFILE,
      groupId: 'g-src',
      directoryId: 'd-src-tools',
    });
    await waitFor(() => (linkDirectory()?.items.length ?? 0) === 2);

    const target = linkDirectory()!;
    useAppStore.getState().renameDirectory(target.id, '我的工具');
    expect(linkDirectory()!.name).toBe('我的工具');
    expect(linkDirectory()!.linkNameOverride).toBe('我的工具');

    // 源配置里的那个子目录没被改名。
    const sourceDirectory = (profileConfigs.get(SOURCE_PROFILE) as { groups: Group[] }).groups[0].directories[0];
    expect(sourceDirectory.name).toBe('工具');

    // 真实运行时由链路同步反复触发；这里手动再同步一次，名字不能被源顶回去。
    await useAppStore.getState().syncLinks();
    expect(linkDirectory()!.name).toBe('我的工具');

    // 源改了名也不影响已经起好的显示名（名字归用户，内容归源）。
    const nextSource = sourceGroups();
    nextSource[0].directories[0].name = '常用工具';
    profileConfigs.set(SOURCE_PROFILE, { groups: nextSource });
    invalidateLinkSourceCache();
    await useAppStore.getState().syncLinks();
    expect(linkDirectory()!.name).toBe('我的工具');
    expect(linkDirectory()!.items.map((item) => item.name)).toEqual(['VSCode', 'Git']);
  });

  it('清掉显示名覆盖后，链接子目录回到跟随源名称', async () => {
    useAppStore.getState().addLinkedDirectory('g-main', {
      profileId: SOURCE_PROFILE,
      groupId: 'g-src',
      directoryId: 'd-src-tools',
    });
    await waitFor(() => (linkDirectory()?.items.length ?? 0) === 2);

    const directoryId = linkDirectory()!.id;
    useAppStore.getState().renameDirectory(directoryId, '我的工具');
    useAppStore.getState().clearDirectoryLinkName(directoryId);
    expect(linkDirectory()!.linkNameOverride).toBeUndefined();

    await useAppStore.getState().syncLinks();
    expect(linkDirectory()!.name).toBe('工具');
  });

  it('链接父目录里镜像出来的子目录也能改名，同步后仍保留', async () => {
    const groupId = useAppStore.getState().addLinkedGroup({
      profileId: SOURCE_PROFILE,
      groupId: 'g-src',
    })!;
    const synced = await waitFor(() => {
      const group = useAppStore.getState().groups.find((entry) => entry.id === groupId);
      return Boolean(group?.directories.some((directory) => isMirroredDirectoryId(directory.id)));
    });
    expect(synced).toBe(true);

    const mirrored = useAppStore
      .getState()
      .groups.find((entry) => entry.id === groupId)!
      .directories.find((directory) => isMirroredDirectoryId(directory.id))!;

    useAppStore.getState().renameDirectory(mirrored.id, '我的工具');

    let group = useAppStore.getState().groups.find((entry) => entry.id === groupId)!;
    expect(group.directories.find((directory) => directory.id === mirrored.id)!.name).toBe('我的工具');
    // 覆盖记在父目录上（key 是源子目录 id），源子目录本身没被改。
    expect(group.linkDirectoryNames).toEqual({ 'd-src-tools': '我的工具' });
    const sourceDirectory = (profileConfigs.get(SOURCE_PROFILE) as { groups: Group[] }).groups[0].directories[0];
    expect(sourceDirectory.name).toBe('工具');

    await useAppStore.getState().syncLinks();
    group = useAppStore.getState().groups.find((entry) => entry.id === groupId)!;
    expect(group.directories.find((directory) => directory.id === mirrored.id)!.name).toBe('我的工具');

    // 撤掉覆盖：镜像子目录重新跟着源名字。
    useAppStore.getState().clearDirectoryLinkName(mirrored.id);
    await useAppStore.getState().syncLinks();
    group = useAppStore.getState().groups.find((entry) => entry.id === groupId)!;
    expect(group.directories.find((directory) => directory.id === mirrored.id)!.name).toBe('工具');
    expect(group.linkDirectoryNames).toBeUndefined();
  });

  it('链接父目录改名只改显示名，同步后仍是自己起的名字', async () => {
    const groupId = useAppStore.getState().addLinkedGroup({
      profileId: SOURCE_PROFILE,
      groupId: 'g-src',
    })!;
    await waitFor(() => {
      const group = useAppStore.getState().groups.find((entry) => entry.id === groupId);
      return Boolean(group?.directories.some((directory) => isMirroredDirectoryId(directory.id)));
    });

    useAppStore.getState().renameGroup(groupId, '我的工作');
    await useAppStore.getState().syncLinks();
    expect(useAppStore.getState().groups.find((entry) => entry.id === groupId)!.name).toBe('我的工作');
    const sourceGroup = (profileConfigs.get(SOURCE_PROFILE) as { groups: Group[] }).groups[0];
    expect(sourceGroup.name).toBe('工作');

    useAppStore.getState().clearGroupLinkName(groupId);
    await useAppStore.getState().syncLinks();
    expect(useAppStore.getState().groups.find((entry) => entry.id === groupId)!.name).toBe('工作');
  });

  it('解除链接后内容留在原地，但不再跟随源', async () => {
    useAppStore.getState().addLinkedDirectory('g-main', {
      profileId: SOURCE_PROFILE,
      groupId: 'g-src',
      directoryId: 'd-src-tools',
    });
    await waitFor(() => (linkDirectory()?.items.length ?? 0) === 2);

    const directoryId = linkDirectory()!.id;
    expect(useAppStore.getState().detachLink({ kind: 'directory', id: directoryId })).toBe(true);
    const detached = useAppStore
      .getState()
      .groups.flatMap((group) => group.directories)
      .find((directory) => directory.id === directoryId)!;
    expect(detached.kind).toBe('normal');
    expect(detached.link).toBeUndefined();
    expect(detached.items.map((item) => item.name)).toEqual(['VSCode', 'Git']);

    const nextSource = sourceGroups();
    nextSource[0].directories[0].items = [];
    profileConfigs.set(SOURCE_PROFILE, { groups: nextSource });
    invalidateLinkSourceCache();
    await syncDirectoryLinks();
    const after = useAppStore
      .getState()
      .groups.flatMap((group) => group.directories)
      .find((directory) => directory.id === directoryId)!;
    expect(after.items.map((item) => item.name)).toEqual(['VSCode', 'Git']);
  });
});
