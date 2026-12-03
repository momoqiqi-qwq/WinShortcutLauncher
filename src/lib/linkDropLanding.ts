import type { Group, ShortcutItem } from '../types';
import { useAppStore } from '../stores/appStore';
import {
  getActiveConfigProfileId,
  getConfigProfileConfig,
  saveConfigProfileConfig,
} from './configProfiles';
import type { LinkDropItem, LinkDropTarget } from './linkDrop';

// v267: 把「带着落点」的收件箱条目真的写进目标子目录。
//
// 两条路：
// - 目标是当前配置 → 走 store 的 addItems，界面立刻长卡片、自动保存会跟着落盘；
// - 目标是别的配置 → 读那份存档、改、写回（不切配置、不动当前工作区）。
//
// 去重按「归一化 url」在目标子目录里比：同目录里已有的链接不再塞第二张卡。

/** url 归一化（只用于去重比较，不改写真正存下来的 path）。 */
export function normalizeLinkUrl(raw: string): string {
  const text = (raw ?? '').trim();
  if (!text) return '';
  try {
    const url = new URL(text);
    url.hash = '';
    if (!url.pathname || url.pathname === '/') url.pathname = '/';
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const host = url.hostname.toLowerCase().replace(/^www\./i, '');
    const port =
      (url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')
        ? ''
        : url.port
          ? ':' + url.port
          : '';
    return url.protocol.toLowerCase() + '//' + host + port + path + url.search;
  } catch {
    return text;
  }
}

/** 只留 http(s) 图标：data: 的 base64 会把配置 JSON 撑爆。 */
function iconOf(favicon?: string): string | undefined {
  if (!favicon) return undefined;
  return /^https?:\/\//i.test(favicon) ? favicon : undefined;
}

function toShortcutItem(entry: LinkDropItem, order: number): ShortcutItem {
  // v269: id 不能再只由收件箱条目 id 派生 —— 同一条 url 先后发到两个目录时
  // 收件箱里是同一行（Rust 按 url 合并），两个目录会拿到同一个 "link-a1"，
  // 卡片 id 撞车会让按 id 找卡片的操作摸到另一张。加一段随机后缀。
  const nonce = Math.random().toString(36).slice(2, 7);
  return {
    id: 'link-' + entry.id + '-' + nonce,
    name: (entry.title || '').trim() || entry.url,
    path: entry.url,
    type: 'url',
    order,
    icon: iconOf(entry.favicon),
  };
}

function nextOrder(items: ShortcutItem[]): number {
  return items.reduce((max, item) => Math.max(max, Number.isFinite(item.order) ? item.order : 0), -1) + 1;
}

function directoryOf(groups: Group[], target: LinkDropTarget) {
  const group = groups.find((g) => g.id === target.groupId);
  if (!group) return null;
  const directory = group.directories.find((d) => d.id === target.directoryId);
  if (!directory) return null;
  return { group, directory };
}

function urlSet(items: ShortcutItem[]): Set<string> {
  const out = new Set<string>();
  for (const item of items) {
    if (item.type === 'url') out.add(normalizeLinkUrl(item.path));
  }
  return out;
}

export interface LandingOutcome {
  /** 真的写进子目录的收件箱条目 id */
  landed: string[];
  /** 目标子目录里已经有同一个链接，跳过 */
  duplicates: string[];
  /** 目标配置 / 父目录 / 子目录找不到了，或写盘失败 */
  failed: { id: string; url: string; reason: string }[];
}

function targetKey(target: LinkDropTarget): string {
  return [target.profileId ?? '', target.groupId, target.directoryId].join('|');
}

function labelOf(target: LinkDropTarget): string {
  return [target.profileName, target.groupName, target.directoryName].filter(Boolean).join(' / ');
}

export async function landLinkDropItems(items: LinkDropItem[]): Promise<LandingOutcome> {
  const outcome: LandingOutcome = { landed: [], duplicates: [], failed: [] };
  const pending = items.filter((item) => item.target && !item.landedAt);
  if (!pending.length) return outcome;

  // 空链接不落地（Rust 侧本来就会丢掉，这里再兜一层，别把空白卡片塞进目录）。
  const usable: LinkDropItem[] = [];
  for (const item of pending) {
    if (!(item.url ?? '').trim()) {
      outcome.failed.push({ id: item.id, url: item.url, reason: '链接是空的' });
      continue;
    }
    usable.push(item);
  }
  if (!usable.length) return outcome;

  const activeId = getActiveConfigProfileId() ?? '';
  const buckets = new Map<string, { target: LinkDropTarget; items: LinkDropItem[] }>();
  for (const item of usable) {
    const target = item.target as LinkDropTarget;
    const key = targetKey(target);
    const bucket = buckets.get(key);
    if (bucket) bucket.items.push(item);
    else buckets.set(key, { target, items: [item] });
  }

  for (const { target, items: group } of buckets.values()) {
    const profileId = target.profileId || activeId;
    const sameProfile = !profileId || profileId === activeId;

    if (sameProfile) {
      const groups = useAppStore.getState().groups;
      const hit = directoryOf(groups, target);
      if (!hit) {
        group.forEach((item) => outcome.failed.push({ id: item.id, url: item.url, reason: '目录已不存在' }));
        continue;
      }
      const seen = urlSet(hit.directory.items);
      for (const item of group) {
        const key = normalizeLinkUrl(item.url);
        if (key && seen.has(key)) {
          outcome.duplicates.push(item.id);
          continue;
        }
        // 同一个 url 在一次发送里重复出现时，第二次也要算重复。
        if (key) seen.add(key);
        const items = useAppStore.getState().groups;
        const live = directoryOf(items, target);
        if (!live) {
          outcome.failed.push({ id: item.id, url: item.url, reason: '目录已不存在' });
          break;
        }
        useAppStore.getState().addItems(target.groupId, target.directoryId, [
          toShortcutItem(item, nextOrder(live.directory.items)),
        ]);
        outcome.landed.push(item.id);
      }
      continue;
    }

    // 跨配置：读存档 → 改 → 写回
    let config = null;
    try {
      config = await getConfigProfileConfig(profileId);
    } catch {
      config = null;
    }
    if (!config) {
      group.forEach((item) => outcome.failed.push({ id: item.id, url: item.url, reason: '配置已不存在' }));
      continue;
    }
    const hit = directoryOf(config.groups ?? [], target);
    if (!hit) {
      group.forEach((item) => outcome.failed.push({ id: item.id, url: item.url, reason: '目录已不存在' }));
      continue;
    }
    const seen = urlSet(hit.directory.items);
    let changed = false;
    for (const item of group) {
      const key = normalizeLinkUrl(item.url);
      if (key && seen.has(key)) {
        outcome.duplicates.push(item.id);
        continue;
      }
      if (key) seen.add(key);
      hit.directory.items = [
        ...hit.directory.items,
        toShortcutItem(item, nextOrder(hit.directory.items)),
      ];
      outcome.landed.push(item.id);
      changed = true;
    }
    if (changed) {
      try {
        await saveConfigProfileConfig(profileId, config);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        for (const id of outcome.landed.slice()) {
          if (group.some((item) => item.id === id)) {
            outcome.landed = outcome.landed.filter((kept) => kept !== id);
            const item = group.find((it) => it.id === id);
            if (item) outcome.failed.push({ id: item.id, url: item.url, reason });
          }
        }
      }
    }
  }

  return outcome;
}

/** 给提示条用的一句话。 */
export function describeLanding(outcome: LandingOutcome, items: LinkDropItem[]): string | null {
  const byId = new Map(items.map((item) => [item.id, item]));
  const first = outcome.landed[0];
  const label = first ? labelOf((byId.get(first)?.target ?? {}) as LinkDropTarget) : '';
  const parts: string[] = [];
  if (outcome.landed.length) {
    parts.push('已放进「' + label + '」' + outcome.landed.length + ' 条');
  }
  if (outcome.duplicates.length) parts.push(outcome.duplicates.length + ' 条这里已经有了');
  if (outcome.failed.length) parts.push(outcome.failed.length + ' 条落不了地（' + outcome.failed[0].reason + '）');
  return parts.length ? parts.join('，') : null;
}
