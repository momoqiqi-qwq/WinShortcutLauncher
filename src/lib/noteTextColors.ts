/**
 * v236: 便签正文的「局部文字颜色」。
 *
 * 便签正文仍然是一个纯 textarea —— 之所以不改成富文本，是因为便签的语义就是
 * 「一段可以直接复制出去的纯文本」：改成 contenteditable 之后复制会带上标签、
 * 行号对齐、拖入网址、+区号补旗、自动保存全都要重写。这里换一条路：
 *
 * - 颜色不写进正文，单独存一份「区间表」：{ start, end, color }（相对正文的偏移量）。
 * - textarea 的文字设为透明，颜色由它下面一层同字体、同内边距的 div 画出来，
 *   两层共用同一个滚动位置 —— 这是 textarea 上做语法高亮的常用做法。
 * - 用户每敲一个字，区间表跟着这个编辑的差值平移（adjustNoteColorRunsForEdit），
 *   所以颜色会跟着文字走，而不是跟着绝对位置走。
 *
 * 数据存在 localStorage（key = yue-note-colors-v1，value = { [directoryId]: run[] }），
 * 不写进 appStore 的设置结构，避免为了几个颜色动便签的数据模型。
 */

export interface NoteColorRun {
  /** 正文里的起始偏移（包含） */
  start: number;
  /** 正文里的结束偏移（不包含） */
  end: number;
  /** #rrggbb */
  color: string;
}

export interface NoteColorPreset {
  color: string;
  label: string;
}

/** 深色底上都能看清的一组颜色，顺序按暖→冷排。 */
export const NOTE_COLOR_PRESETS: NoteColorPreset[] = [
  { color: '#ff6b6b', label: '红' },
  { color: '#ff9f43', label: '橙' },
  { color: '#ffd93d', label: '黄' },
  { color: '#6bd968', label: '绿' },
  { color: '#4dd4e0', label: '青' },
  { color: '#5aa9ff', label: '蓝' },
  { color: '#c084fc', label: '紫' },
  { color: '#ff8ac4', label: '粉' },
  { color: '#a8b3c4', label: '灰' },
];

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
export const NOTE_COLOR_STORAGE_KEY = 'yue-note-colors-v1';

export function isNoteColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value.trim());
}

function clampOffset(value: number, max: number): number {
  const rounded = Math.round(Number(value));
  if (!Number.isFinite(rounded)) return 0;
  return Math.max(0, Math.min(max, rounded));
}

/** 丢掉空白区间、非法颜色、越界偏移，并按 start 排序；相邻同色合并。 */
export function normalizeNoteColorRuns(input: unknown, textLength: number): NoteColorRun[] {
  if (!Array.isArray(input) || textLength <= 0) return [];
  const cleaned: NoteColorRun[] = [];
  input.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const raw = item as Partial<NoteColorRun>;
    if (!isNoteColor(raw.color)) return;
    const start = clampOffset(Number(raw.start), textLength);
    const end = clampOffset(Number(raw.end), textLength);
    if (end <= start) return;
    cleaned.push({ start, end, color: raw.color.toLowerCase() });
  });
  cleaned.sort((a, b) => a.start - b.start || a.end - b.end);

  const merged: NoteColorRun[] = [];
  cleaned.forEach((run) => {
    const last = merged[merged.length - 1];
    if (last && last.end === run.start && last.color === run.color) {
      last.end = run.end;
      return;
    }
    merged.push({ ...run });
  });
  return merged;
}

/**
 * 给 [start, end) 上色（覆盖式）：先把这个范围内的旧颜色切掉，再压上新颜色。
 * 范围外完全不动。返回规范化后的新表。
 */
export function applyNoteColor(
  runs: NoteColorRun[],
  start: number,
  end: number,
  color: string,
  textLength: number,
): NoteColorRun[] {
  const from = clampOffset(start, textLength);
  const to = clampOffset(end, textLength);
  if (to <= from || !isNoteColor(color)) return normalizeNoteColorRuns(runs, textLength);

  const next: NoteColorRun[] = [];
  runs.forEach((run) => {
    if (run.end <= from || run.start >= to) {
      next.push(run);
      return;
    }
    if (run.start < from) next.push({ ...run, end: from });
    if (run.end > to) next.push({ ...run, start: to });
  });
  next.push({ start: from, end: to, color: color.toLowerCase() });
  return normalizeNoteColorRuns(next, textLength);
}

/** 清掉 [start, end) 范围内的颜色（范围外保留）。 */
export function clearNoteColor(
  runs: NoteColorRun[],
  start: number,
  end: number,
  textLength: number,
): NoteColorRun[] {
  const from = clampOffset(start, textLength);
  const to = clampOffset(end, textLength);
  if (to <= from) return normalizeNoteColorRuns(runs, textLength);
  const next: NoteColorRun[] = [];
  runs.forEach((run) => {
    if (run.end <= from || run.start >= to) {
      next.push(run);
      return;
    }
    if (run.start < from) next.push({ ...run, end: from });
    if (run.end > to) next.push({ ...run, start: to });
  });
  return normalizeNoteColorRuns(next, textLength);
}

