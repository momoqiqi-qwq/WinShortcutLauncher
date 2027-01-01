import type { Directory, DirectoryKind, DirectoryLinkRef, Group, ShortcutItem } from '../types';

/**
 * v169: 目录链接（链接子目录 / 链接父目录）。
 *
 * 设计要点
 * - 链接**不**在运行时去另一个配置里现读现渲染，而是把源内容**物化**（镜像）进当前配置的
 *   `groups` 里：源里有什么，链接里就有什么，切换配置、重启、离线都看得见。
 * - 镜像出来的子目录 / 项目用派生 id（`linkdir:` / `linkitem:` 前缀），既避免与源配置的 id
 *   撞车（同一份数据被两个配置同时引用），也让「这条是镜像来的」可判断 —— 用户自己在链接里
 *   追加的项目不会被同步删掉。
 * - 同步是幂等的：源没变时 `applyLinkSources` 返回 `changed: false`，不会触发写盘 / 重渲染。
 */

/** 镜像子目录 id 前缀。 */
export const LINKED_DIRECTORY_PREFIX = 'linkdir:';
/** 镜像项目 id 前缀。 */
export const LINKED_ITEM_PREFIX = 'linkitem:';
/** 刚建立、还没同步过的占位子目录 id 前缀（同步成功后会被镜像内容替换）。 */
export const LINK_PENDING_PREFIX = 'linkpending:';

export function isPendingLinkDirectoryId(id: string | undefined): boolean {
  return typeof id === 'string' && id.startsWith(LINK_PENDING_PREFIX);
}

const LINKABLE_DIRECTORY_KINDS: DirectoryKind[] = ['normal', 'notes', 'all', 'startMenu', 'mapped', 'html'];

export function getDirectoryContentKind(directory?: Directory | null): DirectoryKind {
  return directory?.kind === 'link' ? directory.linkKind ?? 'normal' : directory?.kind ?? 'normal';
}

export function isLinkableDirectorySource(directory: Directory): boolean {
  if (isMirroredDirectoryId(directory.id) || isPendingLinkDirectoryId(directory.id)) return false;
  return LINKABLE_DIRECTORY_KINDS.includes((directory.kind ?? 'normal') as DirectoryKind);
}

/** 一条链接记录的 owner key —— 同一个链接实体在多次同步之间要保持稳定。 */
export function linkOwnerKey(scope: 'group' | 'directory', id: string): string {
  return `${scope === 'group' ? 'g' : 'd'}:${id}`;
}

export function linkedDirectoryId(ownerKey: string, sourceDirectoryId: string): string {
  return `${LINKED_DIRECTORY_PREFIX}${ownerKey}:${sourceDirectoryId}`;
}

export function linkedItemId(ownerKey: string, sourceItemId: string): string {
  return `${LINKED_ITEM_PREFIX}${ownerKey}:${sourceItemId}`;
}

export function isMirroredDirectoryId(id: string | undefined): boolean {
  return typeof id === 'string' && id.startsWith(LINKED_DIRECTORY_PREFIX);
}

/** 只有本地普通目录接受项目剪贴板。“全部”可指向同组第一份可写目录。 */
export function localPasteTarget(directory?: Directory, group?: Group) {
  const writable = (dir: Directory) => (dir.kind ?? 'normal') === 'normal'
    && !isMirroredDirectoryId(dir.id) && !isPendingLinkDirectoryId(dir.id);
  if (directory?.kind === 'all') return group?.directories.find(writable);
  return directory && writable(directory) ? directory : undefined;
}

export function isMirroredItemId(id: string | undefined): boolean {
  return typeof id === 'string' && id.startsWith(LINKED_ITEM_PREFIX);
}

/**
 * v182: 把镜像子目录 id 拆成「它属于哪个链接父目录」+「源子目录 id」。
 *
 * id 形如 `linkdir:g:<groupId>:<sourceDirectoryId>`；不是这个形状就返回 null。
 * 改镜像子目录的名字要靠这两个值把覆盖写回父目录的 `linkDirectoryNames`。
 */
