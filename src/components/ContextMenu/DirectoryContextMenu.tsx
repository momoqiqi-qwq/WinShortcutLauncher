import { COLOR_PRESETS } from '../../lib/colorPresets';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { ChevronRight, ClipboardPaste, Copy, Eraser, FolderInput, FolderOpen, FolderSymlink, Link2, Merge, Palette, Pencil, RefreshCw, Repeat2, RotateCcw, MonitorOff, Scissors, StickyNote, Trash2, Type, Unlink } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import type { ContextMenuState, DirectoryKind } from '../../types';
import { useAppStore } from '../../stores/appStore';
import { MenuScroll } from './MenuScroll';
import { useSmartMenuPosition } from './useSmartMenuPosition';
import { byOrder } from '../../lib/sort';
import { uiAlert, uiConfirm, uiPrompt } from '../../lib/uiDialog';
import { showLauncherNotice } from '../../lib/notify';
import { canPasteDirectoryIntoGroup } from '../../lib/navigationClipboard';
import { getStartMenuFolder } from '../../lib/startMenu';
import { getMappedPath, isMappedDirectory, mappedFolderLabel, validateMappedFolder } from '../../lib/mappedFolder';
import { getHtmlPath, htmlFolderLabel, isHtmlDirectory, validateHtmlFolder } from '../../lib/htmlFolder';
import { uiPickLinkSource } from '../../lib/linkSourcePicker';
import { describeLinkSource, getDirectoryContentKind, isMirroredDirectoryId, parseMirroredDirectoryId } from '../../lib/directoryLinks';
import { getActiveConfigProfileId } from '../../lib/configProfiles';
import { locateLinkSource } from '../../lib/linkLocate';
import { getDirectoryKindLabel } from '../../lib/directoryExperience';
import { ContextMenuSectionLabel } from './ContextMenuSectionLabel';


interface DirectoryContextMenuProps {
  menu: Extract<ContextMenuState, { kind: 'directory' }>;
  onClose: () => void;
}

