import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Command as CommandIcon,
  Copy,
  CornerUpRight,
  FileText,
  Folder,
  Layers,
  LayoutGrid,
  List,
  Palette,
  Search,
  Settings,
  StickyNote,
  Type,
  X,
} from 'lucide-react';
import type { GlobalSearchSettings } from '../../utils/v16Types';
import { normalizeGlobalSearchSettings } from '../../lib/globalSearchSettings';
import { chooseIconResolveCommand, getCachedIcon, isDirectImageSource, resolveIconDataUrl, setSearchIconParallelTasks, type IconResolveCommand } from '../../lib/iconCache';
import type { CommandUsage, ShortcutItem } from '../../types';
import type { PaletteEntry, PaletteEntryKind } from '../../lib/commandPalette';
import { canCopyPaletteEntry, canLocatePaletteEntry, getPaletteEntryCopyText, searchPaletteEntries } from '../../lib/commandPalette';
// v228: 演示模式 —— 搜索结果里的便签正文 / 文本框正文只显示前 3 位。
import { maskPresentationText } from '../../lib/presentationMode';
import type { GlobalSearchResultView } from '../../lib/globalSearchScope';
import { useAppStore } from '../../stores/appStore';
import { whenIconVisible } from '../../lib/iconVisibility';
import { shortcutMatchesEvent } from '../../lib/keyboardShortcuts';
import './GlobalSearchModal.css';

export interface GlobalSearchModalProps {
  open: boolean;
  closing?: boolean;
  entries: PaletteEntry[];
  usage: Record<string, CommandUsage>;
  settings?: Partial<GlobalSearchSettings>;
  onClose: () => void;
  onExecute: (entry: PaletteEntry, alternate?: boolean) => void | Promise<void>;
  onNavigate?: (entry: PaletteEntry) => void | Promise<void>;
  /** V275: 结果行的「复制」按钮 —— 项目取路径（文本框取正文）、便签取正文、目录取名字。 */
  onCopyEntry?: (entry: PaletteEntry) => void | Promise<void>;
  /** V275: 结果行的「转跳」按钮 —— 直接定位到 配置 / 父目录 / 子目录，不受 Enter 动作设置影响。 */
  onLocateEntry?: (entry: PaletteEntry) => void | Promise<void>;
  getActionSwitchState?: (entry: PaletteEntry) => boolean;
  /**
   * V226: 「全配置」开关 —— 打开后把其它配置的项目类条目并进来一起搜。
   * 条目由调用方从 IndexedDB 读好，这里只负责合并、显示配置标签和处理开关样式。
   */
  allProfiles?: boolean;
  allProfilesLoading?: boolean;
  allProfilesError?: string;
  /** 参与全配置搜索的配置总数（含当前配置），只用于按钮和副标题文案。 */
  allProfilesCount?: number;
  extraEntries?: PaletteEntry[];
  onToggleAllProfiles?: () => void;
  /**
   * V234: 「便签正文」开关改成受控 —— 状态由 GlobalSearch 持有并写进 localStorage，
   * 面板开合与程序重启后都保持上次的状态。
   */
  searchNotesOnly?: boolean;
  onToggleSearchNotesOnly?: () => void;
  /** V276: 结果区排法 —— 一行一条的列表，或铺成多行多列的宫格。 */
  resultView?: GlobalSearchResultView;
  onToggleResultView?: () => void;
}

function getSearchIconTarget(item: ShortcutItem, mode: GlobalSearchSettings['iconResolveMode']): { direct?: string; command?: IconResolveCommand; path?: string } {
  const rawIcon = typeof item.icon === 'string' ? item.icon.trim() : '';
  if (rawIcon) {
    if (isDirectImageSource(rawIcon)) return { direct: rawIcon };
    return { command: chooseIconResolveCommand(rawIcon, false, mode), path: rawIcon };
  }
  const itemPath = typeof item.path === 'string' ? item.path.trim() : '';
  if (item.type !== 'url' && itemPath) return { command: chooseIconResolveCommand(itemPath, true, mode), path: itemPath };
  return {};
}

