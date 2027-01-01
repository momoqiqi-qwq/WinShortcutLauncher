import type { CommandUsage, Group, SettingsTabId, ShortcutItem } from '../types';
import type { GlobalSearchSettings } from '../utils/v16Types';
import { FONT_PRESETS } from './fontCatalog';
import { SETTINGS_CATALOG } from './settingsCatalog';
import { SETTINGS_SEARCH_ITEMS } from './settingsSearchIndex';
import { themes } from '../themes';
import { getPinyin, normalizeSearchText, toPinyinInitials as toSharedPinyinInitials } from './pinyinSearch';

export type PaletteEntryKind = 'item' | 'group' | 'directory' | 'note' | 'setting' | 'command' | 'theme' | 'font';

export interface PaletteEntry {
  id: string;
  kind: PaletteEntryKind;
  title: string;
  subtitle: string;
  detail?: string;
  keywords: string[];
  aliases?: string[];
  favorite?: boolean;
  dangerous?: boolean;
  usageKey: string;
  groupId?: string;
  directoryId?: string;
  groupName?: string;
  directoryName?: string;
  /** 便签正文的完整索引文本；detail 只负责在结果行里显示短预览。 */
  searchText?: string;
  item?: ShortcutItem;
  settingTab?: SettingsTabId;
  /** v154: 细粒度设置项的定位信息，命中后直接落到分类 + 折叠区 + 控件。 */
  settingSection?: string;
  settingFocusText?: string;
  settingTargetId?: string;
  value?: string;
  useCount?: number;
  recentAt?: number;
  score?: number;
  /**
   * V226: 跨配置搜索（「全配置」开关）命中的条目来自哪个配置。
   * 当前配置自己的条目不带这几个字段，所以结果行里「有 profileName 就是别的配置」。
   */
  profileId?: string;
  profileName?: string;
  profileColor?: string;
}

/**
 * V275: 结果行上的「复制」按钮取哪段文本 —— 项目取路径（文本框项目取正文），
 * 便签取正文，父目录 / 子目录没有可复制的路径，退回名字。
 */
export function getPaletteEntryCopyText(entry: PaletteEntry): string {
  if (!entry) return '';
  if (entry.kind === 'item' && entry.item) {
    if (entry.item.type === 'text') {
      const text = String(entry.item.textBox?.text ?? '').trim();
      return text || entry.title;
    }
    const path = typeof entry.item.path === 'string' ? entry.item.path.trim() : '';
    return path || entry.title;
  }
  if (entry.kind === 'note') {
    const text = String(entry.searchText ?? entry.detail ?? '').trim();
    return text || entry.title;
  }
  return entry.title;
}

/** V275: 只有项目、父目录、子目录、便签在「配置 / 父目录 / 子目录」里真的有位置。 */
export function canLocatePaletteEntry(entry: PaletteEntry): boolean {
  return entry.kind === 'item' || entry.kind === 'group' || entry.kind === 'directory' || entry.kind === 'note';
}

/** V275: 有可复制内容的结果才显示复制按钮（与可转跳同一批）。 */
export function canCopyPaletteEntry(entry: PaletteEntry): boolean {
  return canLocatePaletteEntry(entry);
}

export const normalizePaletteText = normalizeSearchText;
export const toPinyinInitials = toSharedPinyinInitials;
const titleCollator = new Intl.Collator('zh-Hans-CN');

function fuzzySubsequenceScore(value: string, query: string) {
  if (value.length < query.length) return 0;
  let queryIndex = 0;
  let first = -1;
  let last = -1;
  let consecutive = 0;
  let bestConsecutive = 0;
  while (queryIndex < query.length) {
    const index = value.indexOf(query[queryIndex], last + 1);
    if (index < 0) return 0;
    if (first < 0) first = index;
    consecutive = index === last + 1 ? consecutive + 1 : 1;
    last = index;
    queryIndex += 1;
    bestConsecutive = Math.max(bestConsecutive, consecutive);
  }
  const span = Math.max(1, last - first + 1);
  return 120 + bestConsecutive * 22 - (span - query.length) * 4 - first * 2;
}

function pinyinVariantScore(value: string, query: string, exact: number, prefix: number, contains: number) {
  if (!value) return 0;
  if (value === query) return exact;
  if (value.startsWith(query)) return prefix - Math.min(180, Math.max(0, value.length - query.length) * 4);
  if (value.includes(query)) return contains;
  return fuzzySubsequenceScore(value, query);
}

