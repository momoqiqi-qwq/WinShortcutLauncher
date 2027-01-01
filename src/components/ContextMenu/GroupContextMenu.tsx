import { COLOR_PRESETS } from '../../lib/colorPresets';
import { ChevronRight, ClipboardPaste, Copy, FolderPlus, FolderSymlink, Link2, Merge, Palette, RefreshCw, RotateCcw, Scissors, Trash2, Unlink } from 'lucide-react';
import { useMemo, useState, type MouseEvent } from 'react';
import type { ContextMenuState } from '../../types';
import { useAppStore } from '../../stores/appStore';
import { MenuScroll } from './MenuScroll';
import { useSmartMenuPosition } from './useSmartMenuPosition';
import { byOrder } from '../../lib/sort';
import { uiAlert, uiConfirm, uiPrompt } from '../../lib/uiDialog';
import { showLauncherNotice } from '../../lib/notify';
import { canPasteDirectoryIntoGroup } from '../../lib/navigationClipboard';
import { uiPickLinkSource } from '../../lib/linkSourcePicker';
import { describeLinkSource } from '../../lib/directoryLinks';
import { getActiveConfigProfileId } from '../../lib/configProfiles';
import { ContextMenuSectionLabel } from './ContextMenuSectionLabel';


interface GroupContextMenuProps {
  menu: Extract<ContextMenuState, { kind: 'group' }>;
  onClose: () => void;
}