export function parseMirroredDirectoryId(
  id: string | undefined,
): { groupId: string; sourceDirectoryId: string } | null {
  if (!isMirroredDirectoryId(id)) return null;
  const parts = (id as string).slice(LINKED_DIRECTORY_PREFIX.length).split(':');
  if (parts.length !== 3 || parts[0] !== 'g') return null;
  const [, groupId, sourceDirectoryId] = parts;
  if (!groupId || !sourceDirectoryId) return null;
  return { groupId, sourceDirectoryId };
}

/** v182: 显示名覆盖只有「真的写了名字」才算数，空白等于跟随源。 */
function cleanNameOverride(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function mirrorItems(items: ShortcutItem[], ownerKey: string): ShortcutItem[] {
  // 已经是镜像出来的项目不再镜像（防止链接指向自己 / 指向另一个链接时 id 前缀层层叠加）。
  return items
    .filter((item) => !isMirroredItemId(item.id))
    .map((item, index) => ({
      ...item,
      id: linkedItemId(ownerKey, item.id),
      order: index,
    }));
}

/**
 * 把一个源子目录镜像成当前配置里的子目录（内容只读语义：源变即覆盖）。
 *
 * v182：名字例外 —— 用户在链接里改过名（`nameOverride`）就用用户的名字，
 * 源子目录那边保持原名，两边互不影响。
 */
export function mirrorDirectory(
  source: Directory,
  ownerKey: string,
  order: number,
  nameOverride?: string,
): Directory {
  const isNotes = source.kind === 'notes';
  return {
    id: linkedDirectoryId(ownerKey, source.id),
    name: cleanNameOverride(nameOverride) ?? source.name,
    order,
    kind: isNotes ? 'notes' : 'normal',
    ...(isNotes && source.note ? { note: source.note } : {}),
    ...(isNotes && typeof source.noteShowLineNumbers === 'boolean'
      ? { noteShowLineNumbers: source.noteShowLineNumbers }
      : {}),
    ...(source.display ? { display: { ...source.display } } : {}),
    ...(source.color ? { color: source.color } : {}),
    items: isNotes ? [] : mirrorItems(source.items, ownerKey),
  };
}

/** 父目录链接：镜像源父目录下所有可链接的子目录。`nameOverrides` 的 key 是源子目录 id。 */
export function mirrorGroupDirectories(
  source: Group,
  ownerKey: string,
  nameOverrides?: Record<string, string>,
): Directory[] {
  return source.directories
    .filter(isLinkableDirectorySource)
    .filter((directory) => directory.kind === 'notes' || (directory.kind ?? 'normal') === 'normal')
    .sort((a, b) => a.order - b.order)
    .map((directory, index) => mirrorDirectory(directory, ownerKey, index, nameOverrides?.[directory.id]));
}

/** 同步后「镜像出来的那部分」的内容指纹，用来判断要不要写回 store。 */
function mirroredSignature(directories: Directory[]): string {
  return JSON.stringify(directories.filter((directory) => isMirroredDirectoryId(directory.id)));
}

function mirroredItemSignature(items: ShortcutItem[]): string {
  return JSON.stringify(items.filter((item) => isMirroredItemId(item.id)));
}

export interface ApplyLinkResult {
  groups: Group[];
  /** 有内容真的变了（需要写回 store）。 */
  changed: boolean;
  /** 源暂时解析不到的链接数量（配置被删 / 源被删），这些链接保持原样不动。 */
  unresolved: number;
  /** 源存在、但镜像后内容变了的分支数。 */
  updated: number;
}

/**
 * 把链接的源内容同步进 `groups`。
 *
 * @param groups 当前配置的父目录列表
 * @param resolveGroups 按配置 id 取父目录列表；空串代表「当前配置」，返回 undefined 表示取不到
 */
export function applyLinkSources(
  groups: Group[],
  resolveGroups: (profileId: string) => Group[] | undefined,
): ApplyLinkResult {
  let changed = false;
  let unresolved = 0;
  let updated = 0;

  const nextGroups = groups.map((group) => {
    // 1) 父目录链接：目录列表整体跟随源，用户自己加的子目录留在后面。
    if (group.link) {
      const sourceGroups = resolveGroups(group.link.profileId);
      const sourceGroup = sourceGroups?.find((candidate) => candidate.id === group.link?.groupId);
      if (!sourceGroups || !sourceGroup) {
        unresolved += 1;
        return group;
      }
      const ownerKey = linkOwnerKey('group', group.id);
      const mirrored = mirrorGroupDirectories(sourceGroup, ownerKey, group.linkDirectoryNames);
      const locals = group.directories.filter(
        (directory) => !isMirroredDirectoryId(directory.id) && !isPendingLinkDirectoryId(directory.id),
      );
      const merged = [...mirrored, ...locals];
      const nextDirectories = (merged.length
        ? merged
        : [pendingDirectory('空父目录', `${LINK_PENDING_PREFIX}${group.id}`)])
        .map((directory, index) => (
          directory.order === index ? directory : { ...directory, order: index }
        ));
      // v182: 父目录改名也只改显示名 —— 有覆盖就用覆盖，源父目录仍是原名。
      const nextName = cleanNameOverride(group.linkNameOverride) ?? sourceGroup.name;
      const nameChanged = group.name !== nextName;
      const contentChanged = mirroredSignature(nextDirectories) !== mirroredSignature(group.directories);
      if (!nameChanged && !contentChanged) return group;
      changed = true;
      updated += 1;
      return {
        ...group,
        name: nextName,
        directories: nextDirectories,
      };
    }

    // 2) 子目录链接：只换这个子目录的项目列表。
    let groupChanged = false;
    const nextDirectories = group.directories.map((directory) => {
      if (directory.kind !== 'link' || !directory.link) return directory;
      const sourceGroups = resolveGroups(directory.link.profileId);
      const sourceGroup = sourceGroups?.find((candidate) => candidate.id === directory.link?.groupId);
      const sourceDirectory = sourceGroup?.directories.find(
        (candidate) => candidate.id === directory.link?.directoryId,
      );
      if (!sourceGroups || !sourceGroup || !sourceDirectory || !isLinkableDirectorySource(sourceDirectory)) {
        unresolved += 1;
        return directory;
      }
      const ownerKey = linkOwnerKey('directory', directory.id);
      const sourceKind = sourceDirectory.kind ?? 'normal';
      const isNotes = sourceDirectory.kind === 'notes';
      const sourceItems = sourceKind === 'all'
        ? sourceGroup.directories.filter((entry) => (entry.kind ?? 'normal') === 'normal').flatMap((entry) => entry.items)
        : sourceDirectory.items;
      const mirrored = isNotes || ['startMenu', 'mapped', 'html'].includes(sourceKind) ? [] : mirrorItems(sourceItems, ownerKey);
      const locals = directory.items.filter((item) => !isMirroredItemId(item.id));
      const nextItems = [...mirrored, ...locals].map((item, index) => (
        item.order === index ? item : { ...item, order: index }
      ));
      // v182: 链接子目录改名只改显示名，源子目录保持原名。
      const nextName = cleanNameOverride(directory.linkNameOverride) ?? sourceDirectory.name;
      const nameChanged = directory.name !== nextName;
      const keepHtmlAppearance = directory.linkKind === 'html' && sourceKind === 'html'
        && directory.htmlPath === sourceDirectory.htmlPath;
      const special = {
        linkKind: sourceKind as Exclude<DirectoryKind, 'link'>,
        note: isNotes ? sourceDirectory.note ?? '' : '',
        noteShowLineNumbers: isNotes ? directory.linkKind === 'notes' ? directory.noteShowLineNumbers : sourceDirectory.noteShowLineNumbers : undefined,
        mappedPath: sourceKind === 'mapped' ? sourceDirectory.mappedPath : undefined,
        htmlPath: sourceKind === 'html' ? sourceDirectory.htmlPath : undefined,
        htmlCards: sourceKind === 'html' ? keepHtmlAppearance ? directory.htmlCards : sourceDirectory.htmlCards : undefined,
        htmlOrder: sourceKind === 'html' ? keepHtmlAppearance ? directory.htmlOrder : sourceDirectory.htmlOrder : undefined,
        htmlNames: sourceKind === 'html' ? keepHtmlAppearance ? directory.htmlNames : sourceDirectory.htmlNames : undefined,
        htmlColors: sourceKind === 'html' ? keepHtmlAppearance ? directory.htmlColors : sourceDirectory.htmlColors : undefined,
        htmlHidden: sourceKind === 'html' ? keepHtmlAppearance ? directory.htmlHidden : sourceDirectory.htmlHidden : undefined,
        htmlView: sourceKind === 'html' ? keepHtmlAppearance ? directory.htmlView : sourceDirectory.htmlView : undefined,
      };
      const specialChanged = Object.entries(special).some(([key, value]) => (
        JSON.stringify(directory[key as keyof Directory]) !== JSON.stringify(value)
      ));
      const contentChanged = specialChanged || mirroredItemSignature(nextItems) !== mirroredItemSignature(directory.items);
      if (!nameChanged && !contentChanged) return directory;
      groupChanged = true;
      return {
        ...directory,
        name: nextName,
        ...special,
        items: nextItems,
      };
    });
    if (!groupChanged) return group;
    changed = true;
    updated += 1;
    return { ...group, directories: nextDirectories };
  });

  return {
    groups: changed ? nextGroups : groups,
    changed,
    unresolved,
    updated,
  };
}

/** 刚建立、还没同步到的占位子目录（保证父目录不会是空的）。id 必须稳定，否则每次同步都算「变了」。 */
function pendingDirectory(name: string, id: string): Directory {
  return {
    id,
    name,
    order: 0,
    kind: 'normal',
    items: [],
  };
}

/** 新建链接子目录（内容先留空，紧接着由同步填上）。 */
export function createLinkedDirectory(ref: DirectoryLinkRef, name: string, order: number): Directory {
  return {
    id: `dir-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    order,
    kind: 'link',
    link: ref,
    items: [],
  };
}

/** 新建链接父目录（先放一个占位子目录，避免空父目录被判成异常）。 */
export function createLinkedGroup(ref: DirectoryLinkRef, name: string, order: number): Group {
  const groupId = `group-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id: groupId,
    name,
    order,
    link: ref,
    directories: [pendingDirectory('等待同步', `${LINK_PENDING_PREFIX}${groupId}`)],
  };
}

/** 链接的人类可读来源描述，用在菜单 / 提示里。 */
export function describeLinkSource(
  ref: DirectoryLinkRef,
  context?: { groups?: Group[]; activeProfileId?: string },
): string {
  const activeProfileId = context?.activeProfileId ?? '';
  const isCrossProfile = Boolean(ref.profileId) && ref.profileId !== activeProfileId;
  // 跨配置时传进来的 groups 是**当前配置**的，拿它去找源必然找不到 —— 干脆不找。
  const sourceGroups = isCrossProfile ? undefined : context?.groups;
  const group = sourceGroups?.find((entry) => entry.id === ref.groupId);
  const directory = ref.directoryId
    ? group?.directories.find((entry) => entry.id === ref.directoryId)
    : undefined;
  // 同配置链接能拿到实时名字；跨配置的源在别的档案里（读 IndexedDB 是异步的），只能靠建立链接时的快照。
  const livePath = [group?.name, directory?.name].filter(Boolean).join(' › ');
  const snapshot = (ref.sourceLabel ?? '').trim();
  const profileLabel = isCrossProfile
    ? (ref.profileName || '其他配置')
    : '当前配置';
  const withProfile = (path: string) => (isCrossProfile ? `${profileLabel} › ${path}` : path);

  if (livePath) {
    // 父目录还在、指向的子目录被删了 —— 说清楚，别装作正常。
    if (ref.directoryId && group && !directory) {
      return withProfile(`${group.name} › （源子目录已不存在）`);
    }
    return withProfile(livePath);
  }
  if (isCrossProfile) {
    // v256: 跨配置的源本来就不在当前 groups 里，以前一律报「已过期」是误报。
    return withProfile(snapshot || '链接源');
  }
  return snapshot ? `${snapshot}（源已不存在）` : '已过期的链接源';
}

/**
 * v256: 把跨配置链接的源路径快照刷成最新。
 *
 * 老数据（v256 之前建立的链接）没有 `sourceLabel`，菜单里只能看到「链接源」；
 * 源父目录 / 子目录后来改名的，快照也会过期。同步引擎手里正好有目标配置的 groups，
 * 顺手把每个跨配置链接的「父目录 › 子目录」写回去 —— 名字没变就不动引用，保持幂等。
 *
 * 同配置链接不处理：它们的实时名字就在 store 里，不需要快照。
 */
export function refreshLinkSourceLabels(
  groups: Group[],
  resolveGroups: (profileId: string) => Group[] | undefined,
  activeProfileId: string,
): { groups: Group[]; changed: boolean } {
  let changed = false;

  const patchRef = (ref: DirectoryLinkRef | undefined): DirectoryLinkRef | undefined => {
    if (!ref) return ref;
    if (!ref.profileId || ref.profileId === activeProfileId) return ref;
    const sourceGroups = resolveGroups(ref.profileId);
    if (!sourceGroups) return ref;
    const sourceGroup = sourceGroups.find((candidate) => candidate.id === ref.groupId);
    if (!sourceGroup) return ref;
    const sourceDirectory = ref.directoryId
      ? sourceGroup.directories.find((candidate) => candidate.id === ref.directoryId)
      : undefined;
    if (ref.directoryId && !sourceDirectory) return ref;
    const label = [sourceGroup.name, sourceDirectory?.name].filter(Boolean).join(' › ');
    if (!label || ref.sourceLabel === label) return ref;
    return { ...ref, sourceLabel: label };
  };

  const nextGroups = groups.map((group) => {
    let groupChanged = false;
    const nextRef = patchRef(group.link);
    const directories = group.directories.map((directory) => {
      if (directory.kind !== 'link' || !directory.link) return directory;
      const patched = patchRef(directory.link);
      if (patched === directory.link) return directory;
      groupChanged = true;
      return { ...directory, link: patched as DirectoryLinkRef };
    });
    if (nextRef !== group.link) groupChanged = true;
    if (!groupChanged) return group;
    changed = true;
    return { ...group, ...(nextRef ? { link: nextRef } : {}), directories };
  });

  return { groups: changed ? nextGroups : groups, changed };
}

/** 链接是否指向当前配置（同配置链接，改源立刻同步）。 */
export function isSameProfileLink(ref: DirectoryLinkRef, activeProfileId: string): boolean {
  return !ref.profileId || ref.profileId === activeProfileId;
}

/**
 * v184: 在给定分组里解析链接源，供「定位到源子目录」跳转使用。
 *
 * 源分组不存在、或源子目录已经被删时返回 null；父目录链接没有 directoryId，
 * 只回父分组（调用方据此停在父目录）。
 */
export function resolveLinkTarget(
  groups: Group[],
  ref: DirectoryLinkRef,
): { group: Group; directoryId?: string } | null {
  const group = groups.find((entry) => entry.id === ref.groupId);
  if (!group) return null;
  const directoryId = ref.directoryId
    && group.directories.some((directory) => directory.id === ref.directoryId)
    ? ref.directoryId
    : undefined;
  return { group, directoryId };
}