function fieldScore(raw: unknown, query: string, enablePinyin: boolean) {
  const value = normalizePaletteText(raw);
  if (!value) return 0;
  if (value === query) return 1400;
  if (value.startsWith(query)) return 900 - Math.min(200, value.length - query.length);
  const index = value.indexOf(query);
  if (index >= 0) return 560 - Math.min(260, index * 8);
  let score = fuzzySubsequenceScore(value, query);
  if (enablePinyin) {
    const text = typeof raw === 'string' ? raw : String(raw ?? '');
    // ASCII 的拼音和首字母都等于规范化文本，重复模糊匹配不会提高得分。
    if (/[^\x00-\x7f]/.test(text)) {
      const { full, initials } = getPinyin(text);
      score = Math.max(
        score,
        pinyinVariantScore(full, query, 1180, 820, 520),
        pinyinVariantScore(initials, query, 1100, 760, 480),
      );
    }
  }
  return score;
}

function usageBoost(usage: CommandUsage | undefined, preferRecent: boolean, entry?: PaletteEntry) {
  if (!preferRecent) return 0;
  const count = Math.max(usage?.count ?? 0, entry?.useCount ?? 0);
  const lastUsedAt = Math.max(usage?.lastUsedAt ?? 0, entry?.recentAt ?? 0);
  if (!count && !lastUsedAt) return 0;
  const countBoost = Math.log2(count + 1) * 34;
  if (!lastUsedAt) return countBoost;
  const ageHours = Math.max(0, (Date.now() - lastUsedAt) / 3_600_000);
  const recencyBoost = Math.max(0, 180 - Math.log2(ageHours + 1) * 32);
  return countBoost + recencyBoost;
}

export function scorePaletteEntry(entry: PaletteEntry, rawQuery: string, settings: GlobalSearchSettings, usage?: CommandUsage) {
  return scoreNormalizedEntry(entry, normalizePaletteText(rawQuery), settings, usage);
}

function scoreNormalizedEntry(
  entry: PaletteEntry, query: string, settings: GlobalSearchSettings,
  usage?: CommandUsage, sharedScores?: Map<string, number>,
) {
  if (!query) {
    return (entry.favorite ? 1000 : 0) + usageBoost(usage, settings.preferRecent, entry) + (entry.kind === 'command' ? 25 : 0);
  }
  let best = 0;
  let total = 0;
  // 目录名、类型与关键词在同一次搜索中反复出现；只复用未加权的得分。
  // 名称和路径通常是唯一值，直接计分，不为每张卡片构造临时字段数组。
  function add(field: string | undefined, weight: number, shared = false) {
    if (!field) return;
    let raw = shared ? sharedScores?.get(field) : undefined;
    if (raw === undefined) {
      raw = fieldScore(field, query, settings.enablePinyin);
      if (shared && sharedScores && sharedScores.size < 2048) sharedScores.set(field, raw);
    }
    const score = raw * weight;
    if (score > best) best = score;
    if (score > 0) total += score * 0.12;
  }

  if (entry.kind === 'item') {
    if (settings.searchInName) add(entry.title, 1);
    if (settings.searchInGroup) add(entry.groupName, 0.6, true);
    if (settings.searchInSubGroup) add(entry.directoryName, 0.66, true);
    if (entry.item?.type === 'url' ? settings.searchInUrl : settings.searchInPath) add(entry.detail, 0.32);
  } else if (entry.kind === 'group') {
    if (settings.searchInGroup) add(entry.title, 1);
  } else if (entry.kind === 'directory' || entry.kind === 'note') {
    if (settings.searchInSubGroup) add(entry.title, 1);
    if (settings.searchInGroup) add(entry.groupName, 0.62, true);
    if (entry.kind === 'note') add(entry.searchText ?? entry.detail, 0.34);
  } else {
    add(entry.title, 1);
    add(entry.subtitle, 0.58);
    add(entry.detail, 0.32);
  }
  for (const keyword of entry.keywords) add(keyword, entry.kind === 'item' ? 0.28 : 0.52, true);
  if (entry.aliases) for (const alias of entry.aliases) add(alias, 0.92);
  if (best <= 0) return 0;
  return best + total + usageBoost(usage, settings.preferRecent, entry) + (entry.favorite ? 80 : 0);
}

