import {
  Archive,
  ArrowUp,
  Info,
  Database,
  Globe,
  HeartHandshake,
  Image,
  Keyboard,
  ListTree,
  Menu,
  MonitorCog,
  MousePointerClick,
  Move,
  Palette,
  ScanSearch,
  Search,
  SlidersHorizontal,
  StickyNote,
  Type,
  X,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../stores/appStore';
import { filterSettingsEntries, normalizeSettingsQuery } from '../../lib/settingsSearch';
import { searchSettingsItems, type SettingsSearchItem } from '../../lib/settingsSearchIndex';
import { formatShortcut, shortcutMatchesEvent } from '../../lib/keyboardShortcuts';
import { usePresenceTransition } from '../../hooks/usePresenceTransition';
import { useSettingsPanelLayout } from './useSettingsPanelLayout';
import { useSettingsNavCursor } from './useSettingsNavCursor';
import { useSettingsNavResize } from './useSettingsNavResize';
import type { SettingsTabId } from '../../types';
import { SETTINGS_CATALOG, SETTINGS_TAB_EVENT, type SettingsOpenRequest } from '../../lib/settingsCatalog';
import { BackgroundMediaLayer } from '../BackgroundMedia/BackgroundMedia';
import settingsBrandLogo from '../../assets/sayile-moonlight-logo.png';
import './SettingsSearchResults.css';

type SettingsTab = SettingsTabId;

const tabIcons: Record<SettingsTab, typeof Palette> = {
  general: Palette, behavior: MousePointerClick, drag: Move, window: Move, interface: MonitorCog, font: Type,
  experience: SlidersHorizontal, navigation: ListTree, contextMenus: Menu, shortcuts: Keyboard,
  diagnostics: ScanSearch, icons: Globe, rainbow: Palette, notes: StickyNote, search: Search, transfer: Archive,
  image: Image, about: Info, sponsor: HeartHandshake, data: Database,
};

const tabs: Array<{ id: SettingsTab; label: string; icon: typeof Palette; keywords: string[] }> = SETTINGS_CATALOG.map((entry) => ({
  id: entry.id, label: entry.label, icon: tabIcons[entry.id], keywords: [...entry.keywords, entry.description],
}));

const SETTINGS_TAB_STORAGE_KEY = 'yue-launcher-last-settings-tab';

// V296: 页签内容按需加载。设置面板本身只保留导航和布局逻辑，首次打开只解析当前页签。
const ThemeGallerySection = lazy(() => import('./ThemeGallerySection').then((module) => ({ default: module.ThemeGallerySection })));
const InterfaceSettingsSection = lazy(() => import('./InterfaceSettingsSection').then((module) => ({ default: module.InterfaceSettingsSection })));
const FontSettingsSection = lazy(() => import('./FontSettingsSection').then((module) => ({ default: module.FontSettingsSection })));
const IconSettingsSection = lazy(() => import('./IconSettingsSection').then((module) => ({ default: module.IconSettingsSection })));
const RainbowSettingsSection = lazy(() => import('./RainbowSettingsSection').then((module) => ({ default: module.RainbowSettingsSection })));
const NoteSettingsSection = lazy(() => import('./NoteSettingsSection').then((module) => ({ default: module.NoteSettingsSection })));
const BehaviorSettingsSection = lazy(() => import('./BehaviorSettingsSection').then((module) => ({ default: module.BehaviorSettingsSection })));
const DragSettingsSection = lazy(() => import('./DragSettingsSection').then((module) => ({ default: module.DragSettingsSection })));
const WindowBehaviorSettingsSection = lazy(() => import('./WindowBehaviorSettingsSection').then((module) => ({ default: module.WindowBehaviorSettingsSection })));
const ExperienceSettingsSection = lazy(() => import('./ExperienceSettingsSection').then((module) => ({ default: module.ExperienceSettingsSection })));
const NavigationSettingsSection = lazy(() => import('./NavigationSettingsSection').then((module) => ({ default: module.NavigationSettingsSection })));
const ContextMenuSettingsSection = lazy(() => import('./ContextMenuSettingsSection').then((module) => ({ default: module.ContextMenuSettingsSection })));
const ShortcutSettingsSection = lazy(() => import('./ShortcutSettingsSection').then((module) => ({ default: module.ShortcutSettingsSection })));
const DiagnosticsSettingsSection = lazy(() => import('./DiagnosticsSettingsSection').then((module) => ({ default: module.DiagnosticsSettingsSection })));
const SearchSettingsSection = lazy(() => import('./GlobalSearchSettingsSection').then((module) => ({ default: module.SearchSettingsSection })));
const TransferStationSettingsSection = lazy(() => import('./GlobalSearchSettingsSection').then((module) => ({ default: module.TransferStationSettingsSection })));
const ImageBrowserSettingsSection = lazy(() => import('./GlobalSearchSettingsSection').then((module) => ({ default: module.ImageBrowserSettingsSection })));
const AboutSettingsSection = lazy(() => import('./AboutSettingsSection').then((module) => ({ default: module.AboutSettingsSection })));
const SponsorSettingsSection = lazy(() => import('./SponsorSettingsSection').then((module) => ({ default: module.SponsorSettingsSection })));
const DataSettingsSection = lazy(() => import('./DataSettingsSection').then((module) => ({ default: module.DataSettingsSection })));
const GitHubBackupSettingsSection = lazy(() => import('./GitHubBackupSettingsSection').then((module) => ({ default: module.GitHubBackupSettingsSection })));

export function SettingsPanel() {
  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    if (useAppStore.getState().experience.rememberSettingsTab) {
      try {
        const saved = localStorage.getItem(SETTINGS_TAB_STORAGE_KEY);
        return tabs.find((tab) => tab.id === saved)?.id ?? 'general';
      } catch {}
    }
    return 'general';
  });
  // Suspense 提交实际内容后才允许恢复位置、定位控件。搜索页和占位符不占用分类的滚动记忆。
  const [mountedTab, setMountedTab] = useState<SettingsTab | null>(null);
  const paneRef = useCallback((node: HTMLDivElement | null) => {
    setMountedTab(node ? activeTab : null);
  }, [activeTab]);
  const [settingsFilter, setSettingsFilter] = useState('');
  const [requestedSection, setRequestedSection] = useState<string | null>(null);
  const [requestedFocusText, setRequestedFocusText] = useState<string | null>(null);
  const [requestedTargetId, setRequestedTargetId] = useState<string | null>(null);
  const requestedNavigationRef = useRef(false);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const navListRef = useRef<HTMLDivElement | null>(null);
  const navCursorRef = useRef<HTMLElement | null>(null);
  const settingsOpen = useAppStore((state) => state.settingsOpen);
  const setSettingsOpen = useAppStore((state) => state.setSettingsOpen);
  const display = useAppStore((state) => state.display);
  const behavior = useAppStore((state) => state.behavior);
  const experience = useAppStore((state) => state.experience);
  const shortcuts = useAppStore((state) => state.shortcuts);
  const currentTheme = useAppStore((state) => state.theme);
  const setTheme = useAppStore((state) => state.setTheme);
  const globalSearch = useAppStore((state) => state.globalSearch);
  const transferStation = useAppStore((state) => state.transferStation);
  const imageBrowser = useAppStore((state) => state.imageBrowser);
  const notes = useAppStore((state) => state.notes);
  const rainbow = useAppStore((state) => state.rainbow);
  const updateDisplay = useAppStore((state) => state.updateDisplay);
  const updateGlobalSearch = useAppStore((state) => state.updateGlobalSearch);
  const updateTransferStation = useAppStore((state) => state.updateTransferStation);
  const updateImageBrowser = useAppStore((state) => state.updateImageBrowser);
  const updateNoteSettings = useAppStore((state) => state.updateNoteSettings);
  const updateRainbow = useAppStore((state) => state.updateRainbow);
  const rememberPanel = behavior.rememberSettingsPanelBounds !== false;
  const adaptivePanel = behavior.settingsPanelAdaptiveSize !== false;
  const settingsUiScale = display.settingsUiScale ?? display.uiScale ?? 1;
  const normalizedFilter = normalizeSettingsQuery(settingsFilter);
  const contentReady = !normalizedFilter && mountedTab === activeTab;
  const directlyFilteredTabs = useMemo(() => filterSettingsEntries(tabs, settingsFilter), [settingsFilter]);
  const detailedSearchResults = useMemo(() => searchSettingsItems(settingsFilter, 9), [settingsFilter]);
  const filteredTabs = useMemo(() => {
    if (!normalizedFilter) return tabs;
    const directIds = new Set(directlyFilteredTabs.map((tab) => tab.id));
    const resultTabIds = new Set(detailedSearchResults.map((result) => result.tab));
    return tabs.filter((tab) => directIds.has(tab.id) || resultTabIds.has(tab.id));
  }, [detailedSearchResults, directlyFilteredTabs, normalizedFilter]);

  const {
    panelRef,
    contentRef,
    panelStyle,
    constrained,
    expectedOuterScrollbars,
    outerOverflowing,
    showBackToTop,
    startPanelDrag,
    handleContentScroll,
    scrollToTop,
  } = useSettingsPanelLayout({
    settingsOpen,
    contentReady,
    adaptivePanel,
    rememberPanel,
    rememberScrollPosition: experience.rememberSettingsScrollPosition !== false,
    uiScale: settingsUiScale,
    activeTab,
  });

  // v179: 设置分类宽度可左右拖动（双击复位），宽度存 localStorage。
  const {
    layoutStyle: navLayoutStyle,
    dragging: navDragging,
    startNavResize,
    resetNavWidth,
  } = useSettingsNavResize({ navRef, enabled: settingsOpen });
  useEffect(() => {
    if (!settingsOpen) return;
    if (requestedNavigationRef.current) {
      requestedNavigationRef.current = false;
      return;
    }
    if (!experience.rememberSettingsTab) return setActiveTab('general');
    try {
      const saved = localStorage.getItem(SETTINGS_TAB_STORAGE_KEY) as SettingsTab | null;
      if (saved && tabs.some((tab) => tab.id === saved)) setActiveTab(saved);
    } catch {}
  }, [settingsOpen, experience.rememberSettingsTab]);

  useEffect(() => {
    if (!settingsOpen || !experience.rememberSettingsTab) return;
    try {
      localStorage.setItem(SETTINGS_TAB_STORAGE_KEY, activeTab);
    } catch {}
  }, [activeTab, settingsOpen, experience.rememberSettingsTab]);

  useEffect(() => {
    function handleRequestedTab(event: Event) {
      const raw = (event as CustomEvent<SettingsOpenRequest | SettingsTab>).detail;
      const request = typeof raw === 'string' ? { tab: raw } : raw;
      const tab = request?.tab;
      if (!tab || !tabs.some((entry) => entry.id === tab)) return;
      requestedNavigationRef.current = !useAppStore.getState().settingsOpen;
      setSettingsFilter('');
      setRequestedSection(request.section ?? null);
      // v154: 外部入口（全局命令面板）可以直接带上具体设置项，落到分类后继续展开折叠区并高亮控件。
      setRequestedFocusText(request.focusText ?? null);
      setRequestedTargetId(request.targetId ?? null);
      setActiveTab(tab);
      setSettingsOpen(true);
    }
    window.addEventListener(SETTINGS_TAB_EVENT, handleRequestedTab);
    return () => window.removeEventListener(SETTINGS_TAB_EVENT, handleRequestedTab);
  }, [setSettingsOpen]);

  useEffect(() => {
    if (normalizedFilter && filteredTabs.length && !filteredTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(filteredTabs[0].id);
    }
  }, [activeTab, filteredTabs, normalizedFilter]);

  useEffect(() => {
    if (!settingsOpen || !contentReady || !requestedFocusText) return;
    let cancelled = false;
    let focusTimer = 0;
    const focusText = requestedFocusText.trim().toLocaleLowerCase('zh-CN');

    const locateTarget = (attempt = 0) => {
      if (cancelled || attempt > 8) return;
      const root = contentRef.current;
      if (!root) return;

      if (requestedSection) {
        const section = root.querySelector<HTMLElement>(`[data-settings-section="${CSS.escape(requestedSection)}"]`);
        const collapsedHeader = section?.querySelector<HTMLButtonElement>('.settings-collapse-header[aria-expanded="false"]');
        if (collapsedHeader) {
          collapsedHeader.click();
          focusTimer = window.setTimeout(() => locateTarget(attempt + 1), experience.reduceMotion ? 20 : 70);
          return;
        }
      }

      const exactTarget = requestedTargetId
        ? root.querySelector<HTMLElement>(`[data-settings-target="${CSS.escape(requestedTargetId)}"]`)
        : null;
      const tagged = Array.from(root.querySelectorAll<HTMLElement>('[data-settings-focus]')).find((element) =>
        (element.dataset.settingsFocus ?? '').toLocaleLowerCase('zh-CN').includes(focusText),
      );
      const candidates = Array.from(root.querySelectorAll<HTMLElement>('h3, h4, label, strong, button, .settings-row, .settings-subtitle, .settings-collapse-title, .settings-layout-help-card'));
      const textTarget = candidates.find((element) => (element.textContent ?? '').trim().toLocaleLowerCase('zh-CN').includes(focusText));
      const target = exactTarget ?? tagged ?? textTarget;

      // v138: 折叠块内容改为常驻 DOM（visibility 隐藏），命中的目标若在收起块内，先点开展开再重试
      const collapsedAncestor = target?.closest<HTMLElement>('.settings-collapse-block.is-collapsed');
      if (collapsedAncestor) {
        collapsedAncestor.querySelector<HTMLButtonElement>('.settings-collapse-header')?.click();
        focusTimer = window.setTimeout(() => locateTarget(attempt + 1), experience.reduceMotion ? 20 : 80);
        return;
      }

      if (!target && attempt < 5) {
        focusTimer = window.setTimeout(() => locateTarget(attempt + 1), 60);
        return;
      }

      const fallback = requestedSection
        ? root.querySelector<HTMLElement>(`[data-settings-section="${CSS.escape(requestedSection)}"]`)
        : root.querySelector<HTMLElement>('.settings-section');
      const resolvedTarget = target ?? fallback;
      if (!resolvedTarget) return;

      const highlightTarget = resolvedTarget.closest<HTMLElement>('.settings-row, .field-row, .check-row, .button-row, .settings-layout-help-card') ?? resolvedTarget;
      highlightTarget.scrollIntoView({ behavior: experience.reduceMotion ? 'auto' : 'smooth', block: 'center' });
      highlightTarget.classList.remove('settings-search-highlight');
      void highlightTarget.offsetWidth;
      highlightTarget.classList.add('settings-search-highlight');
      const control = highlightTarget.matches('input, select, button, textarea')
        ? highlightTarget
        : highlightTarget.querySelector<HTMLElement>('input, select, button, textarea');
      if (exactTarget && control && typeof control.focus === 'function') {
        try { control.focus({ preventScroll: true }); } catch { control.focus(); }
      }
      window.setTimeout(() => highlightTarget.classList.remove('settings-search-highlight'), experience.reduceMotion ? 500 : 1900);
      setRequestedSection(null);
      setRequestedFocusText(null);
      setRequestedTargetId(null);
    };

    focusTimer = window.setTimeout(() => locateTarget(), 80);
    return () => {
      cancelled = true;
      window.clearTimeout(focusTimer);
    };
  }, [activeTab, contentReady, contentRef, experience.reduceMotion, requestedFocusText, requestedSection, requestedTargetId, settingsOpen]);

  function openSearchResult(result: SettingsSearchItem) {
    setRequestedSection(result.section ?? null);
    setRequestedFocusText(result.focusText ?? result.label);
    setRequestedTargetId(result.targetId ?? null);
    setActiveTab(result.tab);
    setSettingsFilter('');
  }

  function renderSearchQuickControl(result: SettingsSearchItem) {
    const control = result.quickControl;
    if (!control) return null;
    if (control.kind === 'toggle' && control.setting === 'showFullItemName') {
      const checked = display.showFullItemName === true;
      return (
        <label className="settings-search-inline-toggle" title="可直接修改，无需进入设置分类">
          <span>{checked ? '已开启' : '已关闭'}</span>
          <input
            type="checkbox"
            checked={checked}
            aria-label="完整显示项目名称"
            onChange={(event) => updateDisplay({ showFullItemName: event.target.checked })}
          />
        </label>
      );
    }
    if (control.kind === 'toggle' && control.setting === 'sidebarShowFullNames') {
      const checked = display.sidebarShowFullNames === true;
      return (
        <label className="settings-search-inline-toggle" title="可直接修改，无需进入设置分类">
          <span>{checked ? '已开启' : '已关闭'}</span>
          <input
            type="checkbox"
            checked={checked}
            aria-label="完整显示子目录名称"
            onChange={(event) => updateDisplay({ sidebarShowFullNames: event.target.checked })}
          />
        </label>
      );
    }
    if (control.kind === 'toggle' && control.setting === 'modernWinUI3Mode') {
      const checked = display.modernWinUI3Mode === true;
      return (
        <label className="settings-search-inline-toggle" title="可直接修改，无需进入设置分类">
          <span>{checked ? '已开启' : '已关闭'}</span>
          <input
            type="checkbox"
            checked={checked}
            aria-label="现代 WinUI 3 模式"
            onChange={(event) => updateDisplay({ modernWinUI3Mode: event.target.checked })}
          />
        </label>
      );
    }
    if (control.kind === 'toggle' && control.setting === 'colorfulTextEnabled') {
      const checked = display.colorfulTextEnabled !== false;
      return (
        <label className="settings-search-inline-toggle" title="可直接修改，无需进入设置分类">
          <span>{checked ? '已开启' : '已关闭'}</span>
          <input
            type="checkbox"
            checked={checked}
            aria-label="文字色彩点缀"
            onChange={(event) => updateDisplay({ colorfulTextEnabled: event.target.checked })}
          />
        </label>
      );
    }
    if (control.kind === 'toggle' && control.setting === 'presentationMode') {
      const checked = display.presentationMode === true;
      return (
        <label className="settings-search-inline-toggle" title="可直接修改，无需进入设置分类">
          <span>{checked ? '已开启' : '已关闭'}</span>
          <input
            type="checkbox"
            checked={checked}
            aria-label="演示模式"
            onChange={(event) => updateDisplay({ presentationMode: event.target.checked })}
          />
        </label>
      );
    }
    if (control.kind === 'toggle' && control.setting === 'autoFillGrid') {
      const checked = display.autoFillGrid === true;
      return (
        <label className="settings-search-inline-toggle" title="可直接修改，无需进入设置分类">
          <span>{checked ? '已开启' : '已关闭'}</span>
          <input
            type="checkbox"
            checked={checked}
            aria-label="自动填充空位"
            onChange={(event) => updateDisplay({ autoFillGrid: event.target.checked })}
          />
        </label>
      );
    }
    if (control.kind === 'range' && control.setting === 'charsPerLine') {
      return (
        <label className="settings-search-inline-range" title="可直接修改，无需进入设置分类">
          <input
            type="range"
            min={control.min}
            max={control.max}
            step={control.step ?? 1}
            value={display.charsPerLine}
            aria-label="项目名称每行换行字数"
            onChange={(event) => updateDisplay({ charsPerLine: Number(event.target.value) })}
          />
          <strong>{display.charsPerLine} 字</strong>
        </label>
      );
    }
    if (control.kind === 'range' && control.setting === 'fontScale') {
      const percent = Math.round((display.fontScale ?? 1) * 100);
      return (
        <label className="settings-search-inline-range" title="可直接修改，无需进入设置分类">
          <input
            type="range"
            min={control.min}
            max={control.max}
            step={control.step ?? 5}
            value={percent}
            aria-label="整体字号百分比"
            onChange={(event) => updateDisplay({ fontScale: Number(event.target.value) / 100 })}
          />
          <strong>{percent}%</strong>
        </label>
      );
    }
    if (control.kind === 'range' && control.setting === 'settingsFontSize') {
      const size = display.settingsFontSize ?? 12;
      return (
        <label className="settings-search-inline-range" title="可直接修改，无需进入设置分类">
          <input
            type="range"
            min={control.min}
            max={control.max}
            step={control.step ?? 1}
            value={size}
            aria-label="设置界面字号"
            onChange={(event) => updateDisplay({ settingsFontSize: Number(event.target.value) })}
          />
          <strong>{size} px</strong>
        </label>
      );
    }
    return null;
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!settingsOpen) return;
      if (shortcutMatchesEvent(shortcuts.focusPageSearch, event)) {
        event.preventDefault();
        event.stopPropagation();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      if (shortcutMatchesEvent(shortcuts.closeOverlay, event)) {
        event.preventDefault();
        event.stopPropagation();
        if (settingsFilter) setSettingsFilter('');
        else setSettingsOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [setSettingsOpen, settingsFilter, settingsOpen, shortcuts]);

  const presence = usePresenceTransition(settingsOpen, experience.reduceMotion ? 0 : 220);

  // v179: 分类选中态由一块滑动高亮（光标）表现，参考时间管理器的 selectionGlow。
  useSettingsNavCursor({
    navRef: navListRef,
    cursorRef: navCursorRef,
    selector: 'button.active',
    activeKey: `${activeTab}:${normalizedFilter}`,
    active: settingsOpen && presence.rendered,
    reduceMotion: experience.reduceMotion,
    persistKey: 'settings-nav',
  });

  if (!presence.rendered) return null;

  const scrollSafetyActive = adaptivePanel && (expectedOuterScrollbars || outerOverflowing);

  return (
    <div className={`modal-backdrop settings-floating-layer ${scrollSafetyActive ? 'settings-floating-layer-scrollable' : ''} ${presence.closing ? 'is-closing' : ''}`} aria-hidden={presence.closing || undefined}>
      <div
        ref={panelRef}
        className={`modal-card settings-panel categorized-settings-panel floating-settings-panel ${adaptivePanel ? 'settings-panel-adaptive' : ''} ${constrained ? 'settings-panel-constrained' : ''} ${scrollSafetyActive ? 'settings-panel-needs-scroll' : ''} ${experience.showSettingsDescriptions === false ? 'settings-descriptions-hidden' : ''} ${experience.reduceMotion ? 'settings-reduce-motion' : ''} ${presence.closing ? 'is-closing' : ''}`}
        style={panelStyle}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <BackgroundMediaLayer
          className="settings-background-media-layer"
          enabled={display.settingsBackgroundEnabled}
          source={display.settingsBackgroundImage}
          mediaKind={display.settingsBackgroundMediaKind}
          fit={display.settingsBackgroundFit}
          positionX={display.settingsBackgroundPositionX ?? 50}
          positionY={display.settingsBackgroundPositionY ?? 50}
          opacity={display.settingsBackgroundOpacity ?? 0.62}
          dim={display.settingsBackgroundDim ?? 0.18}
          blur={display.settingsBackgroundBlur ?? 0}
          motionEnabled={display.settingsBackgroundMotionEnabled !== false}
          playbackRate={display.settingsBackgroundPlaybackRate ?? 1}
          pauseWhenHidden={display.settingsBackgroundPauseWhenHidden !== false}
          containAmbient={display.settingsBackgroundContainAmbient !== false}
          reduceMotion={experience.reduceMotion}
        />
        <div className={`settings-header compact-settings-header ${adaptivePanel ? '' : 'settings-drag-header'}`} onMouseDown={startPanelDrag}>
          <img className="settings-brand-logo" src={settingsBrandLogo} alt="赛丽月光启动器" width={156} height={74} draggable={false} />
          <button className="icon-button" onClick={() => setSettingsOpen(false)} title="关闭设置" aria-label="关闭设置"><X size={17} /></button>
        </div>
        <div className="settings-layout" style={navLayoutStyle}>
          <nav ref={navRef} className={`settings-nav ${experience.compactSettingsNav ? 'compact' : ''}`} aria-label="设置分类">
            <div className="settings-nav-search-wrap">
              <input
                ref={searchRef}
                className="settings-nav-search"
                value={settingsFilter}
                onChange={(event) => setSettingsFilter(event.target.value)}
                placeholder="搜索设置 / 拼音 / 首字母"
                title={`搜索设置，支持中文、拼音和首字母（${formatShortcut(shortcuts.focusPageSearch) || '未设置快捷键'}）`}
                aria-label={`搜索设置分类和关键词，支持中文、拼音和首字母，快捷键 ${formatShortcut(shortcuts.focusPageSearch) || '未设置'}`}
              />
              {settingsFilter && <button type="button" className="settings-nav-search-clear" title="清空搜索" onClick={() => setSettingsFilter('')}><X size={13} /></button>}
            </div>
            <div ref={navListRef} className="settings-nav-list">
              <span ref={navCursorRef} className="settings-nav-cursor" aria-hidden="true" />
              {filteredTabs.map((tab) => {
                const Icon = tab.icon;
                return <button type="button" key={tab.id} className={activeTab === tab.id ? 'active' : ''} aria-current={activeTab === tab.id ? 'page' : undefined} title={tab.label} onClick={() => { setRequestedSection(null); setRequestedFocusText(null); setRequestedTargetId(null); setSettingsFilter(''); setActiveTab(tab.id); }}><Icon size={16} /><span>{tab.label}</span></button>;
              })}
              {filteredTabs.length === 0 && <div className="settings-nav-empty" role="status" aria-live="polite">没有匹配的设置分类</div>}
            </div>
          </nav>
          <button
            type="button"
            className={`settings-nav-resizer ${navDragging ? 'is-dragging' : ''}`}
            onPointerDown={startNavResize}
            onDoubleClick={resetNavWidth}
            title="拖动调整分类宽度，双击恢复默认"
            aria-label="拖动调整设置分类宽度，双击恢复默认宽度"
            tabIndex={-1}
          />
          <div ref={contentRef} className="settings-content" onScroll={handleContentScroll}>
            {normalizedFilter ? (
              <section className="settings-detailed-search-page" aria-label="具体设置搜索结果">
                <div className="settings-detailed-search-heading">
                  <div><h3>搜索结果</h3><p>带开关或滑杆的结果可直接修改；其他结果点击后定位并高亮。</p></div>
                  <span>{detailedSearchResults.length} 项</span>
                 </div>
                {detailedSearchResults.length > 0 ? (
                  <div className="settings-detailed-search-list">
                    {detailedSearchResults.map((result) => result.quickControl ? (
                      <div className="settings-detailed-search-result settings-detailed-search-result-quick" key={result.id}>
                        <span className="settings-detailed-search-result-copy">
                          <strong>{result.label}</strong>
                          <small>{result.description}</small>
                          <button type="button" className="settings-search-locate-button" onClick={() => openSearchResult(result)}>定位到“{tabs.find((tab) => tab.id === result.tab)?.label ?? result.tab}”</button>
                        </span>
                        <div className="settings-detailed-search-quick-control">{renderSearchQuickControl(result)}</div>
                      </div>
                    ) : (
                      <button type="button" className="settings-detailed-search-result" key={result.id} onClick={() => openSearchResult(result)}>
                        <span><strong>{result.label}</strong><small>{result.description}</small></span>
                        <span>{tabs.find((tab) => tab.id === result.tab)?.label ?? result.tab}</span>
                      </button>
                    ))}
                   </div>
                ) : (
                  <div className="settings-detailed-search-empty">没有匹配到具体设置。支持中文、完整拼音和拼音首字母，例如“浏览器 / liulanqi / llq”。</div>
                )}
              </section>
            ) : (
              <Suspense key={activeTab} fallback={<div className="settings-tab-loading" role="status">正在加载设置…</div>}>
                <div ref={paneRef} className={`settings-tab-pane ${experience.settingsTabAnimation !== false && !experience.reduceMotion ? 'animate' : ''}`}>
                  {activeTab === 'general' && <ThemeGallerySection currentTheme={currentTheme} onSelectTheme={(theme) => setTheme(theme.id)} />}
                  {activeTab === 'interface' && <InterfaceSettingsSection requestedSection={requestedSection} onRequestedSectionHandled={() => setRequestedSection(null)} />}
                  {activeTab === 'font' && <FontSettingsSection />}
                  {activeTab === 'icons' && <IconSettingsSection />}
                  {activeTab === 'rainbow' && <RainbowSettingsSection rainbow={rainbow} onChangeRainbow={updateRainbow} />}
                  {activeTab === 'notes' && <NoteSettingsSection notes={notes} onChangeNotes={updateNoteSettings} />}
                  {activeTab === 'behavior' && <BehaviorSettingsSection />}
                  {activeTab === 'drag' && <DragSettingsSection />}
                  {activeTab === 'window' && <WindowBehaviorSettingsSection />}
                  {activeTab === 'experience' && <ExperienceSettingsSection />}
                  {activeTab === 'navigation' && <NavigationSettingsSection />}
                  {activeTab === 'contextMenus' && <ContextMenuSettingsSection />}
                  {activeTab === 'shortcuts' && <ShortcutSettingsSection />}
                  {activeTab === 'diagnostics' && <DiagnosticsSettingsSection />}
                  {activeTab === 'search' && <SearchSettingsSection globalSearch={globalSearch} display={display} onChangeGlobalSearch={updateGlobalSearch} onChangeDisplay={updateDisplay} />}
                  {activeTab === 'transfer' && <TransferStationSettingsSection transferStation={transferStation} onChangeTransferStation={updateTransferStation} />}
                  {activeTab === 'image' && <ImageBrowserSettingsSection imageBrowser={imageBrowser} onChangeImageBrowser={updateImageBrowser} />}
                  {activeTab === 'about' && <AboutSettingsSection />}
                  {activeTab === 'sponsor' && <SponsorSettingsSection />}
                  {activeTab === 'data' && <><DataSettingsSection onReset={() => setActiveTab('general')} /><GitHubBackupSettingsSection /></>}
                </div>
              </Suspense>
            )}
          </div>
        </div>
        {showBackToTop && (
          <button type="button" className="settings-back-to-top" onClick={scrollToTop} title="返回当前设置分类顶部">
            <ArrowUp size={15} />
          </button>
        )}
        <div className="settings-resize-hint settings-footer-bar">
          <span>
            {scrollSafetyActive
              ? '可用空间较小，已启用滚动保护'
              : '固定居中 · 分类与内容独立滚动'}
          </span>
          <button className="settings-footer-close" onClick={() => setSettingsOpen(false)} title="关闭设置"><X size={14} /></button>
        </div>
      </div>
    </div>
  );
}
