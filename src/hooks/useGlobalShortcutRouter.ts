import { useEffect } from 'react';
import { useAppStore } from '../stores/appStore';
import { useImageViewerStore } from '../stores/imageViewerStore';
import { shortcutMatchesEvent } from '../lib/keyboardShortcuts';
import { isStartMenuItemId } from '../lib/startMenu';
import { isMappedItemId } from '../lib/mappedFolder';
import { showLauncherNotice } from '../lib/notify';
import { uiConfirm } from '../lib/uiDialog';

type GlobalShortcutRouterOptions = {
  closeTopOverlay: () => boolean;
  openGlobalSearch: () => void;
  openTransferStation: () => void;
  openImageBrowser: () => void;
  openSettings: () => void;
};

export function useGlobalShortcutRouter({
  closeTopOverlay,
  openGlobalSearch,
  openTransferStation,
  openImageBrowser,
  openSettings,
}: GlobalShortcutRouterOptions) {
  useEffect(() => {
    function isEditableTarget(target: EventTarget | null) {
      const element = target as HTMLElement | null;
      if (!element) return false;
      return Boolean(element.closest('input, textarea, select, [contenteditable="true"], .edit-dialog, .modal-card, .menu-surface'));
    }

    function visibleItemIds() {
      const state = useAppStore.getState();
      const activeDirectory = state.getActiveDirectory();
      const activeGroup = state.getActiveGroup();
      if (!activeDirectory) return [];
      if ((activeDirectory.kind ?? 'normal') === 'startMenu') {
        return state.startMenuItems.map((item) => item.id);
      }
      if ((activeDirectory.kind ?? 'normal') === 'mapped') {
        return state.getMappedItems(activeDirectory.id).map((item) => item.id);
      }
      if ((activeDirectory.kind ?? 'normal') === 'all') {
        return (activeGroup?.directories ?? [])
          .filter((dir) => (dir.kind ?? 'normal') === 'normal')
          .flatMap((dir) => dir.items.map((item) => item.id));
      }
      if ((activeDirectory.kind ?? 'normal') !== 'normal') return [];
      return activeDirectory.items.map((item) => item.id);
    }

    async function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || document.body.dataset.uiDialogOpen === 'true' || useImageViewerStore.getState().open) return;
      const state = useAppStore.getState();
      const shortcuts = state.shortcuts;

      if (shortcutMatchesEvent(shortcuts.closeOverlay, event) && closeTopOverlay()) {
        event.preventDefault();
        return;
      }
      if (isEditableTarget(event.target)) return;
      if (state.multiSelectMode && shortcutMatchesEvent(shortcuts.closeOverlay, event)) {
        event.preventDefault();
        state.finishMultiSelect();
        return;
      }

      if (event.ctrlKey && !event.altKey && !event.shiftKey && event.code === 'KeyC') {
        if (state.selectedItemIds.length > 0) {
          event.preventDefault();
          const count = state.copyItemsToClipboard(state.selectedItemIds);
          if (count > 0) showLauncherNotice(`已复制 ${count} 个项目`);
          return;
        }
        if (state.selectedNavTarget?.kind === 'directory') {
          event.preventDefault();
          const directory = state.groups.flatMap((group) => group.directories).find((entry) => entry.id === state.selectedNavTarget?.id);
          if (directory && state.copyDirectoryToClipboard(directory.id)) showLauncherNotice(`已复制子目录「${directory.name}」`);
          return;
        }
        if (state.selectedNavTarget?.kind === 'group') {
          event.preventDefault();
          const group = state.groups.find((entry) => entry.id === state.selectedNavTarget?.id);
          if (group && state.copyGroupToClipboard(group.id)) showLauncherNotice(`已复制父目录「${group.name}」`);
          return;
        }
      }
      if (event.ctrlKey && !event.altKey && !event.shiftKey && event.code === 'KeyX') {
        if (state.selectedItemIds.length > 0) {
          event.preventDefault();
          const count = state.cutItemsToClipboard(state.selectedItemIds);
          if (count > 0) showLauncherNotice(`已剪切 ${count} 个项目，切换到目标子目录后 Ctrl+V 即可移动过去`);
          return;
        }
        if (state.selectedNavTarget?.kind === 'directory') {
          event.preventDefault();
          const directory = state.groups.flatMap((group) => group.directories).find((entry) => entry.id === state.selectedNavTarget?.id);
          if (directory && state.cutDirectoryToClipboard(directory.id)) {
            showLauncherNotice(`已剪切子目录「${directory.name}」，切到目标父目录后 Ctrl+V 即可移动过去`);
          }
          return;
        }
        if (state.selectedNavTarget?.kind === 'group') {
          event.preventDefault();
          const group = state.groups.find((entry) => entry.id === state.selectedNavTarget?.id);
          if (group && state.cutGroupToClipboard(group.id)) {
            showLauncherNotice(`已剪切父目录「${group.name}」，在目标父目录上 Ctrl+V 即可合并过去`);
          }
          return;
        }
      }
      if (event.ctrlKey && !event.altKey && !event.shiftKey && event.code === 'KeyV') {
        const clipboard = state.navigationClipboard;
        const clipboardGroupId = clipboard?.kind === 'group' ? clipboard.group.id : null;
        if (clipboard?.kind === 'group' && clipboard.mode === 'cut') {
          event.preventDefault();
          const selectedGroupId = state.selectedNavTarget?.kind === 'group'
            ? state.selectedNavTarget.id
            : state.selectedNavTarget?.kind === 'directory'
              ? state.groups.find((group) => group.directories.some((directory) => directory.id === state.selectedNavTarget?.id))?.id
              : undefined;
          const targetGroup = state.groups.find((group) => group.id === selectedGroupId) ?? state.getActiveGroup();
          if (!clipboardGroupId) return;
          if (!targetGroup || targetGroup.id === clipboardGroupId) {
            showLauncherNotice(`父目录「${clipboard.group.name}」已经在这里了，换个父目录再粘贴`);
            return;
          }
          if (state.groups.length <= 1) {
            showLauncherNotice('只有一个父目录，无处合并');
            return;
          }
          if (await uiConfirm(`确定把父目录「${clipboard.group.name}」合并到「${targetGroup.name}」吗？合并后原来的父目录会被删除。`)) {
            const mergedId = state.pasteGroupIntoGroupFromClipboard(targetGroup.id);
            if (mergedId) showLauncherNotice(`已把父目录「${clipboard.group.name}」合并到「${targetGroup.name}」`);
          }
          return;
        }
        if (clipboard?.kind === 'group') {
          event.preventDefault();
          const pastedId = state.pasteGroupFromClipboard();
          const pasted = pastedId ? useAppStore.getState().groups.find((group) => group.id === pastedId) : undefined;
          if (pasted) showLauncherNotice(`已粘贴父目录「${pasted.name}」`);
          return;
        }
        if (clipboard?.kind === 'directory') {
          event.preventDefault();
          const isCut = clipboard.mode === 'cut';
          const selectedGroupId = state.selectedNavTarget?.kind === 'group'
            ? state.selectedNavTarget.id
            : state.selectedNavTarget?.kind === 'directory'
              ? state.groups.find((group) => group.directories.some((directory) => directory.id === state.selectedNavTarget?.id))?.id
              : undefined;
          const targetGroup = state.groups.find((group) => group.id === selectedGroupId) ?? state.getActiveGroup();
          const pastedId = targetGroup ? state.pasteDirectoryToGroup(targetGroup.id) : null;
          const pasted = pastedId
            ? useAppStore.getState().groups.find((group) => group.id === targetGroup?.id)?.directories.find((directory) => directory.id === pastedId)
            : undefined;
          if (pasted && targetGroup) {
            showLauncherNotice(isCut
              ? `已把子目录「${pasted.name}」移动到「${targetGroup.name}」`
              : `已粘贴子目录到「${targetGroup.name}」：${pasted.name}`);
          } else if (isCut && targetGroup) {
            showLauncherNotice(`「${pasted?.name ?? clipboard.directory.name}」无法移动到「${targetGroup.name}」（已在其中，或该父目录已有同类型子目录）`);
          } else if (targetGroup && (clipboard.directory.kind ?? 'normal') === 'all') {
            showLauncherNotice(`「${targetGroup.name}」已经有“全部”子目录，不能重复粘贴`);
          }
          return;
        }
        if (state.itemClipboard.length > 0) {
          const activeDirectory = state.getActiveDirectory();
          const activeGroup = state.getActiveGroup();
          const target = (activeDirectory?.kind ?? 'normal') === 'normal'
            ? activeDirectory
            : activeGroup?.directories.find((directory) => (directory.kind ?? 'normal') === 'normal');
          if (target) {
            event.preventDefault();
            const isCut = state.itemClipboardMode === 'cut';
            const count = state.pasteItemsToDirectory(target.id);
            if (count > 0) {
              showLauncherNotice(isCut
                ? `已移动 ${count} 个项目到「${target.name}」`
                : `已粘贴 ${count} 个项目到「${target.name}」`);
            } else if (isCut) {
              showLauncherNotice(`没有可移动的项目了（可能已经都在「${target.name}」里，或在粘贴前被删掉了）`);
            }
          }
          return;
        }
      }

      if (shortcutMatchesEvent(shortcuts.openSettings, event)) {
        event.preventDefault();
        openSettings();
        return;
      }
      if (shortcutMatchesEvent(shortcuts.openGlobalSearch, event)) {
        event.preventDefault();
        openGlobalSearch();
        return;
      }
      if (shortcutMatchesEvent(shortcuts.openTransferStation, event)) {
        event.preventDefault();
        openTransferStation();
        return;
      }
      if (shortcutMatchesEvent(shortcuts.openImageBrowser, event)) {
        event.preventDefault();
        openImageBrowser();
        return;
      }
      if (shortcutMatchesEvent(shortcuts.toggleAlwaysOnTop, event)) {
        event.preventDefault();
        state.updateBehavior({ alwaysOnTop: !state.behavior.alwaysOnTop });
        return;
      }
      if (shortcutMatchesEvent(shortcuts.selectAllItems, event)) {
        const ids = visibleItemIds();
        if (ids.length) {
          event.preventDefault();
          state.selectItems(ids);
          state.beginMultiSelect();
        }
        return;
      }
      if (!shortcutMatchesEvent(shortcuts.deleteSelection, event)) return;

      if (state.selectedItemIds.length > 0) {
        event.preventDefault();
        // 开始菜单子目录里的选中项要落到真实文件上（送入回收站），不能走配置删除。
        const startMenuIds = state.selectedItemIds.filter(isStartMenuItemId);
        if (startMenuIds.length) {
          const ok = !state.experience.confirmDeleteItems
            || await uiConfirm(`确定删除选中的 ${startMenuIds.length} 个开始菜单快捷方式吗？文件会被送入回收站，可从回收站恢复。`);
          if (!ok) return;
          try {
            const removed = await state.removeFromStartMenu(startMenuIds);
            showLauncherNotice(removed > 0
              ? `已从开始菜单删除 ${removed} 个快捷方式（可在回收站恢复）`
              : '没有删除任何快捷方式');
          } catch (error) {
            showLauncherNotice(`删除失败：${String(error)}`);
          }
          return;
        }
        // 映射子目录同理：删除要落到那个文件夹里的真实文件上。
        const mappedIds = state.selectedItemIds.filter(isMappedItemId);
        if (mappedIds.length) {
          const mappedDirectoryId = state.findMappedDirectoryIdByItemId(mappedIds[0]);
          if (mappedDirectoryId) {
            const ok = !state.experience.confirmDeleteItems
              || await uiConfirm(`确定删除选中的 ${mappedIds.length} 个项目吗？会删除映射文件夹里的真实文件（送入回收站，可从回收站恢复）。`);
            if (!ok) return;
            try {
              const removed = await state.removeFromMappedFolder(mappedDirectoryId, mappedIds);
              showLauncherNotice(removed > 0
                ? `已从映射文件夹删除 ${removed} 个项目（可在回收站恢复）`
                : '没有删除任何项目');
            } catch (error) {
              showLauncherNotice(`删除失败：${String(error)}`);
            }
            return;
          }
        }
        if (!state.experience.confirmDeleteItems || await uiConfirm(`确定删除选中的 ${state.selectedItemIds.length} 个项目吗？`)) {
          state.deleteSelectedItems();
        }
        return;
      }

      const selectedNavTarget = state.selectedNavTarget;
      if (selectedNavTarget?.kind === 'group') {
        const group = state.groups.find((entry) => entry.id === selectedNavTarget.id);
        if (group && state.groups.length > 1) {
          event.preventDefault();
          if (!state.experience.confirmDeleteNavigation || await uiConfirm(`确定删除父目录「${group.name}」及其中所有子目录吗？`)) {
            state.deleteGroup(group.id);
          }
        }
        return;
      }

      if (selectedNavTarget?.kind === 'directory') {
        const parentGroup = state.groups.find((entry) => entry.directories.some((dir) => dir.id === selectedNavTarget.id));
        const directory = parentGroup?.directories.find((dir) => dir.id === selectedNavTarget.id);
        if (directory && parentGroup && parentGroup.directories.length > 1) {
          event.preventDefault();
          if (!state.experience.confirmDeleteNavigation || await uiConfirm(`确定删除子目录「${directory.name}」吗？`)) {
            state.deleteDirectory(directory.id);
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeTopOverlay, openGlobalSearch, openTransferStation, openImageBrowser, openSettings]);
}
