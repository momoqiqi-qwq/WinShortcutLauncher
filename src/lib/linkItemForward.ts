import type { Directory, Group, ShortcutItem } from '../types';
import { useAppStore } from '../stores/appStore';
import { normalizeGroups } from '../stores/appStore/normalizers';
import { getActiveConfigProfileId, getConfigProfileConfig, saveConfigProfileConfig } from './configProfiles';
import { applyLinkSources, isMirroredDirectoryId, isPendingLinkDirectoryId, parseMirroredDirectoryId } from './directoryLinks';
import { invalidateLinkSourceCache, syncDirectoryLinks } from './linkSyncRunner';
import { showLauncherNotice } from './notify';
import { reindex } from './sort';

/**
 * v287: 往链接目录里添加项目 → 顺手写进被链接的源目录。
 *
 * 在此之前链接是「单向」的：源里加东西链接里立刻有，但往链接里加的东西只留在本地
 * （同步时当 locals 保留），源那边永远看不到 —— 用户感觉「链接」只有一半。
 *
 * 现在的口径：
 * - 目标子目录是**链接子目录**（kind='link'）→ 写到 `directory.link` 指的源子目录；
 * - 目标子目录是**链接父目录里镜像出来的子目录**（id 形如 `linkdir:g:<owner>:<src>`）
 *   → 写到 `group.link` 指的父目录下那个源子目录；
 * - 源在**当前配置** → 直接改 store 里的源目录，紧接着把镜像重新算一遍，卡片立刻出现；
 * - 源在**其他配置** → 读那份存档、追加、写回（不切配置），再让同步引擎把镜像拉过来；
 * - 源写不进去（源目录被删 / 不是普通目录 / 配置不存在）→ 退回「只加在链接目录本地」，
 *   并提示一次，保证用户点下去的东西不会凭空消失。
 *
 * 写入成功后**不会**在链接目录里留本地副本：镜像同步会把它带进来，留一份就是双卡。
 */

export interface LinkWriteTarget {
  /** 源所在配置 id；空串表示「当前配置」。 */
  profileId: string;
  groupId: string;
  directoryId: string;
}

function findDirectory(groups: Group[], groupId: string, directoryId: string) {
  const group = groups.find((entry) => entry.id === groupId);
  if (!group) return null;
  const directory = group.directories.find((entry) => entry.id === directoryId);
  if (!directory) return null;
  return { group, directory };
}

/**
 * 这个子目录是不是「链接来的」；是的话给出源落点，普通目录返回 null。
 *
 * 自指链接（源就是自己）也返回 null —— 写进去会和自己来回打架。
 */
export function resolveLinkWriteTarget(
  groups: Group[],
  groupId: string,
  directoryId: string,
): LinkWriteTarget | null {
  const hit = findDirectory(groups, groupId, directoryId);
  if (!hit) return null;
  const { group, directory } = hit;

  // 1) 链接子目录本体。
  if (directory.kind === 'link') {
    const ref = directory.link;
    if (!ref?.directoryId) return null;
    if (ref.groupId === groupId && ref.directoryId === directoryId) return null;
    return { profileId: ref.profileId ?? '', groupId: ref.groupId, directoryId: ref.directoryId };
  }

  // 2) 父目录链接里镜像出来的子目录。
  if (isMirroredDirectoryId(directory.id) && group.link) {
    const parsed = parseMirroredDirectoryId(directory.id);
    if (!parsed) return null;
    if (group.link.groupId === groupId && parsed.sourceDirectoryId === directoryId) return null;
    return {
      profileId: group.link.profileId ?? '',
      groupId: group.link.groupId,
      directoryId: parsed.sourceDirectoryId,
    };
  }

  return null;
}