export function DirectoryContextMenu({ menu, onClose }: DirectoryContextMenuProps) {
  const groups = useAppStore((state) => state.groups);
  const renameDirectory = useAppStore((state) => state.renameDirectory);
  const setDirectoryColor = useAppStore((state) => state.setDirectoryColor);
  const deleteDirectory = useAppStore((state) => state.deleteDirectory);
  const clearDirectoryItems = useAppStore((state) => state.clearDirectoryItems);
  const mergeDirectory = useAppStore((state) => state.mergeDirectory);
  const setDirectoryKind = useAppStore((state) => state.setDirectoryKind);
  const itemClipboard = useAppStore((state) => state.itemClipboard);
  const pasteItemsToDirectory = useAppStore((state) => state.pasteItemsToDirectory);
  const navigationClipboard = useAppStore((state) => state.navigationClipboard);
  const copyDirectoryToClipboard = useAppStore((state) => state.copyDirectoryToClipboard);
  const cutDirectoryToClipboard = useAppStore((state) => state.cutDirectoryToClipboard);
  const pasteDirectoryToGroup = useAppStore((state) => state.pasteDirectoryToGroup);
  const moveDirectoryToGroup = useAppStore((state) => state.moveDirectoryToGroup);
  const experience = useAppStore((state) => state.experience);
  // v153: 子目录右键也能直接切换“显示完整名称”，与空白处菜单 / 设置-字体共用同一份 display 开关。
  const display = useAppStore((state) => state.display);
  const updateDisplay = useAppStore((state) => state.updateDisplay);
  const refreshStartMenu = useAppStore((state) => state.refreshStartMenu);
  const startMenuFolder = useAppStore((state) => state.startMenuFolder);
  const refreshMappedFolder = useAppStore((state) => state.refreshMappedFolder);
  const setDirectoryMappedPath = useAppStore((state) => state.setDirectoryMappedPath);
  const mappedError = useAppStore((state) => state.mappedError);
  // v173: HTML 子目录的刷新 / 换文件夹 / 预览开关。
  const refreshHtmlFolder = useAppStore((state) => state.refreshHtmlFolder);
  const setDirectoryHtmlPath = useAppStore((state) => state.setDirectoryHtmlPath);
  const updateHtmlView = useAppStore((state) => state.updateHtmlView);
  const resetHtmlCardSizes = useAppStore((state) => state.resetHtmlCardSizes);
  const htmlError = useAppStore((state) => state.htmlError);
  const syncLinks = useAppStore((state) => state.syncLinks);
  const clearDirectoryLinkName = useAppStore((state) => state.clearDirectoryLinkName);
  const setLinkedSource = useAppStore((state) => state.setLinkedSource);
  const detachLink = useAppStore((state) => state.detachLink);
  const hiddenItems = new Set(experience.directoryContextMenuHiddenItems ?? []);
  const { ref, style, submenuClassName, fitSubmenus } = useSmartMenuPosition(menu.x, menu.y, 8, 260);
  const [openSubmenu, setOpenSubmenu] = useState<'merge' | 'move' | 'color' | null>(null);
  const group = groups.find((entry) => entry.directories.some((dir) => dir.id === menu.directoryId));
  const directory = group?.directories.find((dir) => dir.id === menu.directoryId);

  if (!group || !directory) return null;
  const currentGroup = group;
  const currentDirectory = directory;
  const currentKind = currentDirectory.kind ?? 'normal';
  const isStartMenu = getDirectoryContentKind(currentDirectory) === 'startMenu';
  const isMapped = isMappedDirectory(currentDirectory);
  const mappedRoot = isMapped ? getMappedPath(currentDirectory) : '';
  const isHtml = isHtmlDirectory(currentDirectory);
  const htmlRoot = isHtml ? getHtmlPath(currentDirectory) : '';
  // v169: 链接子目录 —— 内容由 src/lib/directoryLinks.ts 物化，这里只提供同步 / 换源 / 解除。
  const isLinked = currentKind === 'link';
  const linkRef = currentDirectory.link;
  const mergeTargets = currentGroup.directories
    .slice()
    .sort(byOrder)
    .filter(dir => dir.id !== currentDirectory.id && !isMirroredDirectoryId(dir.id)
      && (dir.kind ?? 'normal') === currentKind && (currentKind === 'normal' || currentKind === 'notes'));
  const moveTargets = groups.slice().sort(byOrder).filter((entry) => entry.id !== currentGroup.id);
  const canSwitchToNotes = currentKind === 'normal' && currentDirectory.items.length === 0;
  const canSwitchToNormal = currentKind === 'notes';
  const copiedDirectory = navigationClipboard?.kind === 'directory' ? navigationClipboard.directory : null;
  const canPasteDirectory = Boolean(copiedDirectory && canPasteDirectoryIntoGroup(copiedDirectory, currentGroup));
  // v182: 链接子目录 / 链接父目录里镜像出来的子目录，名字是「可以自己起」的显示名。
  const mirroredParts = parseMirroredDirectoryId(currentDirectory.id);
  const isLinkedNameEditable = isLinked || Boolean(mirroredParts);
  const hasLinkNameOverride = isLinked
    ? Boolean(currentDirectory.linkNameOverride)
    : Boolean(mirroredParts && currentGroup.linkDirectoryNames?.[mirroredParts.sourceDirectoryId]);
  function show(id: import('../../types').DirectoryContextMenuItemId) {
    if (hiddenItems.has(id)) return false;
    switch (id) {
      case 'paste': return !mirroredParts && currentKind === 'normal';
      case 'clear': return !mirroredParts && currentKind === 'normal' && currentDirectory.items.length > 0;
      case 'switchToNotes': return !mirroredParts && canSwitchToNotes;
      case 'switchToNormal': return !mirroredParts && canSwitchToNormal;
      case 'merge': return !mirroredParts && mergeTargets.length > 0;
      case 'moveToGroup': return !mirroredParts && moveTargets.length > 0;
      case 'delete': return !mirroredParts;
      case 'changeHtmlFolder': return isHtml && !isLinked;
      case 'changeMappedFolder': return isMapped && !isLinked;
      case 'linkResetName': return hasLinkNameOverride;
      default: return true;
    }
  }
  const renameTitle = isLinkedNameEditable
    ? '只改启动器里的显示名称，源子目录仍是原来的名字'
    : isStartMenu
      ? '只改启动器里的显示名称，不会重命名系统快捷方式'
      : undefined;

  async function refreshLink() {
    await syncLinks();
    showLauncherNotice(`已同步链接子目录「${currentDirectory.name}」`);
    onClose();
  }

  async function retargetLink() {
    const ref = await uiPickLinkSource('directory', '更换链接源', linkRef);
    if (!ref) { onClose(); return; }
    if (setLinkedSource({ kind: 'directory', id: currentDirectory.id }, ref)) {
      showLauncherNotice(`链接源已改为：${describeLinkSource(ref, { groups, activeProfileId: getActiveConfigProfileId() ?? '' })}`);
      void syncLinks();
    }
    onClose();
  }

  // v184: 同配置直接就位；跨配置先确认，再切到源配置并跳到源子目录。
  async function locateLink() {
    if (!linkRef) { onClose(); return; }
    const ref = linkRef;
    onClose();
    const activeId = getActiveConfigProfileId() ?? '';
    if (ref.profileId && ref.profileId !== activeId) {
      const confirmed = await uiConfirm(`源子目录在配置「${ref.profileName || '其他配置'}」里，切换到该配置并直接定位过去吗？`);
      if (!confirmed) return;
    }
    const result = await locateLinkSource(ref);
    if (result.ok) {
      if (result.directoryMissing) {
        showLauncherNotice('链接的源子目录已被删除，已定位到它原来所在的父目录');
        return;
      }
      if (result.switchedProfile) {
        showLauncherNotice(`已切换到配置「${result.profileName || '其他配置'}」，并定位到源子目录`);
      }
      return;
    }
    if (result.reason === 'source-profile-missing') {
      showLauncherNotice('源配置已不存在，可更换链接源或解除链接');
      return;
    }
    if (result.reason === 'switch-failed') {
      showLauncherNotice(`切换到源配置失败：${result.message || '未知原因'}`);
      return;
    }
    showLauncherNotice('链接源已被删除，可更换链接源或解除链接');
  }

  async function removeLink() {
    const ok = await uiConfirm(`解除「${currentDirectory.name}」的链接吗？已经同步过来的项目会保留成普通项目。`);
    if (!ok) { onClose(); return; }
    if (detachLink({ kind: 'directory', id: currentDirectory.id })) {
      showLauncherNotice(`已解除链接子目录「${currentDirectory.name}」`);
    }
    onClose();
  }

  async function rename() {
    const next = await uiPrompt('子目录名称', currentDirectory.name);
    if (next?.trim()) renameDirectory(currentDirectory.id, next.trim());
    onClose();
  }

  /** v182: 丢掉显示名覆盖，名字重新跟着源目录走（源目录那边从来没被改过）。 */
  async function resetLinkName() {
    clearDirectoryLinkName(currentDirectory.id);
    await syncLinks();
    showLauncherNotice('已恢复跟随源名称');
    onClose();
  }

  /** v147: 给子目录标签上色；传空表示回到跟随主题。 */
  function applyColor(color?: string) {
    setDirectoryColor(currentDirectory.id, color || undefined);
    onClose();
  }

  async function applyCustomColor() {
    const raw = await uiPrompt('请输入子目录颜色（支持 #RGB / #RRGGBB / #RRGGBBAA）', currentDirectory.color ?? '#8b5cf6');
    if (raw == null) return;
    const next = raw.trim();
    if (!next) {
      applyColor(undefined);
      return;
    }
    if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(next)) {
      await uiAlert('颜色格式不正确，请输入类似 #8b5cf6 的十六进制颜色。');
      return;
    }
    applyColor(next);
  }

  async function clear() {
    if (currentDirectory.kind === 'all' || currentDirectory.kind === 'notes' || isMapped || isHtml) return;
    const ok = !experience.confirmClearDirectory || await uiConfirm(`确定清空「${currentDirectory.name}」中的全部快捷项目吗？`);
    if (ok) clearDirectoryItems(currentDirectory.id);
    onClose();
  }

  async function remove() {
    if (currentGroup.directories.length <= 1) return;
    const ok = !experience.confirmDeleteNavigation || await uiConfirm(`确定删除子目录「${currentDirectory.name}」吗？`);
    if (ok) deleteDirectory(currentDirectory.id);
    onClose();
  }

  async function mergeTo(targetDirectoryId: string) {
    const target = currentGroup.directories.find((dir) => dir.id === targetDirectoryId);
    const ok = await uiConfirm(`确定把子目录「${currentDirectory.name}」合并到「${target?.name ?? '目标子目录'}」吗？合并后当前子目录会被删除。`);
    if (ok) mergeDirectory(currentDirectory.id, targetDirectoryId);
    onClose();
  }

  function switchKind(kind: DirectoryKind) {
    setDirectoryKind(currentDirectory.id, kind);
    onClose();
  }

  function pasteItems() {
    const count = pasteItemsToDirectory(currentDirectory.id);
    if (count > 0) showLauncherNotice(`已粘贴 ${count} 个项目到「${currentDirectory.name}」`);
    onClose();
  }

  async function refreshStartMenuItems() {
    onClose();
    await refreshStartMenu();
    const state = useAppStore.getState();
    if (state.startMenuError) {
      showLauncherNotice(`刷新开始菜单失败：${state.startMenuError}`);
      return;
    }
    showLauncherNotice(`已刷新开始菜单：${state.startMenuItems.length} 个快捷方式`);
  }

  async function openStartMenuFolder() {
    onClose();
    try {
      const folder = startMenuFolder || await getStartMenuFolder();
      await invoke('open_file_location', { path: folder });
    } catch (error) {
      void uiAlert(`打开开始菜单文件夹失败：${String(error)}`);
    }
  }

  async function refreshMappedFolderItems() {
    onClose();
    if (!mappedRoot) {
      showLauncherNotice('该映射子目录还没有选择文件夹，请用「重新选择文件夹」指定');
      return;
    }
    await refreshMappedFolder(currentDirectory.id);
    const error = useAppStore.getState().mappedError[currentDirectory.id];
    if (error) {
      showLauncherNotice(`刷新映射文件夹失败：${error}`);
      return;
    }
    showLauncherNotice(`已刷新映射文件夹：${useAppStore.getState().getMappedItems(currentDirectory.id).length} 个项目`);
  }

  async function openMappedFolder() {
    onClose();
    if (!mappedRoot) {
      showLauncherNotice('该映射子目录还没有选择文件夹，请用「重新选择文件夹」指定');
      return;
    }
    try {
      await invoke('open_file_location', { path: mappedRoot });
    } catch (error) {
      void uiAlert(`打开映射文件夹失败：${String(error)}`);
    }
  }

  /** 重新指定被镜像的文件夹；只改配置里的路径，不动原文件夹里的任何内容。 */
  async function changeMappedFolder() {
    const picked = await open({ directory: true, multiple: false, title: '选择要映射的文件夹' });
    if (typeof picked !== 'string' || !picked.trim()) {
      onClose();
      return;
    }
    try {
      const resolved = await validateMappedFolder(picked);
      setDirectoryMappedPath(currentDirectory.id, resolved);
      await refreshMappedFolder(currentDirectory.id);
      const error = useAppStore.getState().mappedError[currentDirectory.id];
      showLauncherNotice(error
        ? `已切换映射文件夹，但读取失败：${error}`
        : `已切换映射到「${mappedFolderLabel(resolved)}」`);
    } catch (error) {
      void uiAlert(`无法使用该文件夹：${String(error)}`);
    }
    onClose();
  }

  // ---------- v173: HTML 子目录 ----------

  async function refreshHtmlFolderItems() {
    onClose();
    if (!htmlRoot) {
      showLauncherNotice('该 HTML 子目录还没有选择文件夹，请用「重新选择文件夹」指定');
      return;
    }
    await refreshHtmlFolder(currentDirectory.id);
    const error = useAppStore.getState().htmlError[currentDirectory.id];
    if (error) {
      showLauncherNotice(`刷新 HTML 目录失败：${error}`);
      return;
    }
    showLauncherNotice(`已刷新 HTML 目录：${useAppStore.getState().getHtmlPages(currentDirectory.id).length} 个页面`);
  }

  async function openHtmlFolder() {
    onClose();
    if (!htmlRoot) {
      showLauncherNotice('该 HTML 子目录还没有选择文件夹，请用「重新选择文件夹」指定');
      return;
    }
    try {
      await invoke('open_file_location', { path: htmlRoot });
    } catch (error) {
      void uiAlert(`打开 HTML 文件夹失败：${String(error)}`);
    }
  }

  /** 重新指定被扫描的文件夹；卡片尺寸按路径记着，换目录后旧 key 自然不再命中。 */
  async function changeHtmlFolder() {
    const picked = await open({ directory: true, multiple: false, title: '选择 HTML 所在文件夹' });
    if (typeof picked !== 'string' || !picked.trim()) {
      onClose();
      return;
    }
    try {
      const resolved = await validateHtmlFolder(picked);
      setDirectoryHtmlPath(currentDirectory.id, resolved);
      await refreshHtmlFolder(currentDirectory.id);
      const error = useAppStore.getState().htmlError[currentDirectory.id];
      showLauncherNotice(error
        ? `已切换文件夹，但读取失败：${error}`
        : `已切换到「${htmlFolderLabel(resolved)}」`);
    } catch (error) {
      void uiAlert(`无法使用该文件夹：${String(error)}`);
    }
    onClose();
  }

  function toggleHtmlPreview() {
    const current = currentDirectory.htmlView?.preview ?? true;
    updateHtmlView(currentDirectory.id, { preview: !current });
    showLauncherNotice(current ? '已关闭首页预览' : '已打开首页预览');
    onClose();
  }

  function resetHtmlCardSize() {
    resetHtmlCardSizes(currentDirectory.id);
    showLauncherNotice('已把所有卡片恢复成默认大小');
    onClose();
  }

  function copyDirectory() {
    if (copyDirectoryToClipboard(currentDirectory.id)) {
      showLauncherNotice(`已复制子目录「${currentDirectory.name}」；可粘贴到其他父目录`);
    }
    onClose();
  }

  function cutDirectory() {
    if (cutDirectoryToClipboard(currentDirectory.id)) {
      showLauncherNotice(`已剪切子目录「${currentDirectory.name}」；切到目标父目录后按 Ctrl+V 即可移动过去`);
    }
    onClose();
  }

  function pasteDirectory() {
    if (!copiedDirectory) return;
    const isCut = navigationClipboard?.kind === 'directory' && navigationClipboard.mode === 'cut';
    const pastedId = pasteDirectoryToGroup(currentGroup.id);
    if (pastedId) {
      const pasted = useAppStore.getState().groups
        .find((entry) => entry.id === currentGroup.id)
        ?.directories.find((entry) => entry.id === pastedId);
      showLauncherNotice(isCut
        ? `已把子目录移动到「${currentGroup.name}」${pasted ? `：${pasted.name}` : ''}`
        : `已粘贴子目录到「${currentGroup.name}」${pasted ? `：${pasted.name}` : ''}`);
    } else if (isCut) {
      showLauncherNotice(`无法移动到「${currentGroup.name}」（已经在这里，或该父目录已有同类型子目录）`);
    } else if ((copiedDirectory.kind ?? 'normal') === 'all') {
      showLauncherNotice(`「${currentGroup.name}」已经有“全部”子目录，不能重复粘贴`);
    }
    onClose();
  }

  function moveTo(targetGroupId: string) {
    const target = groups.find((entry) => entry.id === targetGroupId);
    if (!target) return;
    if (moveDirectoryToGroup(currentDirectory.id, targetGroupId)) {
      showLauncherNotice(`已将「${currentDirectory.name}」移动到「${target.name}」`);
    } else if (currentKind === 'all' || currentKind === 'startMenu') {
      const label = currentKind === 'startMenu' ? '开始菜单' : '全部';
      showLauncherNotice(`「${target.name}」已经有“${label}”子目录，无法移动`);
    }
    onClose();
  }

  // v153: 子目录右键直接切换“显示完整名称”，与空白处右键菜单、设置-字体共用同一份 display 开关。
  function toggleFullNames() {
    const next = !(display.sidebarShowFullNames === true);
    updateDisplay({ sidebarShowFullNames: next });
    showLauncherNotice(next ? '子目录名称将完整换行显示' : '子目录名称恢复按行数省略');
    onClose();
  }

  const canPaste = currentKind === 'normal' && itemClipboard.length > 0;
  const showClipboardSection = show('copyDirectory') || show('pasteDirectory') || show('moveToGroup') || show('paste');
  const showStartMenuSection = isStartMenu && (show('refreshStartMenu') || show('openStartMenuFolder'));
  const showHtmlSection = isHtml
    && (show('refreshHtmlFolder') || show('openHtmlFolder') || show('changeHtmlFolder') || show('toggleHtmlPreview') || show('resetHtmlCardSizes'));
  const showMappedSection = isMapped
    && (show('refreshMappedFolder') || show('openMappedFolder') || show('changeMappedFolder'));
  const showManageSection = show('rename') || show('color') || show('fullNames') || show('linkResetName');
  const showOrganizeSection = show('merge') || show('switchToNotes') || show('switchToNormal');
  const showLinkSection = isLinked
    && (show('linkRefresh') || show('linkRetarget') || show('linkLocate') || show('linkDetach'));
  const showDangerSection = show('clear') || show('delete');
  const hasVisibleSection = showClipboardSection || showStartMenuSection || showMappedSection || showHtmlSection || showLinkSection || showManageSection || showOrganizeSection || showDangerSection;
  const directoryKindLabel = getDirectoryKindLabel(currentDirectory) ?? '普通子目录';

  return (
    <div
      ref={ref}
      className={`menu-surface item-context-menu directory-context-menu ${submenuClassName}`}
      style={style}
      onMouseDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <MenuScroll fitSubmenus={fitSubmenus} dismiss={() => setOpenSubmenu(null)}>
      <div className="context-menu-object-heading" title={currentDirectory.name}>
        <span>子目录</span>
        <strong>{currentDirectory.name}</strong>
        <small>{directoryKindLabel}</small>
      </div>
      {showClipboardSection && <ContextMenuSectionLabel>剪贴板与移动</ContextMenuSectionLabel>}
      {show('copyDirectory') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={copyDirectory}><span>复制子目录</span><Copy size={15} /></div>}
      {show('copyDirectory') && <div className="menu-item" title="剪切后切到目标父目录按 Ctrl+V，子目录会直接移过去（不是副本）" onMouseEnter={() => setOpenSubmenu(null)} onClick={cutDirectory}><span>剪切子目录</span><Scissors size={15} /></div>}
      {show('pasteDirectory') && <div className={`menu-item ${canPasteDirectory ? '' : 'disabled'}`} title={copiedDirectory && !canPasteDirectory ? '目标父目录已经存在同类型的“全部/开始菜单”子目录' : undefined} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => canPasteDirectory && pasteDirectory()}><span>粘贴子目录{copiedDirectory ? `「${copiedDirectory.name}」` : ''}</span><ClipboardPaste size={15} /></div>}
      {show('moveToGroup') && <div className={`menu-item with-submenu ${moveTargets.length === 0 ? 'disabled' : ''}`} onMouseEnter={() => setOpenSubmenu('move')} onClick={() => moveTargets.length > 0 && setOpenSubmenu((value) => value === 'move' ? null : 'move')}>
        <span>移动到父目录</span><ChevronRight size={14} />
        {openSubmenu === 'move' && moveTargets.length > 0 && (
          <div className="menu-surface directory-submenu small-submenu">
            {moveTargets.map((target) => {
              const blocked = (currentKind === 'all' || currentKind === 'startMenu')
                && target.directories.some((dir) => (dir.kind ?? 'normal') === currentKind);
              return (
                <div
                  className={`menu-item ${blocked ? 'disabled' : ''}`}
                  key={target.id}
                  title={blocked ? `该父目录已经存在“${currentKind === 'startMenu' ? '开始菜单' : '全部'}”子目录` : undefined}
                  onClick={(event: MouseEvent<HTMLDivElement>) => {
                    event.stopPropagation();
                    if (!blocked) moveTo(target.id);
                  }}
                >
                  <span>{target.name}</span><FolderInput size={13} />
                </div>
              );
            })}
          </div>
        )}
      </div>}
      {show('paste') && <div className={`menu-item ${canPaste ? '' : 'disabled'}`} title={isStartMenu || isMapped ? '镜像子目录的内容来自真实文件夹，不能粘贴普通项目' : undefined} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => canPaste && pasteItems()}><span>粘贴项目{itemClipboard.length ? `（${itemClipboard.length} 项）` : ''}</span><ClipboardPaste size={15} /></div>}
      {showClipboardSection && (showStartMenuSection || showMappedSection || showHtmlSection || showManageSection || showDangerSection) && <div className="menu-separator" />}
      {(showStartMenuSection || showMappedSection || showHtmlSection) && <ContextMenuSectionLabel>当前子目录专用操作</ContextMenuSectionLabel>}
      {show('refreshStartMenu') && isStartMenu && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void refreshStartMenuItems()}><span>刷新开始菜单</span><RefreshCw size={15} /></div>}
      {show('openStartMenuFolder') && isStartMenu && <div className="menu-item" title={startMenuFolder || undefined} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void openStartMenuFolder()}><span>打开开始菜单文件夹</span><FolderOpen size={15} /></div>}
      {showStartMenuSection && (showMappedSection || showHtmlSection || showManageSection || showDangerSection) && <div className="menu-separator" />}
      {show('refreshMappedFolder') && isMapped && <div className="menu-item" title={mappedError[currentDirectory.id] || mappedRoot || undefined} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void refreshMappedFolderItems()}><span>刷新映射文件夹</span><RefreshCw size={15} /></div>}
      {show('openMappedFolder') && isMapped && <div className="menu-item" title={mappedRoot || undefined} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void openMappedFolder()}><span>打开映射文件夹</span><FolderOpen size={15} /></div>}
      {show('changeMappedFolder') && isMapped && !isLinked && <div className="menu-item" title={mappedRoot || '还没有选择文件夹'} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void changeMappedFolder()}><span>重新选择文件夹</span><FolderSymlink size={15} /></div>}
      {show('refreshHtmlFolder') && isHtml && <div className="menu-item" title={htmlError[currentDirectory.id] || htmlRoot || undefined} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void refreshHtmlFolderItems()}><span>刷新 HTML 页面</span><RefreshCw size={15} /></div>}
      {show('openHtmlFolder') && isHtml && <div className="menu-item" title={htmlRoot || undefined} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void openHtmlFolder()}><span>打开 HTML 文件夹</span><FolderOpen size={15} /></div>}
      {show('changeHtmlFolder') && isHtml && !isLinked && <div className="menu-item" title={htmlRoot || '还没有选择文件夹'} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void changeHtmlFolder()}><span>重新选择文件夹</span><FolderSymlink size={15} /></div>}
      {show('toggleHtmlPreview') && isHtml && <div className="menu-item" title="关掉预览可以省下每个卡片一个 WebView 的开销" onMouseEnter={() => setOpenSubmenu(null)} onClick={toggleHtmlPreview}><span>{(currentDirectory.htmlView?.preview ?? true) ? '关闭首页预览' : '打开首页预览'}</span><MonitorOff size={15} /></div>}
      {show('resetHtmlCardSizes') && isHtml && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={resetHtmlCardSize}><span>卡片恢复默认大小</span><RotateCcw size={15} /></div>}
      {(showStartMenuSection || showMappedSection || showHtmlSection) && (showLinkSection || showManageSection || showOrganizeSection || showDangerSection) && <div className="menu-separator" />}
      {showLinkSection && <ContextMenuSectionLabel>链接状态</ContextMenuSectionLabel>}
      {isLinked && show('linkRefresh') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void refreshLink()}><span>立即同步链接</span><RefreshCw size={15} /></div>}
      {isLinked && show('linkRetarget') && <div className="menu-item" title={linkRef ? describeLinkSource(linkRef, { groups, activeProfileId: getActiveConfigProfileId() ?? '' }) : undefined} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void retargetLink()}><span>更换链接源…</span><Link2 size={15} /></div>}
      {isLinked && show('linkLocate') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void locateLink()}><span>定位到源子目录</span><FolderInput size={15} /></div>}
      {isLinked && show('linkDetach') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void removeLink()}><span>解除链接</span><Unlink size={15} /></div>}
      {isLinked && linkRef && <div className="menu-empty-hint">链接自：{describeLinkSource(linkRef, { groups, activeProfileId: getActiveConfigProfileId() ?? '' })}（内容自动同步）</div>}
      {showManageSection && <ContextMenuSectionLabel>名称与外观</ContextMenuSectionLabel>}
      {show('rename') && <div className="menu-item" title={renameTitle} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void rename()}><span>重命名子目录</span><Pencil size={15} /></div>}
      {show('linkResetName') && <div className="menu-item" title="名字重新跟着源子目录走（源那边一直没被改过）" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void resetLinkName()}><span>跟随源名称</span><RotateCcw size={15} /></div>}
      {show('color') && <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('color')} onClick={() => setOpenSubmenu((value) => value === 'color' ? null : 'color')}>
        <span>子目录背景色</span><ChevronRight size={14} />
        {openSubmenu === 'color' && (
          <div className="menu-surface directory-submenu small-submenu color-preset-submenu">
            {COLOR_PRESETS.map((preset) => (
              <div
                className="menu-item"
                key={preset.label}
                onClick={(event: MouseEvent<HTMLDivElement>) => {
                  event.stopPropagation();
                  applyColor(preset.value || undefined);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: 999,
                      border: '1px solid color-mix(in srgb, var(--border), transparent 18%)',
                      background: preset.value || 'linear-gradient(135deg, transparent 0 46%, var(--danger) 46% 54%, transparent 54% 100%)',
                    }}
                  />
                  {preset.label}
                </span>
                <Palette size={13} />
              </div>
            ))}
            <div className="menu-item" onClick={(event: MouseEvent<HTMLDivElement>) => { event.stopPropagation(); void applyCustomColor(); }}>
              <span>自定义颜色…</span><Palette size={13} />
            </div>
          </div>
        )}
      </div>}
      {show('fullNames') && <div className="menu-item" title="开启后左侧子目录名称完整换行显示，不再按行数省略；等同 设置-字体 里的“完整显示子目录名称”" onMouseEnter={() => setOpenSubmenu(null)} onClick={toggleFullNames}><span>显示完整名称</span>{display.sidebarShowFullNames ? <span>✓</span> : <Type size={15} />}</div>}
      {showOrganizeSection && <ContextMenuSectionLabel>整理</ContextMenuSectionLabel>}
      {show('merge') && <>
      <div className={`menu-item with-submenu ${mergeTargets.length === 0 ? 'disabled' : ''}`} onMouseEnter={() => setOpenSubmenu('merge')} onClick={() => mergeTargets.length > 0 && setOpenSubmenu((value) => value === 'merge' ? null : 'merge')}>
        <span>合并到子目录</span><ChevronRight size={14} />
        {openSubmenu === 'merge' && mergeTargets.length > 0 && (
          <div className="menu-surface directory-submenu small-submenu">
            {mergeTargets.map((target) => (
              <div
                className="menu-item"
                key={target.id}
                onClick={(event: MouseEvent<HTMLDivElement>) => {
                  event.stopPropagation();
                  void mergeTo(target.id);
                }}
              >
                <span>{target.name}</span><Merge size={13} />
              </div>
            ))}
          </div>
        )}
      </div>
      </>}
      {show('switchToNotes') && !isStartMenu && !isMapped && !isLinked && <div className={`menu-item ${canSwitchToNotes ? '' : 'disabled'}`} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => canSwitchToNotes && switchKind('notes')}><span>空子目录切换为便签</span><StickyNote size={15} /></div>}
      {show('switchToNormal') && !isStartMenu && !isMapped && !isLinked && <div className={`menu-item ${canSwitchToNormal ? '' : 'disabled'}`} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => canSwitchToNormal && switchKind('normal')}><span>便签切换为普通子目录</span><Repeat2 size={15} /></div>}
      {(showManageSection || showOrganizeSection) && showDangerSection && <div className="menu-separator" />}
      {showDangerSection && <ContextMenuSectionLabel>危险操作</ContextMenuSectionLabel>}
      {show('clear') && <div className="menu-item danger" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void clear()}><span>清空子目录项目</span><Eraser size={15} /></div>}
      {show('delete') && <div className={`menu-item danger ${currentGroup.directories.length <= 1 ? 'disabled' : ''}`} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void remove()}><span>删除子目录</span><Trash2 size={15} /></div>}
      {!hasVisibleSection && <div className="menu-empty-hint">此菜单项目已全部隐藏，可在设置中恢复</div>}
      </MenuScroll>
    </div>
  );
}