export interface NoteTextEdit {
  /** 改动起点（旧正文坐标） */
  position: number;
  /** 旧正文里被删掉的长度 */
  removed: number;
  /** 新正文里插入的长度 */
  inserted: number;
}

/** 求「旧正文 → 新正文」的最小编辑区间；完全相同时返回 null。 */
export function diffNoteEdits(previous: string, next: string): NoteTextEdit | null {
  if (previous === next) return null;
  const maxPrefix = Math.min(previous.length, next.length);
  let prefix = 0;
  while (prefix < maxPrefix && previous[prefix] === next[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < maxPrefix - prefix
    && previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  return {
    position: prefix,
    removed: previous.length - prefix - suffix,
    inserted: next.length - prefix - suffix,
  };
}

/**
 * 跟着一次编辑平移颜色区间。规则：
 * - 插入点之后（含起点正好在插入点）的区间整体后移；
 * - 插入点落在区间内部时，区间跟着变长（继续打字仍然是这个颜色）；
 * - 删除跨过的区间被裁短，删空的丢掉。
 */
export function adjustNoteColorRunsForEdit(
  runs: NoteColorRun[],
  edit: NoteTextEdit | null,
  nextLength: number,
): NoteColorRun[] {
  if (!edit) return normalizeNoteColorRuns(runs, nextLength);
  const { position, removed, inserted } = edit;
  const delta = inserted - removed;
  const deleteEnd = position + removed;
  const next: NoteColorRun[] = [];

  runs.forEach((run) => {
    if (removed === 0) {
      if (run.end <= position) {
        next.push({ ...run });
        return;
      }
      if (run.start >= position) {
        next.push({ start: run.start + delta, end: run.end + delta, color: run.color });
        return;
      }
      next.push({ start: run.start, end: run.end + delta, color: run.color });
      return;
    }

    if (run.end <= position) {
      next.push({ ...run });
      return;
    }
    if (run.start >= deleteEnd) {
      next.push({ start: run.start + delta, end: run.end + delta, color: run.color });
      return;
    }
    const start = run.start <= position ? run.start : position;
    const end = run.end >= deleteEnd ? run.end + delta : position;
    if (end > start) next.push({ start, end, color: run.color });
  });

  return normalizeNoteColorRuns(next, nextLength);
}

export interface NoteColorSegment {
  text: string;
  /** 没有颜色时是 undefined（用默认文字色） */
  color?: string;
}

/** 把正文切成「有颜色 / 没颜色」的片段，供渲染层直接 map。 */
export function splitNoteColorSegments(text: string, runs: NoteColorRun[]): NoteColorSegment[] {
  const safeRuns = normalizeNoteColorRuns(runs, text.length);
  if (!safeRuns.length) return text.length ? [{ text }] : [];
  const segments: NoteColorSegment[] = [];
  let cursor = 0;
  safeRuns.forEach((run) => {
    if (run.start > cursor) segments.push({ text: text.slice(cursor, run.start) });
    segments.push({ text: text.slice(run.start, run.end), color: run.color });
    cursor = run.end;
  });
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return segments.filter((segment) => segment.text.length > 0);
}

/** 选区（或整行）是否已经有颜色 —— 用来决定菜单显示「清除」还是「上色」。 */
export function runsOverlapRange(runs: NoteColorRun[], start: number, end: number): boolean {
  return runs.some((run) => run.end > start && run.start < end);
}

type ColorStore = Record<string, NoteColorRun[]>;

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readStore(): ColorStore {
  const target = storage();
  if (!target) return {};
  try {
    const raw = target.getItem(NOTE_COLOR_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as ColorStore : {};
  } catch {
    return {};
  }
}

export function readNoteColorRuns(directoryId: string, textLength: number): NoteColorRun[] {
  if (!directoryId) return [];
  const store = readStore();
  return normalizeNoteColorRuns(store[directoryId], textLength);
}

export function writeNoteColorRuns(directoryId: string, runs: NoteColorRun[], textLength: number): NoteColorRun[] {
  const target = storage();
  const normalized = normalizeNoteColorRuns(runs, textLength);
  if (!target || !directoryId) return normalized;
  try {
    const store = readStore();
    if (normalized.length) store[directoryId] = normalized;
    else delete store[directoryId];
    target.setItem(NOTE_COLOR_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // 存储被禁用 / 超配额时静默放弃，颜色只影响这一次显示。
  }
  return normalized;
}