/** 只有普通目录有 items 集合；notes / html / mapped / startMenu / all 都装不了项目。 */
function writableSource(groups: Group[], target: LinkWriteTarget): boolean {
  const hit = findDirectory(groups, target.groupId, target.directoryId);
  if (!hit) return false;
  const { directory } = hit;
  // 镜像出来的子目录每次同步都会整条重建，写进去会被下一次同步抹掉 —— 当成不可写。
  if (isMirroredDirectoryId(directory.id) || isPendingLinkDirectoryId(directory.id)) return false;
  return (directory.kind ?? 'normal') === 'normal';
}

function withAppendedItems(directory: Directory, items: ShortcutItem[]): Directory {
  return { ...directory, kind: directory.kind ?? 'normal', items: reindex([...directory.items, ...items]) };
}

function appendInto(groups: Group[], target: LinkWriteTarget, items: ShortcutItem[]): Group[] {
  return groups.map((group) => (
    group.id !== target.groupId
      ? group
      : {
        ...group,
        directories: group.directories.map((directory) => (
          directory.id === target.directoryId ? withAppendedItems(directory, items) : directory
        )),
      }
  ));
}

/** 同配置：改 store 里的源目录，然后立刻把镜像重算一遍（不等 60ms 去抖）。 */
function writeActiveProfile(target: LinkWriteTarget, items: ShortcutItem[]): boolean {
  const groups = useAppStore.getState().groups;
  if (!writableSource(groups, target)) return false;
  const nextGroups = appendInto(groups, target, items);
  const activeId = getActiveConfigProfileId() ?? '';
  const mirrored = applyLinkSources(nextGroups, (profileId) => (
    !profileId || profileId === activeId ? nextGroups : undefined
  ));
  useAppStore.setState({ groups: mirrored.changed ? mirrored.groups : nextGroups });
  // 跨配置的链接源不在这次内存同步里，交给同步引擎兜底。
  void syncDirectoryLinks();
  return true;
}

/** 跨配置的写入串起来跑，避免两次添加同时读改写同一份存档时丢一次。 */
let writeQueue: Promise<unknown> = Promise.resolve();

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.then(() => undefined, () => undefined);
  return run;
}

async function writeOtherProfile(target: LinkWriteTarget, items: ShortcutItem[]): Promise<boolean> {
  const config = await getConfigProfileConfig(target.profileId);
  if (!config) return false;
  const groups = normalizeGroups(config.groups);
  if (!writableSource(groups, target)) return false;
  config.groups = appendInto(groups, target, items);
  await saveConfigProfileConfig(target.profileId, config);
  invalidateLinkSourceCache(target.profileId);
  return true;
}

/** 源写不进去时的退路：只加在链接目录本地（同步会把它当 locals 留着）。 */
function appendLocally(groupId: string, directoryId: string, items: ShortcutItem[]) {
  useAppStore.setState((state) => ({ groups: appendInto(state.groups, { profileId: '', groupId, directoryId }, items) }));
}

/**
 * 把 items 转发到链接源。返回 true 表示已接管（调用方别再往本地加）；
 * false 表示这是普通目录 / 源不可写，按原来的逻辑本地添加。
 */
export function forwardItemsToLinkSource(
  groupId: string,
  directoryId: string,
  items: ShortcutItem[],
): boolean {
  if (!items.length) return false;
  const groups = useAppStore.getState().groups;
  const target = resolveLinkWriteTarget(groups, groupId, directoryId);
  if (!target) return false;

  const activeId = getActiveConfigProfileId() ?? '';
  const sameProfile = !target.profileId || target.profileId === activeId;
  if (sameProfile) return writeActiveProfile(target, items);

  const snapshot = items.map((item) => ({ ...item }));
  void enqueueWrite(async () => {
    let ok = false;
    try {
      ok = await writeOtherProfile(target, snapshot);
    } catch {
      ok = false;
    }
    if (ok) {
      await syncDirectoryLinks();
      return;
    }
    appendLocally(groupId, directoryId, snapshot);
    showLauncherNotice('链接源写不进去，这次只加在链接目录里');
  });
  return true;
}
