import { useAppStore } from '../stores/appStore';
import {
  getActiveConfigProfileId,
  getConfigProfileConfig,
  listConfigProfiles,
} from './configProfiles';
import {
  setTargets,
  type LinkTargetDirectory,
  type LinkTargetGroup,
  type LinkTargetProfile,
} from './linkDrop';

// v267: 把「配置 → 父目录 · 子目录」树推给 Link Drop 接收端。
//
// 为什么由前端推：配置档案存在 WebView 的 IndexedDB 里（Rust 侧读不到），
// 而扩展只能透过本地 WebSocket 说话。所以前端在启动、配置变化、扩展刚连上时
// 各推一次完整的小树（只有 id / 名字 / 条目数，几十 KB 以内）。

/** 非当前配置的树缓存：key = 配置 id，按 updatedAt 判新旧。 */
const profileCache = new Map<string, { updatedAt: number; groups: LinkTargetGroup[] }>();

function toDirectories(group: { directories: { id: string; name: string; items: unknown[] }[] }): LinkTargetDirectory[] {
  return group.directories.map((dir) => ({ id: dir.id, name: dir.name, count: dir.items.length }));
}

function toGroups(groups: { id: string; name: string; directories: { id: string; name: string; items: unknown[] }[] }[]): LinkTargetGroup[] {
  return groups
    .map((group) => ({ id: group.id, name: group.name, directories: toDirectories(group) }))
    .filter((group) => group.directories.length > 0);
}

/** 非当前配置：从 IndexedDB 里读那份已保存的配置，按 updatedAt 缓存。 */
async function groupsOfProfile(id: string, updatedAt: number): Promise<LinkTargetGroup[]> {
  const hit = profileCache.get(id);
  if (hit && hit.updatedAt >= updatedAt) return hit.groups;
  try {
    const config = await getConfigProfileConfig(id);
    if (!config) return [];
    const groups = toGroups(config.groups ?? []);
    profileCache.set(id, { updatedAt, groups });
    return groups;
  } catch {
    return [];
  }
}

/** 组一份完整的目标树（当前配置用内存里的最新值，别的配置读存档）。 */
export async function collectLinkDropTargets(): Promise<LinkTargetProfile[]> {
  const activeId = getActiveConfigProfileId() ?? '';
  const liveGroups = toGroups(useAppStore.getState().groups);
  const out: LinkTargetProfile[] = [];
  let activePlaced = false;

  let metas: { id: string; name: string; updatedAt: number }[] = [];
  try {
    metas = await listConfigProfiles();
  } catch {
    metas = [];
  }

  for (const meta of metas) {
    if (meta.id === activeId) {
      activePlaced = true;
      out.push({ id: meta.id, name: meta.name, groups: liveGroups });
      continue;
    }
    const groups = await groupsOfProfile(meta.id, meta.updatedAt);
    out.push({ id: meta.id, name: meta.name, groups });
  }

  // 还没存过任何配置档案（首次运行 / 只在内存里改过）时，把当前这棵树当成「当前配置」。
  if (!activePlaced) {
    out.unshift({ id: activeId, name: '当前配置', groups: liveGroups });
  }

  // 缓存里留着已经删掉的配置会越滚越大，但也别每次全清 —— 只清不在 metas 里的。
  const alive = new Set(metas.map((meta) => meta.id));
  for (const key of profileCache.keys()) {
    if (!alive.has(key)) profileCache.delete(key);
  }

  return out.filter((profile) => profile.groups.length > 0);
}

let publishing = false;
let lastSignature = '';

/** 推一次；内容没变就不重复发（配置树在多数回合里是一样的）。 */
export async function publishLinkDropTargets(force = false): Promise<number> {
  if (publishing) return 0;
  publishing = true;
  try {
    const profiles = await collectLinkDropTargets();
    const signature = JSON.stringify(profiles.map((p) => [p.id, p.name, p.groups.map((g) => [g.id, g.name, g.directories.map((d) => [d.id, d.name, d.count])])]));
    if (!force && signature === lastSignature) return profiles.length;
    const pushed = await setTargets(profiles);
    // 送失败（-1）就别记签名，下次内容相同也要重推一次。
    if (pushed >= 0) lastSignature = signature;
    return pushed;
  } finally {
    publishing = false;
  }
}

let unsubscribe: (() => void) | null = null;
let debounceTimer = 0;

/**
 * 跟着配置变化持续同步：groups 变一次（切换配置、增删分组 / 目录）就重推，
 * 600ms 防抖 —— 拖拽排序时会连发很多次。
 */
export function startLinkDropTargetSync(): () => void {
  if (unsubscribe) return unsubscribe;
  void publishLinkDropTargets(true);
  unsubscribe = useAppStore.subscribe((state, prev) => {
    if (state.groups === prev.groups) return;
    if (debounceTimer) window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      debounceTimer = 0;
      void publishLinkDropTargets(true);
    }, 600);
  });
  return () => {
    if (debounceTimer) window.clearTimeout(debounceTimer);
    debounceTimer = 0;
    unsubscribe?.();
    unsubscribe = null;
  };
}
