import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useSyncExternalStore } from 'react';

// v260: 「Link Drop 收件箱」的共享状态。
// Rust 侧每变一次数据就 emit 一次全量快照（link-drop:state），这里只负责缓存 + 通知 React。
// 数据量上限 500 条，全量快照比增量 diff 简单得多，也不会漏更新。

export type LinkDropSourceType = 'tab' | 'bookmark';

/**
 * v267: 这条链接要去哪儿 —— 配置档案 → 父目录（分组） → 子目录。
 *
 * 名字都是发送那一刻的快照：配置或目录之后被改名 / 删掉，收件箱里还看得出它原本想去哪儿。
 * `profileId` 为空串表示「当前配置」。
 */
export interface LinkDropTarget {
  profileId: string;
  profileName: string;
  groupId: string;
  groupName: string;
  directoryId: string;
  directoryName: string;
}

export interface LinkTargetDirectory {
  id: string;
  name: string;
  count: number;
}

export interface LinkTargetGroup {
  id: string;
  name: string;
  directories: LinkTargetDirectory[];
}

export interface LinkTargetProfile {
  id: string;
  name: string;
  groups: LinkTargetGroup[];
}

export interface LinkDropItem {
  id: string;
  url: string;
  title: string;
  favicon?: string;
  sourceType: LinkDropSourceType | string;
  /** 书签路径，例如「书签栏 / 设计 / 灵感」 */
  sourceLabel?: string;
  capturedAt: string;
  receivedAt: number;
  read: boolean;
  /** v267: 发送时选定的落点；没有就是「只进收件箱」。 */
  target?: LinkDropTarget;
  /** v267: 已经写进目标子目录的时间戳（落过地的条目才能有）。 */
  landedAt?: number;
}

export interface LinkDropSnapshot {
  running: boolean;
  port: number;
  clients: number;
  items: LinkDropItem[];
  unread: number;
  lastError?: string;
  storePath: string;
  connectedAt?: number;
  /** v267: 可落地的配置数量（>0 时扩展会弹「配置 / 父目录 / 子目录」三级选择）。 */
  targetProfiles?: number;
}

const EMPTY: LinkDropSnapshot = {
  running: false,
  port: 8790,
  clients: 0,
  items: [],
  unread: 0,
  storePath: '',
};

let snapshot: LinkDropSnapshot = EMPTY;
const listeners = new Set<() => void>();
let started = false;

// v281: Rust 每次都整份发过来，但内容常常一个字都没变（客户端数重算、重复 refresh）。
// 逐字段比一遍，真变了才唤醒订阅者 —— 否则一次事件就让顶栏、面板、落地钩子各白渲染一轮。
function sameItems(a: LinkDropItem[], b: LinkDropItem[]) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (x === y) continue;
    if (
      x.id !== y.id ||
      x.url !== y.url ||
      x.title !== y.title ||
      x.favicon !== y.favicon ||
      x.read !== y.read ||
      x.receivedAt !== y.receivedAt ||
      x.landedAt !== y.landedAt ||
      x.sourceLabel !== y.sourceLabel ||
      x.target?.directoryId !== y.target?.directoryId
    ) {
      return false;
    }
  }
  return true;
}

function sameSnapshot(a: LinkDropSnapshot, b: LinkDropSnapshot) {
  return (
    a.running === b.running &&
    a.port === b.port &&
    a.clients === b.clients &&
    a.unread === b.unread &&
    a.storePath === b.storePath &&
    a.connectedAt === b.connectedAt &&
    a.targetProfiles === b.targetProfiles &&
    a.lastError === b.lastError &&
    sameItems(a.items, b.items)
  );
}

function publish(next: LinkDropSnapshot) {
  if (sameSnapshot(snapshot, next)) return;
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void ensureStarted();
  return () => {
    listeners.delete(listener);
  };
}

async function ensureStarted() {
  if (started) return;
  started = true;
  try {
    await listen<LinkDropSnapshot>('link-drop:state', (event) => {
      if (event.payload) publish(event.payload);
    });
  } catch {
    // vite dev（没有 Tauri 运行时）里 listen 会失败，忽略即可。
  }
  await refresh();
}

export function useLinkDrop(): LinkDropSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

/** v281: 只关心未读数的地方（顶栏那个小红点）用它 —— 返回数字，值没变时 React 直接跳过渲染。 */
export function useLinkDropUnread(): number {
  return useSyncExternalStore(subscribe, () => snapshot.unread, () => snapshot.unread);
}

/** v281: 只订阅条目列表本身。 */
export function useLinkDropItems(): LinkDropItem[] {
  return useSyncExternalStore(subscribe, () => snapshot.items, () => snapshot.items);
}

export function getLinkDropSnapshot() {
  return snapshot;
}