export function searchPaletteEntries(
  entries: PaletteEntry[],
  query: string,
  settings: GlobalSearchSettings,
  usage: Record<string, CommandUsage>,
) {
  type Scored = { entry: PaletteEntry; score: number; index: number };
  const compare = (left: Scored, right: Scored) => right.score - left.score
    || Number(Boolean(right.entry.favorite)) - Number(Boolean(left.entry.favorite))
    || titleCollator.compare(String(left.entry.title ?? ''), String(right.entry.title ?? ''))
    || left.index - right.index; // preserve stable ties from the previous full sort
  const limit = settings.maxResults;
  const normalized = normalizePaletteText(query);
  const sharedScores = normalized ? new Map<string, number>() : undefined;
  const scoreEntry = (entry: PaletteEntry) =>
    scoreNormalizedEntry(entry, normalized, settings, usage[entry.usageKey], sharedScores);
  // Keep historical slice semantics for unusual unnormalized caller inputs.
  if (!Number.isInteger(limit) || limit < 0 || limit >= entries.length) {
    return entries.map((entry, index) => ({ entry, index, score: scoreEntry(entry) }))
      .filter(({ score }) => score > 0).sort(compare).slice(0, limit)
      .map(({ entry, score }) => ({ ...entry, score }));
  }
  if (limit === 0) return [];

  // Worst match is at the root. Score every entry, but only retain the best K.
  // O(N log K) comparisons / O(K) temporary matches rather than sorting N rows.
  const heap: Scored[] = [];
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const score = scoreEntry(entry);
    if (!(score > 0)) continue;
    const match = { entry, score, index };
    if (heap.length < limit) {
      let child = heap.push(match) - 1;
      while (child > 0) {
        const parent = (child - 1) >> 1;
        if (compare(heap[child], heap[parent]) <= 0) break;
        [heap[parent], heap[child]] = [heap[child], heap[parent]];
        child = parent;
      }
      continue;
    }
    if (compare(match, heap[0]) >= 0) continue;
    heap[0] = match;
    let parent = 0;
    while (true) {
      const left = parent * 2 + 1;
      const right = left + 1;
      if (left >= heap.length) break;
      const child = right < heap.length && compare(heap[right], heap[left]) > 0 ? right : left;
      if (compare(heap[child], heap[parent]) <= 0) break;
      [heap[parent], heap[child]] = [heap[child], heap[parent]];
      parent = child;
    }
  }
  return heap.sort(compare).map(({ entry, score }) => ({ ...entry, score }));
}