export function GroupContextMenu({ menu, onClose }: GroupContextMenuProps) {
  const rawGroups = useAppStore((state) => state.groups);
  const groups = useMemo(() => rawGroups.slice().sort(byOrder), [rawGroups]);
  const group = groups.find((entry) => entry.id === menu.groupId);
  const addGroup = useAppStore((state) => state.addGroup);
  const deleteGroup = useAppStore((state) => state.deleteGroup);
  const mergeGroup = useAppStore((state) => state.mergeGroup);
  const setGroupColor = useAppStore((state) => state.setGroupColor);
  const navigationClipboard = useAppStore((state) => state.navigationClipboard);
  const copyGroupToClipboard = useAppStore((state) => state.copyGroupToClipboard);
  const cutGroupToClipboard = useAppStore((state) => state.cutGroupToClipboard);
  const pasteGroupIntoGroupFromClipboard = useAppStore((state) => state.pasteGroupIntoGroupFromClipboard);
  const pasteGroupFromClipboard = useAppStore((state) => state.pasteGroupFromClipboard);
  const pasteDirectoryToGroup = useAppStore((state) => state.pasteDirectoryToGroup);
  const experience = useAppStore((state) => state.experience);
  const addLinkedDirectory = useAppStore((state) => state.addLinkedDirectory);
  const addLinkedGroup = useAppStore((state) => state.addLinkedGroup);
  const detachLink = useAppStore((state) => state.detachLink);
  const clearGroupLinkName = useAppStore((state) => state.clearGroupLinkName);
  const syncLinks = useAppStore((state) => state.syncLinks);
  const hiddenItems = new Set(experience.groupContextMenuHiddenItems ?? []);
  const show = (id: import('../../types').GroupContextMenuItemId) => !hiddenItems.has(id);
  const { ref, style, submenuClassName, fitSubmenus } = useSmartMenuPosition(menu.x, menu.y, 8, 260);
  const [openSubmenu, setOpenSubmenu] = useState<'merge' | 'color' | null>(null);

  if (!group) return null;
  const currentGroup = group;
  const targetGroups = groups.filter((entry) => entry.id !== currentGroup.id);
  const copiedDirectory = navigationClipboard?.kind === 'directory' ? navigationClipboard.directory : null;
  const copiedGroup = navigationClipboard?.kind === 'group' ? navigationClipboard.group : null;
  const cutGroup = navigationClipboard?.kind === 'group' && navigationClipboard.mode === 'cut' ? navigationClipboard.group : null;
  const canPasteDirectory = Boolean(copiedDirectory && canPasteDirectoryIntoGroup(copiedDirectory, currentGroup));
  const hasClipboardActions = show('copyGroup') || show('pasteGroup') || show('pasteDirectory');
  const hasStructureActions = show('create') || show('linkGroup') || show('linkDirectory');
  const hasOrganizationAction = show('merge') && targetGroups.length > 0;
  const hasLinkActions = Boolean(currentGroup.link) && (show('linkRefresh') || (currentGroup.linkNameOverride && show('linkResetName')) || show('linkDetach'));
  const groupKindLabel = currentGroup.link ? '链接父目录' : '普通父目录';

  function createGroup() {
    addGroup('新父目录');
    onClose();
  }

  function copyGroup() {
    if (copyGroupToClipboard(currentGroup.id)) {
      showLauncherNotice(`已复制父目录「${currentGroup.name}」；可切换多配置后继续粘贴`);
    }
    onClose();
  }

  function cutGroupAction() {
    if (cutGroupToClipboard(currentGroup.id)) {
      showLauncherNotice(`已剪切父目录「${currentGroup.name}」；在目标父目录上按 Ctrl+V 会合并过去`);
    }
    onClose();
  }

  async function pasteGroup() {
    if (!copiedGroup) return;
    // v167: 剪切模式下的父目录只能「合并」到目标父目录，不能原地再克隆一份。
    if (cutGroup) {
      if (copiedGroup.id === currentGroup.id) {
        showLauncherNotice(`父目录「${copiedGroup.name}」已经在这里了，换个父目录再粘贴`);
        onClose();
        return;
      }
      if (groups.length <= 1) {
        showLauncherNotice('只有一个父目录，无处合并');
        onClose();
        return;
      }
      const ok = await uiConfirm(`确定把父目录「${copiedGroup.name}」合并到「${currentGroup.name}」吗？合并后原来的父目录会被删除。`);
      if (ok) {
        const mergedId = pasteGroupIntoGroupFromClipboard(currentGroup.id);
        if (mergedId) showLauncherNotice(`已把父目录「${copiedGroup.name}」合并到「${currentGroup.name}」`);
      }
      onClose();
      return;
    }
    const pastedId = pasteGroupFromClipboard();
    if (pastedId) {
      const pasted = useAppStore.getState().groups.find((entry) => entry.id === pastedId);
      showLauncherNotice(`已粘贴父目录${pasted ? `「${pasted.name}」` : ''}`);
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
    } else if ((copiedDirectory.kind ?? 'normal') === 'all' || (copiedDirectory.kind ?? 'normal') === 'startMenu') {
      const label = (copiedDirectory.kind ?? 'normal') === 'startMenu' ? '开始菜单' : '全部';
      showLauncherNotice(`「${currentGroup.name}」已经有“${label}”子目录，不能重复粘贴`);
    }
    onClose();
  }

  async function remove() {
    if (groups.length <= 1) return;
    const ok = !experience.confirmDeleteNavigation || await uiConfirm(`确定删除父目录「${currentGroup.name}」及其中所有子目录吗？`);
    if (ok) deleteGroup(currentGroup.id);
    onClose();
  }

  async function mergeTo(targetGroupId: string) {
    const target = groups.find((entry) => entry.id === targetGroupId);
    if (!target) return;
    const ok = await uiConfirm(`确定把父目录「${currentGroup.name}」合并到「${target.name}」吗？合并后当前父目录会被删除。`);
    if (ok) mergeGroup(currentGroup.id, targetGroupId);
    onClose();
  }

  function applyColor(color?: string) {
    setGroupColor(currentGroup.id, color || undefined);
    onClose();
  }

  async function linkDirectoryIntoGroup() {
    const ref = await uiPickLinkSource('directory', `把子目录链接进「${currentGroup.name}」`);
    if (!ref) { onClose(); return; }
    const created = addLinkedDirectory(currentGroup.id, ref);
    if (created) {
      showLauncherNotice(`已建立链接子目录：${describeLinkSource(ref, { groups: useAppStore.getState().groups, activeProfileId: getActiveConfigProfileId() ?? '' })}`);
      void syncLinks();
    }
    onClose();
  }

  async function linkNewGroup() {
    const ref = await uiPickLinkSource('group', '新建链接父目录');
    if (!ref) { onClose(); return; }
    const created = addLinkedGroup(ref);
    if (created) {
      showLauncherNotice(`已建立链接父目录：${describeLinkSource(ref, { groups: useAppStore.getState().groups, activeProfileId: getActiveConfigProfileId() ?? '' })}`);
      void syncLinks();
    }
    onClose();
  }

  async function refreshLink() {
    await syncLinks();
    showLauncherNotice(`已同步链接父目录「${currentGroup.name}」`);
    onClose();
  }

  /** v182: 丢掉显示名覆盖，名字重新跟着源父目录走（源父目录一直没被改过）。 */
  async function resetLinkName() {
    clearGroupLinkName(currentGroup.id);
    await syncLinks();
    showLauncherNotice('已恢复跟随源名称');
    onClose();
  }

  async function removeLink() {
    const ok = await uiConfirm(`解除「${currentGroup.name}」的链接吗？已经同步过来的子目录与项目会保留成普通内容。`);
    if (!ok) { onClose(); return; }
    if (detachLink({ kind: 'group', id: currentGroup.id })) {
      showLauncherNotice(`已解除链接父目录「${currentGroup.name}」`);
    }
    onClose();
  }

  async function applyCustomColor() {
    const raw = await uiPrompt('请输入父目录颜色（支持 #RGB / #RRGGBB / #RRGGBBAA）', currentGroup.color ?? '#8b5cf6');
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

  return (
    <div
      ref={ref}
      className={`menu-surface item-context-menu group-context-menu ${submenuClassName}`}
      style={style}
      onMouseDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <MenuScroll fitSubmenus={fitSubmenus} dismiss={() => setOpenSubmenu(null)}>
      <div className="context-menu-object-heading" title={currentGroup.name}>
        <span>父目录</span>
        <strong>{currentGroup.name}</strong>
        <small>{groupKindLabel}</small>
      </div>
      {hasClipboardActions && <ContextMenuSectionLabel>剪贴板与复制</ContextMenuSectionLabel>}
      {show('copyGroup') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={copyGroup}><span>复制父目录</span><Copy size={15} /></div>}
      {show('copyGroup') && <div className="menu-item" title="剪切后到目标父目录按 Ctrl+V，会把当前父目录合并过去（原父目录消失）" onMouseEnter={() => setOpenSubmenu(null)} onClick={cutGroupAction}><span>剪切父目录</span><Scissors size={15} /></div>}
      {show('pasteGroup') && <div className={`menu-item ${copiedGroup ? '' : 'disabled'}`} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => copiedGroup && void pasteGroup()}><span>粘贴父目录{copiedGroup ? `「${copiedGroup.name}」` : ''}{cutGroup ? '（合并到此）' : ''}</span><ClipboardPaste size={15} /></div>}
      {show('pasteDirectory') && <div className={`menu-item ${canPasteDirectory ? '' : 'disabled'}`} title={copiedDirectory && !canPasteDirectory ? '目标父目录已经存在“全部”子目录' : undefined} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => canPasteDirectory && pasteDirectory()}><span>粘贴子目录{copiedDirectory ? `「${copiedDirectory.name}」` : ''}</span><ClipboardPaste size={15} /></div>}
      {hasClipboardActions && (hasStructureActions || hasOrganizationAction || show('color') || hasLinkActions || show('delete')) && <div className="menu-separator" />}
      {hasStructureActions && <ContextMenuSectionLabel>父目录与子目录结构</ContextMenuSectionLabel>}
      {show('create') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={createGroup}><span>新建父目录</span><FolderPlus size={15} /></div>}
      {show('linkGroup') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void linkNewGroup()}><span>链接父目录…</span><FolderSymlink size={15} /></div>}
      {show('linkDirectory') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void linkDirectoryIntoGroup()}><span>链接子目录…</span><Link2 size={15} /></div>}
      {currentGroup.link && hasLinkActions && <ContextMenuSectionLabel>链接状态</ContextMenuSectionLabel>}
      {currentGroup.link && show('linkRefresh') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void refreshLink()}><span>立即同步链接</span><RefreshCw size={15} /></div>}
      {currentGroup.link && currentGroup.linkNameOverride && show('linkResetName') && <div className="menu-item" title="名字重新跟着源父目录走（源那边一直没被改过）" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void resetLinkName()}><span>跟随源名称</span><RotateCcw size={15} /></div>}
      {currentGroup.link && show('linkDetach') && <div className="menu-item" onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void removeLink()}><span>解除链接</span><Unlink size={15} /></div>}
      {currentGroup.link && <div className="menu-empty-hint">链接自：{describeLinkSource(currentGroup.link, { groups, activeProfileId: getActiveConfigProfileId() ?? '' })}（内容自动同步）</div>}
      {hasOrganizationAction && <ContextMenuSectionLabel>整理</ContextMenuSectionLabel>}
      {hasOrganizationAction && <div className={`menu-item with-submenu ${targetGroups.length === 0 ? 'disabled' : ''}`} onMouseEnter={() => setOpenSubmenu('merge')} onClick={() => targetGroups.length > 0 && setOpenSubmenu((value) => value === 'merge' ? null : 'merge')}>
        <span>合并到父目录</span><ChevronRight size={14} />
        {openSubmenu === 'merge' && targetGroups.length > 0 && (
          <div className="menu-surface directory-submenu small-submenu">
            {targetGroups.map((target) => (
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
      </div>}
      {show('color') && <ContextMenuSectionLabel>外观</ContextMenuSectionLabel>}
      {show('color') && <div className="menu-item with-submenu" onMouseEnter={() => setOpenSubmenu('color')} onClick={() => setOpenSubmenu((value) => value === 'color' ? null : 'color')}>
        <span>父目录背景色</span><ChevronRight size={14} />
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
      {show('delete') && <>
        <ContextMenuSectionLabel>危险操作</ContextMenuSectionLabel>
        <div className={`menu-item danger ${groups.length <= 1 ? 'disabled' : ''}`} title={groups.length <= 1 ? '至少保留一个父目录' : undefined} onMouseEnter={() => setOpenSubmenu(null)} onClick={() => void remove()}><span>删除父目录</span><Trash2 size={15} /></div>
      </>}
      {!hasClipboardActions && !hasStructureActions && !hasOrganizationAction && !hasLinkActions && !show('color') && !show('delete') && <div className="menu-empty-hint">此菜单项目已全部隐藏，可在设置中恢复</div>}
      </MenuScroll>
    </div>
  );
}