export async function refresh() {
  try {
    publish(await invoke<LinkDropSnapshot>('link_drop_state'));
  } catch {
    // 后端没起来（开发模式）时保持空快照
  }
}

export async function markRead(ids: string[]) {
  if (!ids.length) return;
  await invoke('link_drop_mark_read', { ids }).catch(() => undefined);
}

export async function markAllRead() {
  await invoke('link_drop_mark_all_read').catch(() => undefined);
}

export async function removeItems(ids: string[]) {
  if (!ids.length) return;
  await invoke('link_drop_remove', { ids }).catch(() => undefined);
}

export async function clearAll() {
  await invoke('link_drop_clear').catch(() => undefined);
}

/** v267: 把「配置 → 父目录 · 子目录」树推给接收端，扩展选目标时来取。 */
export async function setTargets(profiles: LinkTargetProfile[]): Promise<number> {
  try {
    return await invoke<number>('link_drop_set_targets', { profiles });
  } catch {
    // v269: -1 表示「这次没送到」，跟「送到了但一个配置都没有」(0) 区分开，
    // 否则推失败也会被记成「已经推过这份内容」，之后内容没变就一直不重推。
    return -1;
  }
}

/** v267: 条目已经写进目标子目录，回填「已落地」并标为已读。 */
export async function markLanded(ids: string[]) {
  if (!ids.length) return;
  await invoke('link_drop_mark_landed', { ids }).catch(() => undefined);
}

export function hostOf(url: string) {
  try {
    return new URL(url).host.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

export function formatReceivedAt(ms: number) {
  if (!ms) return '';
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// v263: 「扩展没装上」时的引导。Chrome 157 只在这台机器被企业纳管时才允许策略强装
// 商店之外的扩展（chrome://policy 里会显示 [BLOCKED]），所以启动器改走「加载已解压」：
// 把扩展铺到固定目录 → 打开 chrome://extensions → 用户点三下。
export interface LinkDropExtensionStatus {
  extensionId: string;
  updateUrl: string;
  /** 扩展文件已经落到本地的目录；没落过就是 null */
  stagedPath: string | null;
  stagedVersion: string | null;
  bundledVersion: string | null;
  needsRefresh: boolean;
  chromeInstalled: boolean;
  /** 为什么不能真正一键（给用户看的一句话） */
  policyBlockedReason: string;
}

export interface LinkDropStageResult {
  path: string;
  version: string;
  files: number;
}

export async function extensionStatus(): Promise<LinkDropExtensionStatus | null> {
  try {
    return await invoke<LinkDropExtensionStatus>('link_drop_extension_status');
  } catch {
    return null;
  }
}

export async function extensionPrepare(): Promise<LinkDropStageResult | null> {
  try {
    return await invoke<LinkDropStageResult>('link_drop_extension_prepare');
  } catch {
    return null;
  }
}

export async function extensionOpenPage(): Promise<boolean> {
  try {
    await invoke<string>('link_drop_extension_open_page');
    return true;
  } catch {
    return false;
  }
}

/** v265: 在资源管理器里打开「已解压的扩展」那个目录；没铺过会先铺。 */
export async function extensionOpenFolder(): Promise<string | null> {
  try {
    return await invoke<string>('link_drop_extension_open_folder');
  } catch {
    return null;
  }
}

// v265: 强制安装策略（注册表 ExtensionInstallForcelist）。两件事要说清：
// 1) 用户级（HKCU）不需要管理员，机器级（HKLM）在低完整性进程里写不进，失败会带 machineError；
// 2) Chrome 137+ 在未纳管的机器上会静默丢掉「非商店」条目，takesEffect 为 false 时只是写了个位。
export interface LinkDropPolicyStatus {
  extensionId: string;
  /** 写进注册表的那串值：<扩展id>;<更新地址> */
  entry: string;
  updateUrl: string;
  userValueName: string | null;
  machineValueName: string | null;
  applied: boolean;
  /** 当前更新地址下这条策略会不会真生效（只有商店地址才会） */
  takesEffect: boolean;
  note: string;
  machineError: string | null;
}

export async function policyStatus(): Promise<LinkDropPolicyStatus | null> {
  try {
    return await invoke<LinkDropPolicyStatus>('link_drop_extension_policy_status');
  } catch {
    return null;
  }
}

export async function policyApply(): Promise<LinkDropPolicyStatus | null> {
  try {
    return await invoke<LinkDropPolicyStatus>('link_drop_extension_policy_apply');
  } catch {
    return null;
  }
}

export async function policyRemove(): Promise<LinkDropPolicyStatus | null> {
  try {
    return await invoke<LinkDropPolicyStatus>('link_drop_extension_policy_remove');
  } catch {
    return null;
  }
}

export const LINK_DROP_PORT = 8790;
export const LINK_DROP_ENDPOINT = `ws://127.0.0.1:${LINK_DROP_PORT}`;
