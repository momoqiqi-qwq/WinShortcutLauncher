import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { pictureDialogDefaultPath } from '../../lib/imageDialog';
import { ChevronRight, ClipboardPaste, Crosshair, FilePlus2, FolderPlus, FolderSymlink, Globe, ImagePlus, LayoutGrid, Link2, RefreshCw, Wrench, Grid2X2, ArrowDownAZ, Clock3, TrendingUp, Tags, StickyNote, Type, FileCode2 } from 'lucide-react';
import { getMappedPath, isMappedDirectory } from '../../lib/mappedFolder';
import { isHtmlDirectory } from '../../lib/htmlFolder';
import { IMAGE_CARD_EXTENSIONS } from '../../lib/imageCard';
import { addImageCards } from '../../lib/imageImport';
import { createTextBoxItem } from '../../lib/textBox';
import { uiPickLinkSource } from '../../lib/linkSourcePicker';
import { describeLinkSource, getDirectoryContentKind, isPendingLinkDirectoryId, localPasteTarget } from '../../lib/directoryLinks';
import { getActiveConfigProfileId, getWorkspaceOwner } from '../../lib/configProfiles';
import { useMemo, useState, type FormEvent } from 'react';
import type { AreaContextMenuItemId, BrowserRouteOverride, ContextMenuState, DirectoryKind, ItemClickAction, ShortcutItem, SortMode, ViewMode } from '../../types';
import { getEffectiveDisplay, useAppStore } from '../../stores/appStore';
import { createShortcutItemsFromPaths, createUrlShortcut } from '../../lib/createShortcutItems';
import { cancelExePick, startExePick, type ExePickResult } from '../../lib/exePick';
import { makeId } from '../../lib/id';
import { systemToolsGroup } from '../../data/systemTools';
import { MenuScroll } from './MenuScroll';
import { useSmartMenuPosition } from './useSmartMenuPosition';
import { buildOnlineFaviconUrl } from '../../lib/faviconProviders';
import { refreshShortcutIcon } from '../../lib/refreshShortcutIcon';
import { getItemsNeedingPageIconRefresh } from '../../lib/pageIconPolicy';
import { showLauncherNotice } from '../../lib/notify';
import { useDirectoryCreator } from '../../hooks/useDirectoryCreator';
import { BrowserRoutePicker } from '../Settings/BrowserRoutePicker';
import { useBrowserCatalog } from '../../hooks/useBrowserCatalog';
import { ItemClickActionPicker } from '../ItemInteraction/ItemClickActionPicker';
import { ContextMenuSectionLabel } from './ContextMenuSectionLabel';
import { getDirectoryKindLabel } from '../../lib/directoryExperience';

interface AreaContextMenuProps {
  menu: Extract<ContextMenuState, { kind: 'area' }>;
  onClose: () => void;
}

/**
 * v246：侧栏空白处和内容区空白处彻底分开，各管一摊，条目零交叉。
 *  - 侧栏（menu.source === 'sidebar'）：只放目录结构相关 —— 新建子目录、子目录列数、完整子目录名称。
 *  - 内容区：只放项目与视图相关 —— 粘贴、链接父目录、添加文件/文件夹/图片/文本框/EXE/网址/系统功能、
 *    图标大小、查看方式、排序方式、统一-图标大小/查看方式/排序方式、刷新本页图标。
 * 放在这个集合里的 ID 只在侧栏出现，其余 ID 只在内容区出现。
 */
const SIDEBAR_AREA_ITEM_IDS: ReadonlySet<AreaContextMenuItemId> = new Set<AreaContextMenuItemId>([
  'createDirectory',
  'linkDirectory',
  'directoryColumns',
  'sidebarFullNames',
]);

function normalizeOpenResult(result: string | string[] | null): string[] {
  if (!result) return [];
  return Array.isArray(result) ? result : [result];
}

async function resolveWebsiteIcon(url: string, saveLocal: boolean, providerId = 'auto', fallback = true) {
  if (saveLocal) {
    const localIcon = await invoke<string>('fetch_website_favicon', { url, providerId, fallback }).catch(() => '');
    if (localIcon) return localIcon;
  }
  return buildOnlineFaviconUrl(url, providerId as any);
}

