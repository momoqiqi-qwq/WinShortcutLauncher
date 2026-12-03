/**
 * v253: 父目录 / 子目录的 Shift 范围选与 Ctrl 追加选。
 *
 * 导航栏一直是「单选 = 当前显示的内容」的模型（activeGroupId / activeDirectoryId 被二十多处
 * 当成「现在看的是哪个目录」在读），所以多选不能塞进这两个字段里 —— 这里只算「选中集合」，
 * 真正的显示切换仍然走 setActiveGroup / setActiveDirectory。
 *
 * 所有函数都是纯函数，range 的边界全在数组顺序上算，方便单测。
 */

/** 一次点击的语义：普通点、Ctrl 点（切换）、Shift 点（范围）。 */
export type NavSelectMode = 'single' | 'toggle' | 'range';

/** 选中集合 + 范围起点。anchor 记成 'g:<id>' 或 'd:<id>'。 */
export interface NavSelection {
  selectedGroupIds: string[];
  selectedDirectoryIds: string[];
  navSelectionAnchor: string | null;
}

export type NavAnchorKind = 'group' | 'directory';

export function navAnchorKey(kind: NavAnchorKind, id: string): string {
  return `${kind === 'group' ? 'g' : 'd'}:${id}`;
}

export function parseNavAnchor(anchor: string | null | undefined): { kind: NavAnchorKind; id: string } | null {
  if (!anchor) return null;
  const index = anchor.indexOf(':');
  if (index <= 0) return null;
  const flag = anchor.slice(0, index);
  const id = anchor.slice(index + 1);
  if (!id) return null;
  if (flag === 'g') return { kind: 'group', id };
  if (flag === 'd') return { kind: 'directory', id };
  return null;
}

/**
 * 取 from → to 的连续区间（含两端）。from / to 任一不在 list 里就返回空数组 ——
 * 调用方据此退回到「当作普通点一次」。
 */
export function rangeIds(list: string[], from: string, to: string): string[] {
  const a = list.indexOf(from);
  const b = list.indexOf(to);
  if (a < 0 || b < 0) return [];
  const [start, end] = a <= b ? [a, b] : [b, a];
  return list.slice(start, end + 1);
}

/** Ctrl 点：有就摘掉，没有就追加（保持原有顺序，新项加到末尾）。 */
export function toggleId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id];
}