export function buildPaletteEntries(
  groups: Group[],
  settings: GlobalSearchSettings,
): PaletteEntry[] {
  const entries: PaletteEntry[] = [];

  for (const group of Array.isArray(groups) ? groups : []) {
    if (!settings.includeSystemTools && group.id === 'group_system_tools') continue;
    const groupName = typeof group.name === 'string' ? group.name : String(group.name ?? '未命名父目录');
    if (settings.includeDirectories) {
      entries.push({
        id: `group:${group.id}`,
        kind: 'group',
        title: groupName,
        subtitle: '父目录',
        keywords: ['父目录', '分组'],
        usageKey: `group:${group.id}`,
        groupId: group.id,
        groupName,
      });
    }
    for (const directory of Array.isArray(group?.directories) ? group.directories : []) {
      const directoryName = typeof directory.name === 'string' ? directory.name : String(directory.name ?? '未命名目录');
      if (settings.includeDirectories && (directory.kind !== 'notes' || settings.includeNotes)) {
        const isStartMenuDirectory = directory.kind === 'startMenu';
        const isMappedDirectory = directory.kind === 'mapped';
        const mappedPath = isMappedDirectory ? String(directory.mappedPath ?? '') : '';
        // v173: HTML 子目录 —— 副标题/详情显示被扫描的文件夹。
        const isHtmlDirectory = directory.kind === 'html';
        const htmlPath = isHtmlDirectory ? String(directory.htmlPath ?? '') : '';
        const mirrorLabel = isStartMenuDirectory ? '开始菜单' : isMappedDirectory ? '映射文件夹' : isHtmlDirectory ? 'HTML 目录' : '';
        entries.push({
          id: `directory:${directory.id}`,
          kind: directory.kind === 'notes' ? 'note' : 'directory',
          title: directoryName,
          subtitle: `${groupName} / ${directory.kind === 'notes' ? '便签' : mirrorLabel || '子目录'}`,
          detail: directory.kind === 'notes'
            ? String(directory.note ?? '')
            : isStartMenuDirectory
              ? '直连系统开始菜单文件夹'
              : isMappedDirectory
                ? (mappedPath ? `映射：${mappedPath}` : '还没选择要映射的文件夹')
                : isHtmlDirectory
                  ? (htmlPath ? `HTML：${htmlPath}` : '还没选择 HTML 文件夹')
                  : `${Array.isArray(directory.items) ? directory.items.length : 0} 个项目`,
          keywords: ['目录', '子目录', directory.kind === 'notes' ? '便签' : mirrorLabel || '打开目录'],
          usageKey: `directory:${directory.id}`,
          groupId: group.id,
          directoryId: directory.id,
          groupName,
          directoryName,
        });
      }
      const noteText = typeof directory.note === 'string' ? directory.note : String(directory.note ?? '');
      if (directory.kind === 'notes' && settings.includeNotes && noteText.trim()) {
        entries.push({
          id: `note:${directory.id}`,
          kind: 'note',
          title: `便签正文：${directoryName.trim() ? directoryName : '未命名便签'}`,
          subtitle: `${groupName} / 便签`,
          detail: noteText.slice(0, 240),
          searchText: noteText,
          keywords: ['便签', '笔记'],
          usageKey: `note:${directory.id}`,
          groupId: group.id,
          directoryId: directory.id,
          groupName,
          directoryName,
        });
      }
      for (const item of Array.isArray(directory.items) ? directory.items : []) {
        entries.push({
          id: `item:${item.id}`,
          kind: 'item',
          title: typeof item.name === 'string' ? item.name : String(item.name ?? '未命名项目'),
          subtitle: `${groupName} / ${directoryName}`,
          detail: item.type === 'text'
            ? String(item.textBox?.text ?? '')
            : typeof item.path === 'string' ? item.path : String(item.path ?? ''),
          keywords: [item.type, item.type === 'url' ? '网址' : item.type === 'text' ? '文本' : '项目'],
          aliases: [],
          favorite: Boolean(item.pinned),
          usageKey: `item:${item.id}`,
          groupId: group.id,
          directoryId: directory.id,
          groupName,
          directoryName,
          item,
          useCount: item.launchCount ?? 0,
          recentAt: item.lastLaunchedAt ?? 0,
        });
      }
    }
  }

  if (settings.includeSettings) {
    for (const setting of SETTINGS_CATALOG) {
      entries.push({
        id: `setting:${setting.id}`,
        kind: 'setting',
        title: `打开设置：${setting.label}`,
        subtitle: setting.description,
        keywords: ['设置', ...setting.keywords],
        usageKey: `setting:${setting.id}`,
        settingTab: setting.id,
      });
    }

    // v154: 设置页的细粒度搜索索引并入命令面板。
    // 以前这里只有 20 条「打开设置：xx」的分类条目，设置页能搜到的具体开关（每行字数、窗口贴边隐藏、
    // 清空中转站前确认……）在右上角搜索里搜不到；现在与设置页同一份索引，命中后直接落到那个控件。
    const tabLabels = new Map(SETTINGS_CATALOG.map((entry) => [entry.id, entry.label]));
    for (const item of SETTINGS_SEARCH_ITEMS) {
      entries.push({
        id: `setting-item:${item.id}`,
        kind: 'setting',
        title: item.label,
        subtitle: `设置 · ${tabLabels.get(item.tab) ?? '设置'}`,
        detail: item.description,
        keywords: ['设置', ...item.keywords, ...(item.focusText ? [item.focusText] : [])],
        usageKey: `setting-item:${item.id}`,
        settingTab: item.tab,
        settingSection: item.section,
        settingFocusText: item.focusText ?? item.label,
        settingTargetId: item.targetId,
      });
    }
  }

  if (settings.includeCommands) {
    const builtIns: PaletteEntry[] = [
      { id: 'command:open-settings', kind: 'command', title: '打开设置', subtitle: '打开常规设置', keywords: ['设置', '偏好'], usageKey: 'command:open-settings', settingTab: 'general' },
      { id: 'command:export-config', kind: 'command', title: '导出配置备份', subtitle: '选择位置保存 JSON 配置', keywords: ['导出', '备份', '配置', '数据'], usageKey: 'command:export-config', settingTab: 'data' },
      { id: 'command:toggle-pin', kind: 'command', title: '切换窗口置顶', subtitle: '在置顶与普通窗口之间切换', keywords: ['置顶', '取消置顶', '窗口'], usageKey: 'command:toggle-pin', settingTab: 'window' },
      { id: 'command:clear-stats', kind: 'command', title: '清除启动统计', subtitle: '清除最近启动时间和启动次数', keywords: ['清除', '统计', '最近使用'], dangerous: true, usageKey: 'command:clear-stats', settingTab: 'data' },
      { id: 'command:reset-settings', kind: 'command', title: '恢复默认设置', subtitle: '保留项目和便签，仅恢复设置', keywords: ['重置', '恢复默认', '设置'], dangerous: true, usageKey: 'command:reset-settings', settingTab: 'data' },
    ];
    entries.push(...builtIns);

    for (const theme of themes) {
      entries.push({
        id: `theme:${theme.id}`,
        kind: 'theme',
        title: `切换主题：${theme.name}`,
        subtitle: theme.preview,
        keywords: ['主题', '皮肤', '外观', theme.name],
        usageKey: `theme:${theme.id}`,
        value: theme.id,
      });
    }
    for (const font of FONT_PRESETS) {
      entries.push({
        id: `font:${font.id}`,
        kind: 'font',
        title: `切换字体：${font.label}`,
        subtitle: font.hint,
        keywords: ['字体', '字形', font.label],
        usageKey: `font:${font.id}`,
        value: font.value,
      });
    }
  }

  return entries;
}
