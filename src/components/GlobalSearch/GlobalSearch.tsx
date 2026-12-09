import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { Component, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { useAppStore } from '../../stores/appStore';
import { flushAppStorePersistence } from '../../stores/appStore/persistence';
import type { SettingsTabId, ShortcutItem } from '../../types';
import { GlobalSearchModal } from './GlobalSearchModal';
import { uiAlert, uiConfirm } from '../../lib/uiDialog';
import { launchShortcutItem } from '../../lib/launchShortcut';
import { buildPaletteEntries, getPaletteEntryCopyText, type PaletteEntry } from '../../lib/commandPalette';
import { writeTextToClipboard } from '../../lib/clipboardText';
import { buildProfilePaletteEntries, type ProfilePaletteSource } from '../../lib/profilePalette';
import {
  getActiveConfigProfileId,
  getConfigProfileConfig,
  listConfigProfiles,
  saveConfigProfileConfig,
  setActiveConfigProfileId,
} from '../../lib/configProfiles';
import { requestSettingsItem, requestSettingsTab } from '../../lib/settingsCatalog';
import { showLauncherNotice } from '../../lib/notify';
import { usePresenceTransition } from '../../hooks/usePresenceTransition';
// V234: 「全配置」「便签正文」两个开关记住上次状态（localStorage）。
import { readGlobalSearchScopeFilters, writeGlobalSearchScopeFilters } from '../../lib/globalSearchScope';

interface GlobalSearchProps {
  open: boolean;
  onClose: () => void;
  closing?: boolean;
}

/** V226: 全配置搜索读取 IndexedDB 的缓存时长 —— 面板反复开合时不该每次都读一遍全部配置。 */
const PROFILE_SOURCE_CACHE_MS = 2 * 60 * 1000;

type ProfileSourceCache = { at: number; activeId: string; sources: ProfilePaletteSource[]; total: number };

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function GlobalSearchContent({ open, onClose, closing }: GlobalSearchProps) {
  const groups = useAppStore((state) => state.groups);
  const settings = useAppStore((state) => state.globalSearch);
  const commandUsage = useAppStore((state) => state.commandUsage);
  const display = useAppStore((state) => state.display);
  const behavior = useAppStore((state) => state.behavior);
  const setActiveGroup = useAppStore((state) => state.setActiveGroup);
  const setActiveDirectory = useAppStore((state) => state.setActiveDirectory);
  const selectItem = useAppStore((state) => state.selectItem);
  const setSettingsOpen = useAppStore((state) => state.setSettingsOpen);
  const setTheme = useAppStore((state) => state.setTheme);
  const updateDisplay = useAppStore((state) => state.updateDisplay);
  const updateBehavior = useAppStore((state) => state.updateBehavior);
  const recordCommandUsage = useAppStore((state) => state.recordCommandUsage);
  const clearLaunchStats = useAppStore((state) => state.clearLaunchStats);
  const resetSettingsOnly = useAppStore((state) => state.resetSettingsOnly);
  const exportConfig = useAppStore((state) => state.exportConfig);
  const importConfig = useAppStore((state) => state.importConfig);

  // V234: 「全配置」「便签正文」不再是每次打开都关的一次性筛选 —— 初值取上次的状态，
  // 关掉面板、重启程序都保持；用户主动关掉才落回关闭。
  const initialScope = useRef<ReturnType<typeof readGlobalSearchScopeFilters> | null>(null);
  if (!initialScope.current) initialScope.current = readGlobalSearchScopeFilters();
  const [allProfiles, setAllProfiles] = useState(initialScope.current.allProfiles);
  const [searchNotesOnly, setSearchNotesOnly] = useState(initialScope.current.notesOnly);
  // V276: 结果视图（列表 / 宫格）同样记住上次的选择。
  const [resultView, setResultView] = useState(initialScope.current.resultView);
  const profileLoadingRef = useRef(false);
  const profileLoadedRef = useRef(false);
  const [profileSources, setProfileSources] = useState<ProfilePaletteSource[]>([]);
  const [profileActiveId, setProfileActiveId] = useState('');
  const [profileTotal, setProfileTotal] = useState(0);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const profileCacheRef = useRef<ProfileSourceCache | null>(null);

  const entries = useMemo(
    () => buildPaletteEntries(groups, settings),
    [groups, settings.includeDirectories, settings.includeNotes, settings.includeSystemTools, settings.includeSettings, settings.includeCommands],
  );

  // V226: 其它配置的条目只在开关打开时才算；settings 变了（含语言/拼音开关）要跟着重建。
  const extraEntries = useMemo(() => {
    if (!allProfiles || !profileSources.length) return undefined;
    return buildProfilePaletteEntries(profileSources, settings, {
      excludeProfileIds: profileActiveId ? [profileActiveId] : [],
    });
  }, [allProfiles, profileSources, settings, profileActiveId]);

  /**
   * V226: 从 IndexedDB 把所有配置的数据读出来（当前配置除外 —— 它已经在 Zustand 里）。
   * 缓存 2 分钟：面板开合十几次也只读一次；当前配置换了就作废重读。
   */
  async function readProfileSources(): Promise<{ sources: ProfilePaletteSource[]; activeId: string; total: number }> {
    const activeId = getActiveConfigProfileId() || '';
    const cached = profileCacheRef.current;
    if (cached && cached.activeId === activeId && Date.now() - cached.at < PROFILE_SOURCE_CACHE_MS) {
      return { sources: cached.sources, activeId, total: cached.total };
    }
    const metas = await listConfigProfiles();
    const others = metas.filter((meta) => meta.id !== activeId);
    const loaded = await Promise.all(others.map(async (meta): Promise<ProfilePaletteSource> => ({
      id: meta.id,
      name: meta.name,
      color: meta.color,
      config: await getConfigProfileConfig(meta.id).catch(() => null),
    })));
    // 读不到的配置（数据损坏 / 刚被删）直接跳过，不能让一条坏数据把整个开关拖垮。
    const sources = loaded.filter((source) => source.config);
    profileCacheRef.current = { at: Date.now(), activeId, sources, total: metas.length };
    return { sources, activeId, total: metas.length };
  }

  /** V276: 结果视图同样「界面 + 存储」一起改。 */
  function toggleResultView() {
    const next = resultView === 'grid' ? 'list' : 'grid';
    setResultView(next);
    writeGlobalSearchScopeFilters({ resultView: next });
  }

  /** V234: 开关状态永远「界面 + 存储」一起改，避免重启后跟看到的对不上。 */
  function persistAllProfiles(next: boolean) {
    setAllProfiles(next);
    writeGlobalSearchScopeFilters({ allProfiles: next });
  }

  /**
   * V226 / V234: 读其它配置的条目池。手动点开关时 announce=true（只有一个配置会提示一句），
   * 恢复上次状态时静默 —— 不能每开一次面板就弹同一条提示。
   */
  async function loadProfileSources(options: { announce?: boolean } = {}) {
    if (profileLoadingRef.current) return;
    profileLoadingRef.current = true;
    profileLoadedRef.current = true;
    setProfileLoading(true);
    setProfileError('');
    try {
      const { sources, activeId, total } = await readProfileSources();
      setProfileSources(sources);
      setProfileActiveId(activeId);
      setProfileTotal(total);
      // 只有一个配置时全配置等于什么都没加，别让用户对着一个「多出来却没变化」的开关发呆。
      if (total <= 1) {
        persistAllProfiles(false);
        if (options.announce) showLauncherNotice('当前只有一个配置，还没有可以一起搜的其它配置');
      }
    } catch (error) {
      setProfileSources([]);
      setProfileError(`读取其它配置失败：${errorMessage(error)}`);
      // 读失败要允许下次重试，否则会一直停在「开着但没数据」。
      profileLoadedRef.current = false;
    } finally {
      profileLoadingRef.current = false;
      setProfileLoading(false);
    }
  }

  async function toggleAllProfiles() {
    if (allProfiles) {
      persistAllProfiles(false);
      return;
    }
    persistAllProfiles(true);
    await loadProfileSources({ announce: true });
  }

  function toggleSearchNotesOnly() {
    const next = !searchNotesOnly;
    setSearchNotesOnly(next);
    writeGlobalSearchScopeFilters({ notesOnly: next });
  }

  // V234: 上次留着「全配置」开着 —— 面板一打开就静默把其它配置读回来（跟手动点开走同一条链路）。
  useEffect(() => {
    if (!open || !allProfiles || profileLoadedRef.current) return;
    void loadProfileSources();
  }, [open, allProfiles]);

  /**
   * V226: 跨配置条目要「定位」时得先把那个配置加载成当前配置 —— 复用配置菜单里的切换流程
   * （存盘当前配置 → 读目标配置 → importConfig → flush → 记住活动配置）。
   * 纯启动项目不需要切换，所以只有 locate / 跳目录 / 便签才走这里。
   */
  async function ensureProfileActive(entry: PaletteEntry) {
    const targetId = entry.profileId;
    if (!targetId) return true;
    const activeId = getActiveConfigProfileId() || '';
    if (activeId === targetId) return true;
    const label = entry.profileName || '未命名配置';
    const targetConfig = await getConfigProfileConfig(targetId);
    if (!targetConfig) throw new Error(`配置「${label}」的数据已不存在。`);
    if (activeId) await saveConfigProfileConfig(activeId, exportConfig());
    importConfig(targetConfig, { keepItemClipboard: true });
    flushAppStorePersistence();
    setActiveConfigProfileId(targetId);
    profileCacheRef.current = null;
    // V234: 换了当前配置，其它配置的条目池要重读 —— 否则「全配置」会一直用切换前的旧数据。
    profileLoadedRef.current = false;
    if (allProfiles) void loadProfileSources();
    showLauncherNotice(`已切换到配置「${label}」`);
    return true;
  }

  function locate(groupId?: string, directoryId?: string, itemId?: string) {
    if (groupId) setActiveGroup(groupId);
    if (directoryId) setActiveDirectory(directoryId);
    if (itemId) selectItem(itemId, false);
  }

  function openSettings(tab: SettingsTabId = 'general') {
    setSettingsOpen(true);
    window.setTimeout(() => requestSettingsTab(tab), 0);
  }

  /**
   * v154: 命中具体设置项时带着 section / focusText / targetId 一起打开设置，
   * 直接展开对应折叠区并高亮那个控件，而不是只把用户丢到分类首页。
   */
  function openSettingsEntry(entry: PaletteEntry) {
    setSettingsOpen(true);
    const request = {
      tab: entry.settingTab ?? 'general',
      section: entry.settingSection,
      focusText: entry.settingFocusText,
      targetId: entry.settingTargetId,
    };
    window.setTimeout(() => requestSettingsItem(request), 0);
  }

  async function exportConfiguration() {
    const target = await save({ title: '导出配置备份', defaultPath: 'yue-launcher-config.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!target) return false;
    await invoke('save_config', { config: JSON.stringify(exportConfig(), null, 2), path: target });
    showLauncherNotice(`配置已导出：${target}`);
    return true;
  }

  async function launchItem(item: ShortcutItem) {
    await launchShortcutItem(item, false);
  }

  async function navigateEntry(entry: PaletteEntry) {
    if (!entry.settingTab) return;
    openSettingsEntry(entry);
    recordCommandUsage(entry.usageKey);
    onClose();
  }

  /**
   * V275: 结果行的「复制」按钮 —— 项目复制路径（文本框项目复制正文）、便签复制正文、
   * 父目录 / 子目录复制名字。复制完不关面板，可以连着复制好几条。
   */
  async function copyEntry(entry: PaletteEntry) {
    const text = getPaletteEntryCopyText(entry);
    if (!text) { showLauncherNotice('这条结果没有可复制的内容'); return; }
    try {
      await writeTextToClipboard(text);
      showLauncherNotice(`已复制：${text.length > 60 ? `${text.slice(0, 60)}…` : text}`);
    } catch (error) {
      await uiAlert(`复制失败：${errorMessage(error)}`);
    }
  }

  /**
   * V275: 结果行的「转跳」按钮 —— 不管 Enter 动作设置成「打开」还是「定位」，
   * 这里一律切到对应配置再落到父目录 / 子目录（跨配置条目会先切配置）。
   */
  async function locateEntry(entry: PaletteEntry) {
    try {
      await ensureProfileActive(entry);
      locate(entry.groupId, entry.directoryId, entry.item?.id);
      recordCommandUsage(entry.usageKey);
      onClose();
    } catch (error) {
      await uiAlert(`转跳失败：${errorMessage(error)}`);
    }
  }

  async function executeEntry(entry: PaletteEntry, alternate = false) {
    try {
      if (entry.kind === 'item' && entry.item) {
        const action = alternate ? settings.ctrlEnterAction : settings.enterAction;
        if (action === 'locate') {
          await ensureProfileActive(entry);
          locate(entry.groupId, entry.directoryId, entry.item.id);
        } else await launchItem(entry.item);
      } else if (entry.kind === 'group') {
        await ensureProfileActive(entry);
        locate(entry.groupId);
      } else if (entry.kind === 'directory' || entry.kind === 'note') {
        await ensureProfileActive(entry);
        locate(entry.groupId, entry.directoryId);
      } else if (entry.kind === 'setting') {
        openSettingsEntry(entry);
      } else if (entry.kind === 'theme' && entry.value) {
        setTheme(entry.value);
        showLauncherNotice(`已${entry.title}`);
      } else if (entry.kind === 'font') {
        updateDisplay({
          fontFamily: entry.value ?? '',
          fontApplyAreas: entry.value && !(display.fontApplyAreas?.length) ? ['main', 'settings', 'menus', 'notes'] : display.fontApplyAreas,
        });
        showLauncherNotice(`已${entry.title}`);
      } else if (entry.id === 'command:open-settings') {
        openSettings('general');
      } else if (entry.id === 'command:export-config') {
        if (!await exportConfiguration()) return;
      } else if (entry.id === 'command:toggle-pin') {
        updateBehavior({ alwaysOnTop: !behavior.alwaysOnTop });
        showLauncherNotice(behavior.alwaysOnTop ? '已取消窗口置顶' : '已开启窗口置顶');
      } else if (entry.id === 'command:clear-stats') {
        if (!await uiConfirm('确定清除所有项目的启动次数和最近启动时间吗？项目本身不会被删除。', '清除统计确认（1/2）')) return;
        if (!await uiConfirm('请再次确认：清除后的启动统计无法自动恢复。仍要继续吗？', '清除统计最终确认（2/2）')) return;
        clearLaunchStats();
        showLauncherNotice('已清除项目使用统计');
      } else if (entry.id === 'command:reset-settings') {
        if (!await uiConfirm('确定恢复全部设置为默认值吗？父目录、子目录、项目和便签会保留。', '恢复设置确认（1/2）')) return;
        if (!await uiConfirm('请再次确认：当前界面、行为和体验设置将被覆盖。仍要继续吗？', '恢复设置最终确认（2/2）')) return;
        resetSettingsOnly();
        showLauncherNotice('已恢复默认设置');
      }
      recordCommandUsage(entry.usageKey);
      onClose();
    } catch (error) {
      await uiAlert(`执行失败：${String(error)}`);
    }
  }

  return (
    <GlobalSearchModal
      open={open}
      closing={closing}
      entries={entries}
      usage={commandUsage}
      settings={settings}
      onClose={onClose}
      onExecute={executeEntry}
      onNavigate={navigateEntry}
      onCopyEntry={copyEntry}
      onLocateEntry={locateEntry}
      getActionSwitchState={(entry) => entry.id === 'command:toggle-pin' ? behavior.alwaysOnTop : false}
      resultView={resultView}
      onToggleResultView={toggleResultView}
      allProfiles={allProfiles}
      allProfilesLoading={profileLoading}
      allProfilesError={profileError}
      allProfilesCount={profileTotal}
      extraEntries={extraEntries}
      onToggleAllProfiles={toggleAllProfiles}
      searchNotesOnly={searchNotesOnly}
      onToggleSearchNotesOnly={toggleSearchNotesOnly}
    />
  );
}


interface GlobalSearchErrorBoundaryProps extends GlobalSearchProps {
  children: ReactNode;
}

interface GlobalSearchErrorBoundaryState {
  error?: Error;
}

class GlobalSearchErrorBoundary extends Component<GlobalSearchErrorBoundaryProps, GlobalSearchErrorBoundaryState> {
  state: GlobalSearchErrorBoundaryState = {};

  static getDerivedStateFromError(error: Error): GlobalSearchErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('global search panel failed', error, info);
  }

  componentDidUpdate(previous: GlobalSearchErrorBoundaryProps) {
    if (previous.open && !this.props.open && this.state.error) {
      this.setState({ error: undefined });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (!this.props.open && !this.props.closing) return null;
    return (
      <div className={`global-search-backdrop ${this.props.closing ? 'is-closing' : ''}`}>
        <div className={`global-search-modal global-search-error-panel ${this.props.closing ? 'is-closing' : ''}`} role="alertdialog" aria-modal="true" aria-label="全局命令面板错误">
          <div className="global-search-error-content">
            <h3>全局命令面板暂时无法打开</h3>
            <p>已隔离本次错误，主界面仍可继续使用。关闭后可再次尝试；若持续出现，请在自检中检查旧配置。</p>
            <code>{this.state.error.message || String(this.state.error)}</code>
            <button type="button" className="btn-primary" onClick={this.props.onClose}>关闭面板</button>
          </div>
        </div>
      </div>
    );
  }
}

export function GlobalSearch(props: GlobalSearchProps) {
  const reduceMotion = useAppStore((state) => state.experience.reduceMotion);
  const presence = usePresenceTransition(props.open, reduceMotion ? 0 : 220);
  if (!presence.rendered) return null;
  const presenceProps = { ...props, closing: presence.closing };
  return (
    <GlobalSearchErrorBoundary {...presenceProps}>
      <GlobalSearchContent {...presenceProps} />
    </GlobalSearchErrorBoundary>
  );
}