export function AreaContextMenu({ menu, onClose }: AreaContextMenuProps) {
  const activeGroupId = useAppStore((state) => state.activeGroupId);
  const activeDirectoryId = useAppStore((state) => state.activeDirectoryId);
  const activeGroup = useAppStore((state) => state.getActiveGroup());
  const activeDirectory = useAppStore((state) => state.getActiveDirectory());
  const globalDisplay = useAppStore((state) => state.display);
  const imageBrowser = useAppStore((state) => state.imageBrowser);
  const experience = useAppStore((state) => state.experience);
  const browserRouter = useAppStore((state) => state.browserRouter);
  const globalLaunchMode = useAppStore((state) => state.behavior.launchMode);
  const hiddenItems = new Set(experience.areaContextMenuHiddenItems ?? []);
  const isSidebarMenu = menu.source === 'sidebar';
  const addItems = useAppStore((state) => state.addItems);
  const updateDisplay = useAppStore((state) => state.updateDisplay);
  const updateDirectoryDisplay = useAppStore((state) => state.updateDirectoryDisplay);
  const setGroupSidebarColumns = useAppStore((state) => state.setGroupSidebarColumns);
  const updateItem = useAppStore((state) => state.updateItem);
  const sortDirectoryItems = useAppStore((state) => state.sortDirectoryItems);
  const clearSelection = useAppStore((state) => state.clearSelection);
  const itemClipboard = useAppStore((state) => state.itemClipboard);
  const itemClipboardMode = useAppStore((state) => state.itemClipboardMode);
  const pasteItemsToDirectory = useAppStore((state) => state.pasteItemsToDirectory);
  const addToStartMenu = useAppStore((state) => state.addToStartMenu);
  const addUrlToStartMenu = useAppStore((state) => state.addUrlToStartMenu);
  const refreshStartMenu = useAppStore((state) => state.refreshStartMenu);
  const addToMappedFolder = useAppStore((state) => state.addToMappedFolder);
  const addUrlToMappedFolder = useAppStore((state) => state.addUrlToMappedFolder);
  const refreshMappedFolder = useAppStore((state) => state.refreshMappedFolder);
  const createDirectory = useDirectoryCreator();
  const display = useMemo(() => getEffectiveDisplay(globalDisplay, activeDirectory), [globalDisplay, activeDirectory]);
  type AreaSubmenu = 'directory' | 'system' | 'icon' | 'view' | 'sort' | 'columns' | 'globalIcon' | 'globalView' | 'globalSort' | null;
  const [openSubmenu, setOpenSubmenu] = useState<AreaSubmenu>(null);
  const [urlDialogOpen, setUrlDialogOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [urlNameDraft, setUrlNameDraft] = useState('');
  const [urlAutoFetchIcon, setUrlAutoFetchIcon] = useState(true);
  const [urlBrowserRoute, setUrlBrowserRoute] = useState<BrowserRouteOverride>({ mode: 'inherit' });
  const [urlSingleClickAction, setUrlSingleClickAction] = useState<ItemClickAction>('inherit');
  const [urlDoubleClickAction, setUrlDoubleClickAction] = useState<ItemClickAction>('inherit');
  const [urlError, setUrlError] = useState('');
  // v172「添加EXE」：先倒计时让用户把光标挪到目标程序上，再隐藏主窗口开始拾取。
  const [exePickOpen, setExePickOpen] = useState(false);
  const [exePickPhase, setExePickPhase] = useState<'idle' | 'counting' | 'picking' | 'done'>('idle');
  const [exePickCountdown, setExePickCountdown] = useState(3);
  const [exePickResult, setExePickResult] = useState<ExePickResult | null>(null);
  const { catalog: browserCatalog } = useBrowserCatalog(browserRouter.customBrowsers, urlDialogOpen);
  const { ref, style, submenuClassName, fitSubmenus } = useSmartMenuPosition(menu.x, menu.y, 8, 300);
  const activeKind = activeDirectory?.kind ?? 'normal';
  const contentKind = getDirectoryContentKind(activeDirectory);
  // 「全部」只能写到明确的普通目录，不能回退到聚合页自身。
  const pasteTarget = localPasteTarget(activeDirectory, activeGroup);
  const target = activeKind === 'all' ? pasteTarget : activeDirectory;
  const targetDirectoryId = target?.id ?? '';
  // 镜像类子目录（开始菜单 / 映射文件夹）的内容来自真实文件夹，
  // 添加动作要写进那个文件夹，而不是配置。
  const isStartMenuActive = contentKind === 'startMenu';
  const isMappedActive = isMappedDirectory(activeDirectory);
  const activeMappedRoot = isMappedActive ? getMappedPath(activeDirectory) : '';
  // v173: HTML 子目录的内容来自被扫描的文件夹，配置侧不存项目，添加/粘贴一律不适用。
  const isHtmlActive = isHtmlDirectory(activeDirectory);
  const hasGrid = Boolean(activeDirectory && contentKind !== 'notes');
  const supportsItems = hasGrid && !isHtmlActive;
  const canAdd = supportsItems && targetDirectoryId && !isPendingLinkDirectoryId(targetDirectoryId)
    && (contentKind !== 'all' || activeKind === 'all') && (!isMappedActive || activeMappedRoot);
  function show(id: AreaContextMenuItemId): boolean {
    if (hiddenItems.has(id) || isSidebarMenu !== SIDEBAR_AREA_ITEM_IDS.has(id)) return false;
    switch (id) {
      case 'createDirectory':
      case 'linkDirectory': return Boolean(activeGroup && activeKind !== 'all');
      case 'directoryColumns':
      case 'sidebarFullNames':
      case 'linkGroup': return true;
      case 'paste': return Boolean(pasteTarget);
      case 'addText':
      case 'addSystem':
      case 'addImage': return Boolean(canAdd && !isStartMenuActive && !isMappedActive);
      case 'addFile':
      case 'addFolder':
      case 'addExe':
      case 'addUrl': return Boolean(canAdd);
      case 'viewMode':
      case 'globalViewMode':
      case 'refreshIcons': return hasGrid;
      default: return supportsItems;
    }
  }
  const refreshHtmlFolder = useAppStore(state => state.refreshHtmlFolder);
  const addLinkedDirectory = useAppStore((state) => state.addLinkedDirectory);
  const addLinkedGroup = useAppStore((state) => state.addLinkedGroup);
  const syncLinks = useAppStore((state) => state.syncLinks);

  async function addSubdirectory(kind: DirectoryKind, name: string) {
    setOpenSubmenu(null);
    const created = await createDirectory(kind, name);
    if (created) onClose();
  }

  /** v169: 在这里新建一个链接子目录（内容来自别的子目录，可跨配置）。 */
  async function addLinkedSubdirectory() {
    setOpenSubmenu(null);
    if (!activeGroup) return;
    const ref = await uiPickLinkSource('directory', `把子目录链接进「${activeGroup.name}」`);
    if (!ref) return;
    addLinkedDirectory(activeGroup.id, ref);
    showLauncherNotice(`已建立链接子目录：${describeLinkSource(ref, { groups: useAppStore.getState().groups, activeProfileId: getActiveConfigProfileId() ?? '' })}`);
    void syncLinks();
    onClose();
  }

  /** v169: 新建一个链接父目录（整个父目录跨配置镜像）。 */
  async function addLinkedParent() {
    setOpenSubmenu(null);
    const ref = await uiPickLinkSource('group', '新建链接父目录');
    if (!ref) return;
    addLinkedGroup(ref);
    showLauncherNotice(`已建立链接父目录：${describeLinkSource(ref, { groups: useAppStore.getState().groups, activeProfileId: getActiveConfigProfileId() ?? '' })}`);
    void syncLinks();
    onClose();
  }

  async function addPickedPaths(directory: boolean) {
    const picked = await open({
      multiple: !directory,
      directory,
      title: directory ? '选择要添加的文件夹' : '选择要添加的文件'
    });
    const paths = normalizeOpenResult(picked as string | string[] | null);
    if (!paths.length) return;
    await addPaths(paths);
  }

  /**
   * v188「添加图片」：选图片 → 生成的项目带上 imageSize，卡片直接显示图片本身，
   * 边框能拖拽改大小。选进来的非图片文件按普通项目加，不会强行套图片卡。
   */
  async function addPickedImages() {
    setOpenSubmenu(null);
    const owner = getWorkspaceOwner();
    const picked = await open({
      multiple: true,
      directory: false,
      title: '选择要添加的图片',
      // v249：默认目录跟着「设置 → 图片预览 → 添加图片」走；没设或目录不在就不传，交给系统决定。
      defaultPath: await pictureDialogDefaultPath(imageBrowser.addImageDir),
      filters: [{ name: '图片', extensions: IMAGE_CARD_EXTENSIONS }]
    });
    const paths = normalizeOpenResult(picked as string | string[] | null);
    if (!paths.length || owner !== getWorkspaceOwner()) return;
    // 镜像子目录（开始菜单 / 映射文件夹）的内容来自真实文件夹，配置里没有项目可存，
    // 图片卡片尺寸也就没地方记 —— 退回普通添加。
    if (isStartMenuActive || isMappedActive) {
      await addPaths(paths);
      return;
    }
    onClose();
    await addImageCards(activeGroupId, targetDirectoryId, paths, owner);
  }

  /** v193「添加文本框」：在当前子目录放一块可直接双击改字的文本卡片，边框能拖拽改大小。 */
  function addTextBox() {
    setOpenSubmenu(null);
    if (!targetDirectoryId) return;
    addItems(activeGroupId, targetDirectoryId, [createTextBoxItem()]);
    onClose();
  }

  /** 把一批真实路径加进当前子目录（开始菜单 / 映射文件夹走各自的写入通道）。 */
  async function addPaths(paths: string[]) {
    if (!paths.length) return;

    if (isStartMenuActive) {
      onClose();
      try {
        const result = await addToStartMenu(paths);
        const parts: string[] = [];
        if (result.created.length) parts.push(`已在开始菜单创建 ${result.created.length} 个快捷方式`);
        if (result.skipped.length) parts.push(`${result.skipped.length} 个已在开始菜单中，已跳过`);
        if (result.errors.length) parts.push(`失败 ${result.errors.length} 个：${result.errors[0]}`);
        showLauncherNotice(parts.length ? parts.join('；') : '没有写入任何快捷方式');
      } catch (error) {
        showLauncherNotice(`写入开始菜单失败：${String(error)}`);
      }
      return;
    }

    if (isMappedActive) {
      onClose();
      try {
        const result = await addToMappedFolder(activeDirectoryId, paths);
        const parts: string[] = [];
        if (result.created.length) parts.push(`已在映射文件夹创建 ${result.created.length} 个快捷方式`);
        if (result.skipped.length) parts.push(`${result.skipped.length} 个已在映射文件夹中，已跳过`);
        if (result.errors.length) parts.push(`失败 ${result.errors.length} 个：${result.errors[0]}`);
        showLauncherNotice(parts.length ? parts.join('；') : '没有写入任何快捷方式');
      } catch (error) {
        showLauncherNotice(`写入映射文件夹失败：${String(error)}`);
      }
      return;
    }

    const items = await createShortcutItemsFromPaths(paths);
    addItems(activeGroupId, targetDirectoryId, items);
    onClose();
  }

  /** 打开「添加EXE」窗口（还没开始拾取，先让用户看清楚怎么操作）。 */
  function openExePick() {
    setOpenSubmenu(null);
    setExePickPhase('idle');
    setExePickCountdown(3);
    setExePickResult(null);
    setExePickOpen(true);
  }

  function closeExePickDialog() {
    if (exePickPhase === 'picking') void cancelExePick();
    setExePickOpen(false);
    setExePickPhase('idle');
    setExePickResult(null);
  }

  const sleep = (ms: number) => new Promise<void>((resolve) => { window.setTimeout(resolve, ms); });

  /**
   * 倒计时 3 秒 → 隐藏主窗口开始拾取 → 结果回来后再弹确认。
   * 倒计时是给用户挪光标的：拾取一旦开始主窗口就收起来了，没有第二次准备机会。
   */
  async function beginExePick() {
    setExePickResult(null);
    setExePickPhase('counting');
    for (let remaining = 3; remaining >= 1; remaining -= 1) {
      setExePickCountdown(remaining);
      await sleep(700);
    }
    setExePickPhase('picking');
    const result = await startExePick();
    setExePickResult(result);
    setExePickPhase('done');
  }

  async function confirmExePick() {
    const target = exePickResult?.target;
    if (!target?.path) return;
    setExePickOpen(false);
    setExePickPhase('idle');
    setExePickResult(null);
    await addPaths([target.path]);
    showLauncherNotice(`已添加程序：${target.name}`);
  }

  function addUrl() {
    setOpenSubmenu(null);
    setUrlDraft('');
    setUrlNameDraft('');
    setUrlAutoFetchIcon(true);
    setUrlBrowserRoute({ mode: 'inherit' });
    setUrlSingleClickAction('inherit');
    setUrlDoubleClickAction('inherit');
    setUrlError('');
    setUrlDialogOpen(true);
  }

  async function submitUrl(event?: FormEvent) {
    event?.preventDefault();
    const rawUrl = urlDraft.trim();
    if (!rawUrl) {
      setUrlError('请输入网址');
      return;
    }
    const normalizedUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    try {
      // 只校验结构，不限制域名类型，支持 localhost / IP / 内网地址。
      new URL(normalizedUrl);
    } catch {
      setUrlError('网址格式不正确');
      return;
    }
    if (isStartMenuActive) {
      const startMenuName = urlNameDraft.trim() || createUrlShortcut(normalizedUrl).name;
      try {
        await addUrlToStartMenu(normalizedUrl, startMenuName);
      } catch (error) {
        setUrlError(String(error));
        return;
      }
      setUrlDialogOpen(false);
      onClose();
      showLauncherNotice(`已在开始菜单创建网址快捷方式：${startMenuName}`);
      return;
    }

    if (isMappedActive) {
      const mappedName = urlNameDraft.trim() || createUrlShortcut(normalizedUrl).name;
      try {
        await addUrlToMappedFolder(activeDirectoryId, normalizedUrl, mappedName);
      } catch (error) {
        setUrlError(String(error));
        return;
      }
      setUrlDialogOpen(false);
      onClose();
      showLauncherNotice(`已在映射文件夹创建网址快捷方式：${mappedName}`);
      return;
    }

    const item = createUrlShortcut(normalizedUrl, urlNameDraft.trim() || undefined);
    item.browserRoute = urlBrowserRoute;
    if (urlSingleClickAction !== 'inherit') item.singleClickAction = urlSingleClickAction;
    if (urlDoubleClickAction !== 'inherit') item.doubleClickAction = urlDoubleClickAction;
    addItems(activeGroupId, targetDirectoryId, [item]);
    setUrlDialogOpen(false);
    onClose();
    if (urlAutoFetchIcon) {
      const icon = await resolveWebsiteIcon(normalizedUrl, globalDisplay.autoSaveWebsiteIcon !== false, globalDisplay.faviconProvider ?? 'auto', globalDisplay.faviconProviderFallback !== false);
      if (icon) updateItem(item.id, { icon });
    }
  }

  function closeUrlDialog() {
    setUrlDialogOpen(false);
    setUrlError('');
  }

  function addSystemTool(item: ShortcutItem) {
    addItems(activeGroupId, targetDirectoryId, [{ ...item, id: makeId('item'), order: 0 }]);
    onClose();
  }

  function pasteItems() {
    const count = pasteItemsToDirectory(targetDirectoryId);
    if (count > 0) {
      showLauncherNotice(itemClipboardMode === 'cut'
        ? `已移动 ${count} 个项目到当前子目录`
        : `已粘贴 ${count} 个项目到当前子目录`);
    }
    onClose();
  }

  async function refreshIcons() {
    if (isHtmlActive) {
      onClose();
      await refreshHtmlFolder(activeDirectoryId);
      const error = useAppStore.getState().htmlError[activeDirectoryId];
      showLauncherNotice(error ? `刷新 HTML 目录失败：${error}` : '已刷新 HTML 目录');
      return;
    }
    if (isStartMenuActive) {
      onClose();
      await refreshStartMenu();
      const state = useAppStore.getState();
      showLauncherNotice(state.startMenuError
        ? `刷新开始菜单失败：${state.startMenuError}`
        : `已刷新开始菜单：${state.startMenuItems.length} 个快捷方式`);
      return;
    }
    if (isMappedActive) {
      onClose();
      if (!activeMappedRoot) {
        showLauncherNotice('该映射子目录还没有选择文件夹，请在子目录右键菜单里重新选择');
        return;
      }
      await refreshMappedFolder(activeDirectoryId);
      const state = useAppStore.getState();
      const error = state.mappedError[activeDirectoryId];
      showLauncherNotice(error
        ? `刷新映射文件夹失败：${error}`
        : `已刷新映射文件夹：${state.getMappedItems(activeDirectoryId).length} 个项目`);
      return;
    }
    const items: ShortcutItem[] = activeDirectory?.kind === 'all'
      ? (activeGroup?.directories ?? [])
          .filter((directory) => (directory.kind ?? 'normal') === 'normal')
          .flatMap((directory) => directory.items)
      : (activeDirectory?.items ?? []);
    onClose();
    if (!items.length) {
      showLauncherNotice('当前页面没有项目');
      return;
    }

    // “刷新本页图标”只补齐没有图标的项目，已有图标保持不变。
    const missingItems = getItemsNeedingPageIconRefresh(items);
    if (!missingItems.length) {
      showLauncherNotice('当前页面项目均已有图标，无需补齐');
      return;
    }

    const results = await Promise.all(missingItems.map(async (item) => {
      const icon = await refreshShortcutIcon(item, globalDisplay, { forceRefresh: false });
      if (!icon) return false;
      updateItem(item.id, { icon });
      return true;
    }));
    const refreshed = results.filter(Boolean).length;
    showLauncherNotice(refreshed > 0
      ? `已补齐本页 ${refreshed}/${missingItems.length} 个缺失图标`
      : '本页缺失图标获取失败');
  }

  function applySort(mode: SortMode, scope: 'directory' | 'global') {
    if (scope === 'global') updateDisplay({ sortMode: mode });
    if (scope === 'directory') updateDirectoryDisplay(activeDirectoryId, { sortMode: mode });
    if (activeDirectory && activeDirectory.kind !== 'all' && activeDirectory.kind !== 'notes') sortDirectoryItems(activeDirectoryId, mode);
    onClose();
  }

  function setView(mode: ViewMode, scope: 'directory' | 'global') {
    if (scope === 'global') updateDisplay({ viewMode: mode });
    if (scope === 'directory') updateDirectoryDisplay(activeDirectoryId, { viewMode: mode });
    onClose();
  }

  function setIcon(size: number, scope: 'directory' | 'global') {
    if (scope === 'global') updateDisplay({ iconSize: size });
    if (scope === 'directory') updateDirectoryDisplay(activeDirectoryId, { iconSize: size });
    onClose();
  }

  function setDirectoryColumns(columns?: number) {
    if (!activeGroup) return;
    setGroupSidebarColumns(activeGroup.id, columns);
    onClose();
  }

  function directoryColumnsMenu() {
    const inherited = Math.max(1, Math.min(6, Math.round(globalDisplay.sidebarColumns ?? 1)));
    const current = activeGroup?.sidebarColumns;
    return (
      <div className="menu-surface directory-submenu small-submenu directory-columns-submenu">
        <div className="menu-item" onClick={() => setDirectoryColumns(undefined)}>
          <span>跟随默认（{inherited} 列）</span>{current === undefined ? <span>✓</span> : null}
        </div>
        <div className="menu-separator" />
        {[1, 2, 3, 4, 5, 6].map((columns) => (
          <div className="menu-item" key={columns} onClick={() => setDirectoryColumns(columns)}>
            <span>{columns} 列</span>{current === columns ? <span>✓</span> : null}
          </div>
        ))}
      </div>
    );
  }

  function sizeMenu(scope: 'directory' | 'global') {
    const current = scope === 'global' ? globalDisplay.iconSize : display.iconSize;
    return (
      <div className="menu-surface directory-submenu small-submenu">
        {[
          ['小图标', 40],
          ['中图标', 52],
          ['大图标', 80]
        ].map(([label, size]) => (
          <div className="menu-item" key={String(size)} onClick={() => setIcon(Number(size), scope)}>
            <span>{label}</span>{current === Number(size) ? <span>✓</span> : null}
          </div>
        ))}
      </div>
    );
  }

  function viewMenu(scope: 'directory' | 'global') {
    const { viewMode: current, autoFillGrid } = scope === 'global' ? globalDisplay : display;
    return (
      <div className="menu-surface directory-submenu small-submenu">
        {!isHtmlActive && <>
          <div className="menu-item" onClick={() => setView('grid', scope)}><span>图标网格</span>{current === 'grid' ? <span>✓</span> : <Grid2X2 size={13} />}</div>
          <div className="menu-item" onClick={() => setView('compact', scope)}><span>紧凑网格</span>{current === 'compact' ? <span>✓</span> : null}</div>
          <div className="menu-separator" />
        </>}
        {hasGrid && activeDirectory && <>
          <div className="menu-item" role="menuitemcheckbox" aria-checked={autoFillGrid}
            title="用后面的小卡片填补行尾和矮卡片下方的空位"
            onClick={(event) => {
              event.stopPropagation();
              if (scope === 'global') updateDisplay({ autoFillGrid: !autoFillGrid });
              else updateDirectoryDisplay(activeDirectoryId, { autoFillGrid: !autoFillGrid });
              onClose();
            }}>
            <span>自动填充空位</span>{autoFillGrid && <span>✓</span>}
          </div>
          {scope === 'directory' && activeDirectory.display?.autoFillGrid !== undefined && (
            <div className="menu-item" onClick={(event) => {
              event.stopPropagation();
              updateDirectoryDisplay(activeDirectoryId, { autoFillGrid: undefined });
              onClose();
            }}>
              <span>填充跟随全局（{globalDisplay.autoFillGrid ? '开' : '关'}）</span>
            </div>
          )}
        </>}
      </div>
    );
  }

  function sortMenu(scope: 'directory' | 'global') {
    const current = scope === 'global' ? globalDisplay.sortMode : display.sortMode;
    return (
      <div className="menu-surface directory-submenu small-submenu">
        <div className="menu-item" onClick={() => applySort('custom', scope)}><span>自定义顺序</span>{current === 'custom' ? <span>✓</span> : null}</div>
        <div className="menu-item" onClick={() => applySort('name', scope)}><span>按名称</span>{current === 'name' ? <span>✓</span> : <ArrowDownAZ size={13} />}</div>
        <div className="menu-item" onClick={() => applySort('type', scope)}><span>按类型</span>{current === 'type' ? <span>✓</span> : null}</div>
        <div className="menu-item" onClick={() => applySort('recent', scope)}><span>最近启动</span>{current === 'recent' ? <span>✓</span> : <Clock3 size={13} />}</div>
        <div className="menu-item" onClick={() => applySort('frequent', scope)}><span>最常使用</span>{current === 'frequent' ? <span>✓</span> : <TrendingUp size={13} />}</div>
      </div>
    );
  }

  const showPasteSection = show('paste');
  const canPaste = showPasteSection && itemClipboard.length > 0;
  const showAddSection = show('createDirectory') || show('linkDirectory') || show('addFile') || show('addFolder') || show('addImage') || show('addText') || show('addExe') || show('addUrl') || show('addSystem') || show('linkGroup');
  const showLocalDisplaySection = show('iconSize') || show('viewMode') || show('sortMode') || show('directoryColumns') || show('sidebarFullNames');
  const showGlobalDisplaySection = show('globalIconSize') || show('globalViewMode') || show('globalSortMode');
  const showMaintenanceSection = show('refreshIcons');
  const hasAnyVisibleItem = showPasteSection || showAddSection || showLocalDisplaySection || showGlobalDisplaySection || showMaintenanceSection;
  const activeKindLabel = activeDirectory ? (getDirectoryKindLabel(activeDirectory) ?? '普通子目录') : '未选择子目录';

  return (
    <>
    <div
      ref={ref}
      className={`menu-surface item-context-menu area-context-menu ${submenuClassName}`}
      style={style}
      onMouseDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <MenuScroll fitSubmenus={fitSubmenus} dismiss={() => setOpenSubmenu(null)}>
      {experience.showContextMenuDirectoryHeader && activeDirectory && (
        <div className="context-menu-directory-heading" title={activeDirectory.name}>
          <span>{isSidebarMenu ? '侧栏空白 · 当前子目录' : '当前子目录'}</span>
          <strong>{activeDirectory.name}</strong>
          <small>{activeKindLabel}</small>
        </div>
      )}
      {showPasteSection && <ContextMenuSectionLabel>项目剪贴板</ContextMenuSectionLabel>}
      {show('paste') && <div className={`menu-item ${canPaste ? '' : 'disabled'}`} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => canPaste && pasteItems()}><span>粘贴项目{itemClipboard.length ? `（${itemClipboard.length} 项）` : ''}</span><ClipboardPaste size={15} /></div>}
      {showPasteSection && showAddSection && <div className="menu-separator" />}
      {showAddSection && <ContextMenuSectionLabel>{isSidebarMenu ? '目录结构' : '添加内容'}</ContextMenuSectionLabel>}
      {!isSidebarMenu && activeKind === 'all' && target && (showPasteSection || showAddSection) && (
        <div className="menu-empty-hint">添加到「{target.name}」</div>
      )}
      {show('createDirectory') && <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('directory')} onClick={() => setOpenSubmenu('directory')}>
        <span>新建子目录</span><ChevronRight size={14} />
        {openSubmenu === 'directory' && (
          <div className="menu-surface directory-submenu small-submenu">
            <div className="menu-item" onClick={(event) => { event.stopPropagation(); void addSubdirectory('normal', '新目录'); }}><span>普通子目录</span><FolderPlus size={13} /></div>
            <div className="menu-item" onClick={(event) => { event.stopPropagation(); void addSubdirectory('all', '全部'); }}><span>全部子目录</span><Tags size={13} /></div>
            <div className="menu-item" onClick={(event) => { event.stopPropagation(); void addSubdirectory('notes', '便签'); }}><span>便签子目录</span><StickyNote size={13} /></div>
            <div className="menu-separator" />
            <div
              className="menu-item"
              title="直连当前用户开始菜单文件夹：显示其中的快捷方式，拖入应用会写成快捷方式"
              onClick={(event) => { event.stopPropagation(); void addSubdirectory('startMenu', '开始菜单'); }}
            >
              <span>开始菜单子目录</span><LayoutGrid size={13} />
            </div>
            <div
              className="menu-item"
              title="选择一个文件夹，实时映射它的内容；拖入应用会在那个文件夹里生成快捷方式"
              onClick={(event) => { event.stopPropagation(); void addSubdirectory('mapped', '映射文件夹'); }}
            >
              <span>映射文件夹子目录</span><FolderSymlink size={13} />
            </div>
            <div
              className="menu-item"
              title="选一个文件夹，自动认出里面所有 html/htm 页面，每张卡片带首页实时预览"
              onClick={(event) => { event.stopPropagation(); void addSubdirectory('html', ''); }}
            >
              <span>HTML 目录子目录</span><FileCode2 size={13} />
            </div>
            {show('linkDirectory') && <>
            <div className="menu-separator" />
            <div
              className="menu-item"
              title="链接一个别的子目录（可以来自其他配置），内容实时同步过来"
              onClick={(event) => { event.stopPropagation(); void addLinkedSubdirectory(); }}
            >
              <span>链接子目录…</span><Link2 size={13} />
            </div>
            </>}
          </div>
        )}
      </div>}
      {show('linkDirectory') && !show('createDirectory') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void addLinkedSubdirectory()}><span>链接子目录…</span><Link2 size={15} /></div>}
      {show('linkGroup') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void addLinkedParent()}><span>链接父目录…</span><FolderSymlink size={15} /></div>}
      {show('addFile') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => addPickedPaths(false)}><span>添加文件</span><FilePlus2 size={15} /></div>}
      {show('addFolder') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => addPickedPaths(true)}><span>添加文件夹</span><FolderPlus size={15} /></div>}
      {show('addImage') && <div className="menu-item" title="选几张图片，卡片会直接显示图片本身；拖卡片边框或四角可以改大小" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void addPickedImages()}><span>添加图片</span><ImagePlus size={15} /></div>}
      {show('addText') && <div className="menu-item" title="放一块文本卡片：单击复制正文、双击直接改字，拖边框或四角可以改大小" onMouseEnter={() => setOpenSubmenu(null)} onClick={addTextBox}><span>添加文本框</span><Type size={15} /></div>}
      {show('addExe') && <div className="menu-item" title="不用翻文件夹：点一下就开始拾取，把光标移到目标程序上再点一下即可" onMouseEnter={() => setOpenSubmenu(null)} onClick={openExePick}><span>添加EXE</span><Crosshair size={15} /></div>}
      {show('addUrl') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={addUrl}><span>添加网址</span><Globe size={15} /></div>}
      {show('addSystem') && <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('system')} onClick={() => setOpenSubmenu((value) => value === 'system' ? null : 'system')}>
        <span>添加系统功能</span><ChevronRight size={14} />
        {openSubmenu === 'system' && (
          <div className="menu-surface directory-submenu system-tool-submenu">
            {systemToolsGroup.directories.map((directory) => (
              <div className="system-tool-section" key={directory.id}>
                <div className="system-tool-title">{directory.name}</div>
                {directory.items.map((item) => (
                  <div className="menu-item" key={item.id} onClick={() => addSystemTool(item)}>
                    <span>{item.name}</span><Wrench size={13} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>}
      {(showPasteSection || showAddSection) && showLocalDisplaySection && <div className="menu-separator" />}
      {showLocalDisplaySection && <ContextMenuSectionLabel>{isSidebarMenu ? '侧栏显示' : '当前页面视图'}</ContextMenuSectionLabel>}
      {show('iconSize') && <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('icon')} onClick={() => setOpenSubmenu((value) => value === 'icon' ? null : 'icon')}>
        <span>图标大小</span><ChevronRight size={14} />
        {openSubmenu === 'icon' && sizeMenu('directory')}
      </div>}
      {show('viewMode') && <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('view')} onClick={() => setOpenSubmenu((value) => value === 'view' ? null : 'view')}>
        <span>查看方式</span><ChevronRight size={14} />
        {openSubmenu === 'view' && viewMenu('directory')}
      </div>}
      {show('sortMode') && <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('sort')} onClick={() => setOpenSubmenu((value) => value === 'sort' ? null : 'sort')}>
        <span>排序方式</span><ChevronRight size={14} />
        {openSubmenu === 'sort' && sortMenu('directory')}
      </div>}
      {show('directoryColumns') && <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('columns')} onClick={() => setOpenSubmenu((value) => value === 'columns' ? null : 'columns')}>
        <span>子目录列数</span><ChevronRight size={14} />
        {openSubmenu === 'columns' && directoryColumnsMenu()}
      </div>}
      {show('sidebarFullNames') && <div className="menu-item" title="开启后子目录名称完整换行显示，不再省略；也可在设置-字体中修改" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => updateDisplay({ sidebarShowFullNames: !(globalDisplay.sidebarShowFullNames === true) })}>
        <span>完整子目录名称</span>{globalDisplay.sidebarShowFullNames ? <span>✓</span> : <Type size={13} />}
      </div>}
      {(showPasteSection || showAddSection || showLocalDisplaySection) && showGlobalDisplaySection && <div className="menu-separator" />}
      {showGlobalDisplaySection && <ContextMenuSectionLabel>全局视图</ContextMenuSectionLabel>}
      {show('globalIconSize') && <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('globalIcon')} onClick={() => setOpenSubmenu((value) => value === 'globalIcon' ? null : 'globalIcon')}>
        <span>统一-图标大小</span><ChevronRight size={14} />
        {openSubmenu === 'globalIcon' && sizeMenu('global')}
      </div>}
      {show('globalViewMode') && <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('globalView')} onClick={() => setOpenSubmenu((value) => value === 'globalView' ? null : 'globalView')}>
        <span>统一-查看方式</span><ChevronRight size={14} />
        {openSubmenu === 'globalView' && viewMenu('global')}
      </div>}
      {show('globalSortMode') && <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('globalSort')} onClick={() => setOpenSubmenu((value) => value === 'globalSort' ? null : 'globalSort')}>
        <span>统一-排序方式</span><ChevronRight size={14} />
        {openSubmenu === 'globalSort' && sortMenu('global')}
      </div>}
      {(showPasteSection || showAddSection || showLocalDisplaySection || showGlobalDisplaySection) && showMaintenanceSection && <div className="menu-separator" />}
      {showMaintenanceSection && <ContextMenuSectionLabel>维护</ContextMenuSectionLabel>}
      {show('refreshIcons') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={refreshIcons}><span>{isHtmlActive ? '刷新 HTML 目录' : isStartMenuActive ? '刷新开始菜单' : isMappedActive ? '刷新映射文件夹' : '刷新本页图标'}</span><RefreshCw size={15} /></div>}
      {!hasAnyVisibleItem && <div className="menu-empty-hint">此菜单项目已全部隐藏，可在设置中恢复</div>}
      </MenuScroll>
    </div>
    {urlDialogOpen && (
      <div className="url-shortcut-dialog-backdrop" data-no-drag onMouseDown={(event) => { event.stopPropagation(); }} onContextMenu={(event) => event.preventDefault()}>
        <form className="url-shortcut-dialog" onSubmit={submitUrl} onMouseDown={(event) => event.stopPropagation()}>
          <div className="url-shortcut-title">
            <Globe size={18} />
            <span>添加网站</span>
          </div>
          <div className="url-shortcut-combo">
            <label>
              名称 <span>可留空</span>
              <input
                value={urlNameDraft}
                onChange={(event) => setUrlNameDraft(event.target.value)}
                placeholder="例如：我的网站"
              />
            </label>
            <label>
              网址
              <input
                autoFocus
                value={urlDraft}
                onChange={(event) => { setUrlDraft(event.target.value); setUrlError(''); }}
                placeholder="https://example.com"
              />
            </label>
          </div>
          <div className="url-shortcut-options-card">
            <div className="url-shortcut-option-heading">浏览器打开方式</div>
            <BrowserRoutePicker
              value={urlBrowserRoute}
              onChange={setUrlBrowserRoute}
              catalog={browserCatalog}
              router={browserRouter}
              compact
            />
            <p className="url-shortcut-hint">可选择继承父目录/全局、系统默认浏览器、当前前台浏览器，或指定浏览器与 Profile。</p>
          </div>
          <div className="url-shortcut-options-card">
            <div className="url-shortcut-option-heading">项目点击动作</div>
            <div className="url-shortcut-click-grid">
              <label>
                左键单击
                <ItemClickActionPicker
                  value={urlSingleClickAction}
                  interaction="single"
                  itemType="url"
                  globalLaunchMode={globalLaunchMode}
                  onChange={setUrlSingleClickAction}
                />
              </label>
              <label>
                左键双击
                <ItemClickActionPicker
                  value={urlDoubleClickAction}
                  interaction="double"
                  itemType="url"
                  globalLaunchMode={globalLaunchMode}
                  onChange={setUrlDoubleClickAction}
                />
              </label>
            </div>
            <p className="url-shortcut-hint">可分别设置为打开、复制名称、复制网址、复制“名称 + 网址”或无动作；之后也能在项目右键 → 编辑中修改。</p>
          </div>
          <label className="url-shortcut-check">
            <input
              type="checkbox"
              checked={urlAutoFetchIcon}
              onChange={(event) => setUrlAutoFetchIcon(event.target.checked)}
            />
            这次添加时自动获取网站图标
          </label>
          <p className="url-shortcut-hint">名称和网址在同一个添加窗口里填写；不写 https:// 时会自动补上。图标是否保存到本地按“设置 - 图标”里的开关决定。</p>
          {urlError && <div className="url-shortcut-error">{urlError}</div>}
          <div className="url-shortcut-actions">
            <button type="button" className="ghost" onClick={closeUrlDialog}>取消</button>
            <button type="submit">添加</button>
          </div>
        </form>
      </div>
    )}
    {exePickOpen && (
      <div className="url-shortcut-dialog-backdrop" data-no-drag onMouseDown={(event) => { event.stopPropagation(); }} onContextMenu={(event) => event.preventDefault()}>
        <div className="url-shortcut-dialog exe-pick-dialog" onMouseDown={(event) => event.stopPropagation()}>
          <div className="url-shortcut-title">
            <Crosshair size={18} />
            <span>添加 EXE（光标拾取）</span>
          </div>

          {exePickPhase === 'idle' && (
            <>
              <p className="url-shortcut-hint">
                不用翻文件夹：点「开始拾取」后本窗口会收起，把光标移到目标程序窗口上
                <strong>点一下左键</strong>（或者按住拖过去再松开）就能把那个 exe 抓进来。
              </p>
              <p className="url-shortcut-hint">拾取过程中按 Esc 取消；120 秒没有任何动作会自动结束。捕获的是光标下窗口所属的进程，不拦截、不注入。</p>
              <div className="url-shortcut-actions">
                <button type="button" className="ghost" onClick={closeExePickDialog}>取消</button>
                <button type="button" onClick={() => void beginExePick()}>开始拾取</button>
              </div>
            </>
          )}

          {exePickPhase === 'counting' && (
            <>
              <p className="url-shortcut-hint">把手移开、光标对准备要添加的那个程序窗口……</p>
              <div className="exe-pick-countdown">{exePickCountdown}</div>
              <div className="url-shortcut-actions">
                <button type="button" className="ghost" onClick={closeExePickDialog}>取消</button>
              </div>
            </>
          )}

          {exePickPhase === 'picking' && (
            <>
              <p className="url-shortcut-hint">本窗口已收起，正在等你点选目标程序……</p>
              <div className="exe-pick-countdown">⌖</div>
              <div className="url-shortcut-actions">
                <button type="button" className="ghost" onClick={closeExePickDialog}>取消</button>
              </div>
            </>
          )}

          {exePickPhase === 'done' && (
            <>
              {exePickResult?.status === 'picked' && exePickResult.target ? (
                <>
                  <p className="url-shortcut-hint">拾取到下面这个程序，确认一下再添加：</p>
                  <div className="exe-pick-result">
                    <div className="exe-pick-name">{exePickResult.target.name}</div>
                    <div className="exe-pick-path" title={exePickResult.target.path}>{exePickResult.target.path}</div>
                    {exePickResult.target.title && <div className="exe-pick-window">窗口：{exePickResult.target.title}</div>}
                  </div>
                  <div className="url-shortcut-actions">
                    <button type="button" className="ghost" onClick={() => void beginExePick()}>重新拾取</button>
                    <button type="button" className="ghost" onClick={closeExePickDialog}>取消</button>
                    <button type="button" onClick={() => void confirmExePick()}>添加</button>
                  </div>
                </>
              ) : (
                <>
                  <div className="url-shortcut-error">{exePickResult?.message ?? '没有拾取到程序'}</div>
                  <p className="url-shortcut-hint">可以再试一次：开始拾取后把光标停在目标程序窗口上，点一下左键即可。本启动器自己的窗口和没有窗口的地方不算目标。</p>
                  <div className="url-shortcut-actions">
                    <button type="button" className="ghost" onClick={closeExePickDialog}>取消</button>
                    <button type="button" onClick={() => void beginExePick()}>重新拾取</button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    )}
    </>
  );
}