const ResultItemIcon = memo(function ResultItemIcon({ item, size, mode }: { item: ShortcutItem; size: number; mode: GlobalSearchSettings['iconResolveMode'] }) {
  const holderRef = useRef<HTMLDivElement>(null);
  const target = useMemo(() => getSearchIconTarget(item, mode), [item.id, item.icon, item.path, item.type, mode]);
  const [visible, setVisible] = useState(false);
  const [resolved, setResolved] = useState<{ target: typeof target; url: string }>();
  const icon = target.direct || (resolved?.target === target ? resolved.url : undefined);

  useEffect(() => {
    if (visible || !target.command || !target.path) return;
    return whenIconVisible(holderRef.current, '.global-search-results', 160, () => setVisible(true));
  }, [target, visible]);

  useEffect(() => {
    let cancelled = false;
    if (!target.command || !target.path || !visible) return;
    const cached = getCachedIcon(target.command, target.path);
    if (cached) {
      setResolved({ target, url: cached });
      return;
    }
    resolveIconDataUrl(target.command, target.path)
      .then((next) => {
        if (!cancelled && next) setResolved({ target, url: next });
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [target, visible]);

  return (
    <div ref={holderRef} className="global-search-icon-holder" style={{ width: size, height: size }}>
      {icon
        ? <img className="global-search-icon-img" src={icon} width={size} height={size} alt="" loading="lazy" decoding="async" />
        : <FileText size={Math.max(16, size - 8)} />}
    </div>
  );
});

const KIND_LABELS: Record<PaletteEntryKind, string> = {
  item: '项目', group: '父目录', directory: '子目录', note: '便签', setting: '设置', command: '命令', theme: '主题', font: '字体',
};

function KindIcon({ entry, size, mode }: { entry: PaletteEntry; size: number; mode: GlobalSearchSettings['iconResolveMode'] }) {
  if (entry.kind === 'item' && entry.item) return <ResultItemIcon item={entry.item} size={size} mode={mode} />;
  const iconSize = Math.max(16, size - 7);
  const icon = entry.kind === 'group' || entry.kind === 'directory' ? <Folder size={iconSize} />
    : entry.kind === 'note' ? <StickyNote size={iconSize} />
      : entry.kind === 'setting' ? <Settings size={iconSize} />
        : entry.kind === 'theme' ? <Palette size={iconSize} />
          : entry.kind === 'font' ? <Type size={iconSize} />
            : <CommandIcon size={iconSize} />;
  return <div className={`global-search-kind-icon kind-${entry.kind}`} style={{ width: size, height: size }}>{icon}</div>;
}

function highlightText(text: string, query: string, enabled: boolean) {
  if (!enabled || !query.trim()) return text;
  const normalized = query.trim().toLowerCase();
  const index = text.toLowerCase().indexOf(normalized);
  if (index < 0) return text;
  return <>{text.slice(0, index)}<mark>{text.slice(index, index + normalized.length)}</mark>{text.slice(index + normalized.length)}</>;
}

export function GlobalSearchModal({
  open,
  closing = false,
  entries,
  usage,
  settings: settingsPatch,
  onClose,
  onExecute,
  onNavigate,
  onCopyEntry,
  onLocateEntry,
  getActionSwitchState,
  allProfiles = false,
  allProfilesLoading = false,
  allProfilesError = '',
  allProfilesCount = 0,
  extraEntries,
  onToggleAllProfiles,
  searchNotesOnly = false,
  onToggleSearchNotesOnly,
  resultView = 'list',
  onToggleResultView,
}: GlobalSearchModalProps) {
  const closeShortcut = useAppStore((state) => state.shortcuts.closeOverlay);
  const settings = useMemo(() => normalizeGlobalSearchSettings(settingsPatch), [settingsPatch]);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [active, setActive] = useState(0);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeRowRef = useRef<HTMLDivElement>(null);
  // V275: 复制成功后按钮短暂变成对勾，避免「点了到底成没成」的疑问。
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
  }, []);

  useEffect(() => {
    if (!open || !settings.enabled) return;
    setSearchIconParallelTasks(settings.iconParallelTasks ?? 6);
    return () => setSearchIconParallelTasks();
  }, [open, settings.enabled, settings.iconParallelTasks]);
  useEffect(() => {
    if (query === debouncedQuery) return;
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
      setActive(0);
    }, Math.max(0, settings.debounceMs));
    return () => window.clearTimeout(timer);
  }, [query, debouncedQuery, settings.debounceMs]);

  // v228: 演示模式 —— 结果列表里的便签正文片段、文本框正文（含项目名里的首行）也要一起遮，
  // 否则一开搜索就把整段私密内容列出来了。只遮渲染用的 title / detail，搜索与执行不受影响。
  const presentationMode = useAppStore((state) => state.display.presentationMode === true);
  const searchableEntries = useMemo(() => {
    // V226: 打开「全配置」时把其它配置的条目并进来；便签正文开关对合并后的整池一起生效。
    const pool = allProfiles && extraEntries?.length ? entries.concat(extraEntries) : entries;
    // usageKey 不带配置前缀，用它判断「便签正文条目」对当前配置和跨配置条目一视同仁。
    return searchNotesOnly ? pool.filter((entry) => entry.usageKey.startsWith('note:')) : pool;
  }, [allProfiles, entries, extraEntries, searchNotesOnly]);
  const rows = useMemo(() => {
    const matched = searchPaletteEntries(searchableEntries, debouncedQuery, settings, usage);
    if (!presentationMode) return matched;
    return matched.map((row) => {
      if (row.kind === 'note') {
        return { ...row, detail: maskPresentationText(row.detail) };
      }
      if (row.kind === 'item' && row.item?.type === 'text') {
        return {
          ...row,
          title: maskPresentationText(row.item.textBox?.text ?? row.title) || row.title,
          detail: maskPresentationText(row.detail),
        };
      }
      return row;
    });
  }, [searchableEntries, debouncedQuery, settings, usage, presentationMode]);

  useEffect(() => {
    if (!open) return;
    // V234: 只重置输入框；「全配置」「便签正文」保留上次的状态，不再每次归零。
    setQuery('');
    setDebouncedQuery('');
    setActive(0);
    setExecutingId(null);
    window.setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);
  useEffect(() => setActive(0), [searchNotesOnly]);
  useEffect(() => setActive((value) => rows.length ? Math.min(value, rows.length - 1) : 0), [rows.length]);
  useEffect(() => {
    const row = activeRowRef.current;
    if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open || !settings.enabled) return null;

  async function requestExecute(entry: PaletteEntry, alternate = false) {
    if (executingId) return;
    setExecutingId(entry.id);
    try {
      await onExecute(entry, alternate);
    } finally {
      setExecutingId(null);
    }
  }

  async function requestNavigate(entry: PaletteEntry) {
    if (!onNavigate || !entry.settingTab || executingId) return;
    await onNavigate(entry);
  }

  /** V275: 「复制」按钮 —— 复制完不关面板，可以连着复制好几条。 */
  async function requestCopy(entry: PaletteEntry) {
    if (!onCopyEntry || executingId) return;
    await onCopyEntry(entry);
    setCopiedId(entry.id);
    if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => setCopiedId(null), 1400);
  }

  /** V275: 「转跳」按钮 —— 切到对应配置并落到父目录 / 子目录，不受 Enter 动作设置影响。 */
  async function requestLocate(entry: PaletteEntry) {
    if (!onLocateEntry || executingId) return;
    await onLocateEntry(entry);
  }

  function copyHint(entry: PaletteEntry) {
    const text = getPaletteEntryCopyText(entry);
    return text ? `复制：${text.length > 64 ? `${text.slice(0, 64)}…` : text}` : '复制';
  }

  function locateHint(entry: PaletteEntry) {
    const trail = [entry.profileName, entry.groupName, entry.directoryName].filter(Boolean).join(' / ');
    return trail ? `转跳到：${trail}` : '转跳到所在位置';
  }

  function usesActionSwitch(entry: PaletteEntry) {
    return entry.kind === 'setting' || entry.kind === 'command' || entry.kind === 'theme' || entry.kind === 'font';
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (shortcutMatchesEvent(closeShortcut, event.nativeEvent)) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    // 用户输入后立即操作时，屏幕上可能还是上一轮结果。按当前输入定位，不能启动旧项目。
    const pending = query !== debouncedQuery;
    const matches = pending ? searchPaletteEntries(searchableEntries, query, settings, usage) : rows;
    const index = pending ? 0 : active;
    if (pending) {
      setDebouncedQuery(query);
      setActive(0);
    }
    const count = matches.length;
    if (!count) return;
    if (event.key === 'ArrowDown') setActive((index + 1) % count);
    else if (event.key === 'ArrowUp') setActive((index - 1 + count) % count);
    else if (event.key === 'Home') setActive(0);
    else if (event.key === 'End') setActive(count - 1);
    else if (matches[index]) void requestExecute(matches[index], event.ctrlKey);
  }

  function contextLabel() {
    const scope = allProfiles ? ' · 全配置' : '';
    if (query) return `${searchNotesOnly ? '搜索便签正文“' : '搜索“'}${query}”${scope}`;
    if (searchNotesOnly) return `便签正文搜索${scope}`;
    if (allProfiles) return allProfilesLoading ? '正在读取全部配置…' : `全配置：${allProfilesCount} 个配置的项目一起搜`;
    return '最近使用与常用入口';
  }

  return (
    <div className={`global-search-backdrop ${closing ? 'is-closing' : ''}`} aria-hidden={closing || undefined} onMouseDown={(event) => !closing && event.target === event.currentTarget && onClose()}>
      <div className={`global-search-modal ${closing ? 'is-closing' : ''}`} role="dialog" aria-label="全局命令面板" aria-modal="true">
        <div className="global-search-input-row">
          <Search size={21} className="global-search-lens" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={searchNotesOnly ? '搜索便签正文、拼音或首字母' : (settings.placeholder || '搜索项目、父目录、子目录、拼音或命令')}
            aria-label={searchNotesOnly ? '搜索便签正文，支持拼音' : '搜索项目、父目录、子目录、设置或命令，支持拼音'}
            autoComplete="off"
            spellCheck={false}
          />
          {query && <button type="button" className="global-search-clear" onClick={() => setQuery('')} title="清空搜索"><X size={15} /></button>}
          <span className="global-search-count" title="匹配结果数">{rows.length}</span>
          <button
            type="button"
            className={`global-search-scope global-search-scope-all ${allProfiles ? 'active' : ''} ${allProfilesLoading ? 'is-loading' : ''}`}
            aria-pressed={allProfiles}
            title={allProfiles
              ? '只搜索当前配置（点一下关掉全配置）'
              : '搜索全配置：把所有配置里的父目录、子目录、便签和项目一起搜'}
            onClick={() => onToggleAllProfiles?.()}
          >
            <Layers size={15} />
            <span>{allProfiles ? (allProfilesLoading ? '载入中' : `全配置 ${allProfilesCount || ''}`.trim()) : '全配置'}</span>
          </button>
          <button
            type="button"
            className={`global-search-scope ${searchNotesOnly ? 'active' : ''}`}
            aria-pressed={searchNotesOnly}
            title={searchNotesOnly ? '返回全局搜索' : '只搜索便签正文'}
            onClick={() => onToggleSearchNotesOnly?.()}
          >
            <StickyNote size={15} />
            <span>便签正文</span>
          </button>
          <button
            type="button"
            className={`global-search-scope global-search-view-toggle ${resultView === 'grid' ? 'active' : ''}`}
            aria-pressed={resultView === 'grid'}
            title={resultView === 'grid' ? '切换成列表视图（一行一条）' : '切换成宫格视图（多行多列）'}
            onClick={() => onToggleResultView?.()}
          >
            {resultView === 'grid' ? <List size={15} /> : <LayoutGrid size={15} />}
            <span>{resultView === 'grid' ? '列表' : '宫格'}</span>
          </button>
          <button type="button" className="global-search-close" onClick={onClose} title="关闭"><X size={16} /></button>
        </div>

        <div className="global-search-context-bar">
          <span>{contextLabel()}</span>
          <span>{allProfiles && !allProfilesLoading
            ? `全配置：${allProfilesCount} 个配置 · 项目类结果`
            : `支持模糊匹配${settings.enablePinyin ? ' · 完整拼音 · 拼音首字母' : ''}`}</span>
        </div>

        <div className={`global-search-results ${resultView === 'grid' ? 'is-grid' : ''}`} role="listbox" aria-label="搜索结果">
          {rows.map((row, index) => (
            <div
              key={row.id}
              ref={index === active ? activeRowRef : undefined}
              className={`global-search-row ${index === active ? 'active' : ''} ${row.dangerous ? 'dangerous' : ''} ${row.settingTab ? 'has-jump-target' : ''}`}
              role="option"
              aria-selected={index === active}
              onMouseEnter={() => setActive(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => { setActive(index); if (row.settingTab) void requestNavigate(row); }}
              onDoubleClick={() => { if (!row.settingTab) void requestExecute(row); }}
            >
              {settings.showItemIcon && <KindIcon entry={row} size={settings.iconSize} mode={settings.iconResolveMode} />}
              <div className="global-search-main">
                <div className="global-search-title-row">
                  <div className="global-search-title">{highlightText(row.title, query, settings.highlightMatches)}</div>
                  {row.profileName && (
                    <span
                      className="global-search-profile-chip"
                      style={row.profileColor ? ({ '--chip-color': row.profileColor } as CSSProperties) : undefined}
                      title={`来自配置：${row.profileName}`}
                    >
                      {row.profileName}
                    </span>
                  )}
                  {settings.showResultType && <span className={`global-search-kind kind-${row.kind}`}>{KIND_LABELS[row.kind]}</span>}
                  {row.dangerous && <span className="global-search-danger-badge"><AlertTriangle size={12} />确认</span>}
                </div>
                {settings.showGroupPath && <div className="global-search-group">{highlightText(row.subtitle, query, settings.highlightMatches)}</div>}
                {settings.showFullPath && row.detail && <div className="global-search-path">{highlightText(row.detail, query, settings.highlightMatches)}</div>}
              </div>
              <div className="global-search-actions">
                {canCopyPaletteEntry(row) && onCopyEntry && (
                  <button
                    type="button"
                    className={`global-search-row-action ${copiedId === row.id ? 'is-done' : ''}`}
                    aria-label={`复制：${row.title}`}
                    title={copyHint(row)}
                    disabled={Boolean(executingId) && executingId !== row.id}
                    onClick={(event) => { event.stopPropagation(); void requestCopy(row); }}
                  >
                    {copiedId === row.id ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                )}
                {canLocatePaletteEntry(row) && onLocateEntry && (
                  <button
                    type="button"
                    className="global-search-row-action"
                    aria-label={`转跳到：${row.title}`}
                    title={locateHint(row)}
                    disabled={Boolean(executingId) && executingId !== row.id}
                    onClick={(event) => { event.stopPropagation(); void requestLocate(row); }}
                  >
                    <CornerUpRight size={14} />
                  </button>
                )}
                {usesActionSwitch(row) ? (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(getActionSwitchState?.(row)) || executingId === row.id}
                    aria-label={`执行：${row.title}`}
                    title={row.settingTab ? '滑动/点击执行；点击该行空白区域可定位到相关设置' : '滑动/点击执行'}
                    className={`global-search-action-switch ${Boolean(getActionSwitchState?.(row)) || executingId === row.id ? 'checked' : ''}`}
                    disabled={Boolean(executingId) && executingId !== row.id}
                    onClick={(event) => { event.stopPropagation(); void requestExecute(row); }}
                  >
                    <span className="global-search-action-switch-thumb" />
                  </button>
                ) : (
                  <button type="button" className="primary" disabled={Boolean(executingId)} onClick={(event) => { event.stopPropagation(); void requestExecute(row); }}>
                    {row.kind === 'item' ? '打开' : '执行'}
                  </button>
                )}
              </div>
            </div>
          ))}
          {!rows.length && (
            <div className="global-search-empty">
              {allProfiles && allProfilesLoading ? (
                <>
                  <Layers size={30} />
                  <strong>正在读取全部配置…</strong>
                  <span>第一次打开需要从本地读取其它配置，之后会缓存 2 分钟。</span>
                </>
              ) : allProfiles && allProfilesError ? (
                <>
                  <AlertTriangle size={30} />
                  <strong>全配置搜索暂时不可用</strong>
                  <span>{allProfilesError}当前配置的项目仍可正常搜索，关掉「全配置」即可。</span>
                  <button type="button" className="btn-secondary btn-compact" onClick={() => onToggleAllProfiles?.()}>关掉全配置</button>
                </>
              ) : (
                <>
                  <Search size={30} />
                  <strong>没有找到匹配内容</strong>
                  <span>{searchNotesOnly
                    ? '试试便签中的中文、完整拼音或首字母。'
                    : `试试中文、完整拼音或首字母，例如“gongzuo / gz”“wenjianjia / wjj”“liulanqi / llq”。${allProfiles ? '（当前为全配置搜索）' : ''}`}</span>
                  <button type="button" className="btn-secondary btn-compact" onClick={() => setQuery('')}>显示常用入口</button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="global-search-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>Enter</kbd> 执行</span>
          <span><kbd>Ctrl</kbd>+<kbd>Enter</kbd> 项目备用动作</span>
          <span><kbd>Esc</kbd> 关闭</span>
        </div>
      </div>
    </div>
  );
}
