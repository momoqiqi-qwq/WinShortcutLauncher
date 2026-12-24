import { cloneShortcutItemsForCopy, snapshotShortcutItems } from '../../../lib/itemCopy';
import { forwardItemsToLinkSource } from '../../../lib/linkItemForward';
import { orderIds, reindex, restoreCustomOrder } from '../../../lib/sort';
import type { Directory, Group, ShortcutItem } from '../../../types';
import type { AppSliceCreator, ItemActions } from '../types';
import { rangeIds } from '../../../lib/navSelection';

function collectItemsByIds(groups: readonly Group[], itemIds: readonly string[]): ShortcutItem[] {
  const uniqueIds = Array.from(new Set(itemIds.filter(Boolean)));
  if (!uniqueIds.length) return [];
  const wanted = new Set(uniqueIds);
  const found = new Map<string, ShortcutItem>();
  for (const group of groups) {
    for (const directory of group.directories) {
      for (const item of directory.items) {
        if (!wanted.has(item.id) || found.has(item.id)) continue;
        found.set(item.id, item);
        if (found.size === wanted.size) break;
      }
      if (found.size === wanted.size) break;
    }
    if (found.size === wanted.size) break;
  }
  return uniqueIds.map((id) => found.get(id)).filter(Boolean) as ShortcutItem[];
}

/**
 * 切换目录内项目的排序方式（V165）。
 *
 * ⚠️ 这里**绝不重写 items 的 order**：项目顺序就是用户的「自定义排序」，一旦按名称/类型
 * 重新写过，切回自定义时原顺序就永久丢了（V164 及之前的 bug）。排序模式只影响显示，
 * 由 display.sortMode 决定。
 *
 * 为了让切回可还原，切离 custom 时把当前自定义顺序存进 display.sortItemsSavedOrder
 * （已存过就保留最早那份），切回 custom 时按它还原；留档之后新增的项目接在末尾。
 */
function withItemSortMode(directory: Directory, mode: string): Directory {
  const display = directory.display ?? {};
  const saved = display.sortItemsSavedOrder?.length ? display.sortItemsSavedOrder : null;

  if (mode === 'custom') {
    if (!saved) return directory;
    const restored = restoreCustomOrder(directory.items, saved);
    return {
      ...directory,
      items: restored ?? directory.items,
      display: { ...display, sortItemsSavedOrder: null },
    };
  }

  // 已经在「切走」状态：保留最初那份自定义顺序，别用当前（可能已被排过的）顺序覆盖。
  if (saved) return directory;
  const snapshot = orderIds(directory.items);
  if (!snapshot.length) return directory;
  return { ...directory, display: { ...display, sortItemsSavedOrder: snapshot } };
}

export const createItemSlice: AppSliceCreator<ItemActions> = (set, get) => ({
  reorderItems: (directoryId, itemIds) => set((state) => ({
    groups: state.groups.map((group) => ({
      ...group,
      directories: group.directories.map((dir) => {
        if (dir.id !== directoryId || (dir.kind ?? 'normal') !== 'normal') return dir;
        const items = itemIds
          .map((id, index) => {
            const item = dir.items.find((entry) => entry.id === id);
            return item ? { ...item, order: index } : undefined;
          })
          .filter(Boolean) as typeof dir.items;
        return { ...dir, items };
      }),
    })),
  })),
  // v254: 点一次就顺手把「连选起点」挪过来，下一次 Shift 从这里量。
  selectItem: (itemId, append = false) => set((state) => {
    if (!append) return { selectedItemIds: [itemId], itemSelectionAnchor: itemId, selectedNavTarget: null };
    const exists = state.selectedItemIds.includes(itemId);
    return {
      selectedItemIds: exists
        ? state.selectedItemIds.filter((id) => id !== itemId)
        : [...state.selectedItemIds, itemId],
      itemSelectionAnchor: itemId,
      selectedNavTarget: null,
    };
  }),
  selectItems: (itemIds, append = false) => set((state) => {
    const cleanIds = Array.from(new Set(itemIds.filter(Boolean)));
    if (!append) return { selectedItemIds: cleanIds, selectedNavTarget: null };
    return {
      selectedItemIds: Array.from(new Set([...state.selectedItemIds, ...cleanIds])),
      selectedNavTarget: null,
    };
  }),
  // v254: Shift 连选。起点不在当前显示顺序里（换了目录 / 搜索词改了）就退化成单点，
  // 与目录那套 rangeIds 返回空数组时的处理一致。
  selectItemRange: (itemId) => set((state) => {
    const anchor = state.itemSelectionAnchor;
    const ranged = anchor ? rangeIds(state.itemViewOrder, anchor, itemId) : [];
    if (!ranged.length) {
      return { selectedItemIds: [itemId], itemSelectionAnchor: itemId, selectedNavTarget: null };
    }
    // 连按 Shift 时起点不动，是以同一个锚点重新量范围（Windows 资源管理器口径）。
    return { selectedItemIds: ranged, selectedNavTarget: null };
  }),
  setItemSelectionAnchor: (itemId) => set({ itemSelectionAnchor: itemId }),
  setItemViewOrder: (itemIds) => set((state) => {
    const same = itemIds.length === state.itemViewOrder.length
      && itemIds.every((id, index) => id === state.itemViewOrder[index]);
    return same ? {} : { itemViewOrder: itemIds };
  }),
  beginMultiSelect: (itemId) => set((state) => ({
    multiSelectMode: true,
    selectedItemIds: itemId
      ? Array.from(new Set([...state.selectedItemIds, itemId]))
      : state.selectedItemIds,
    selectedNavTarget: null,
  })),
  finishMultiSelect: () => set({ multiSelectMode: false, selectedItemIds: [], itemSelectionAnchor: null }),
  clearSelection: () => set({ selectedItemIds: [], multiSelectMode: false, itemSelectionAnchor: null }),
  setItemLabelLines: (itemId, lines) => set((state) => ({
    groups: state.groups.map((group) => ({
      ...group,
      directories: group.directories.map((dir) => ({
        ...dir,
        items: dir.items.map((item) => (item.id === itemId ? { ...item, labelLines: lines } : item)),
      })),
    })),
  })),
  applyDisplayToAllItems: (lines) => set((state) => {
    const nextLines = lines ?? state.display.labelLines;
    return {
      groups: state.groups.map((group) => ({
        ...group,
        directories: group.directories.map((dir) => ({
          ...dir,
          items: dir.items.map((item) => ({ ...item, labelLines: nextLines })),
        })),
      })),
    };
  }),
  addItems: (groupId, directoryId, items) => {
    // v287: 目标是链接目录时写进源目录（源那边也长卡片），本地不留副本 ——
    // 镜像同步会把这份带进来。源写不进去才退回本地添加，由转发函数自己兜。
    if (forwardItemsToLinkSource(groupId, directoryId, items)) return;
    set((state) => ({
      groups: state.groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              directories: group.directories.map((dir) =>
                dir.id === directoryId
                  ? { ...dir, kind: dir.kind ?? 'normal', items: reindex([...dir.items, ...items]) }
                  : dir,
              ),
            }
          : group,
      ),
    }));
  },
  clearDirectoryItems: (directoryId) => set((state) => ({
    selectedItemIds: [],
    groups: state.groups.map((group) => ({
      ...group,
      directories: group.directories.map((dir) => (dir.id === directoryId ? { ...dir, items: [] } : dir)),
    })),
  })),
  sortDirectoryItems: (directoryId, mode) => set((state) => {
    let hit = false;
    const groups = state.groups.map((group) => {
      if (!group.directories.some((dir) => dir.id === directoryId)) return group;
      hit = true;
      return {
        ...group,
        directories: group.directories.map((dir) => (dir.id === directoryId ? withItemSortMode(dir, mode) : dir)),
      };
    });
    return hit ? { groups } : {};
  }),
  deleteSelectedItems: () => set((state) => {
    const ids = new Set(state.selectedItemIds);
    return {
      selectedItemIds: [],
      groups: state.groups.map((group) => ({
        ...group,
        directories: group.directories.map((dir) => ({
          ...dir,
          items: reindex(dir.items.filter((item) => !ids.has(item.id))),
        })),
      })),
    };
  }),
  deleteItemsByIds: (itemIds) => {
    const ids = new Set(itemIds.filter(Boolean));
    if (!ids.size) return 0;
    let removed = 0;
    set((state) => ({
      selectedItemIds: state.selectedItemIds.filter((id) => !ids.has(id)),
      groups: state.groups.map((group) => ({
        ...group,
        directories: group.directories.map((dir) => {
          const next = dir.items.filter((item) => !ids.has(item.id));
          removed += dir.items.length - next.length;
          return next.length === dir.items.length ? dir : { ...dir, items: reindex(next) };
        }),
      })),
    }));
    return removed;
  },
  updateItem: (itemId, patch) => set((state) => ({
    groups: state.groups.map((group) => ({
      ...group,
      directories: group.directories.map((dir) => ({
        ...dir,
        items: dir.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
      })),
    })),
  })),
  copyItemToDirectory: (itemId, directoryId) => {
    get().copyItemsToDirectory([itemId], directoryId);
  },
  copyItemsToDirectory: (itemIds, directoryId) => {
    const sources = collectItemsByIds(get().groups, itemIds);
    if (!sources.length) return 0;
    let copied = 0;
    set((state) => ({
      groups: state.groups.map((group) => ({
        ...group,
        directories: group.directories.map((dir) => {
          if (dir.id !== directoryId || (dir.kind ?? 'normal') !== 'normal') return dir;
          const copies = cloneShortcutItemsForCopy(sources, dir.items.length);
          copied = copies.length;
          return { ...dir, items: reindex([...dir.items, ...copies]) };
        }),
      })),
    }));
    return copied;
  },
  moveItemToDirectory: (itemId, directoryId) => set((state) => {
    const item = get().getItemById(itemId);
    if (!item) return state;
    const sourceDirectory = state.groups
      .flatMap((group) => group.directories)
      .find((dir) => dir.items.some((entry) => entry.id === itemId));
    if (sourceDirectory?.id === directoryId) return state;
    return {
      selectedItemIds: state.selectedItemIds.filter((id) => id !== itemId),
      groups: state.groups.map((group) => ({
        ...group,
        directories: group.directories.map((dir) => {
          if (dir.items.some((entry) => entry.id === itemId)) {
            return { ...dir, items: reindex(dir.items.filter((entry) => entry.id !== itemId)) };
          }
          if (dir.id === directoryId) {
            return { ...dir, items: reindex([...dir.items, { ...item, order: dir.items.length }]) };
          }
          return dir;
        }),
      })),
    };
  }),
  duplicateItem: (itemId) => set((state) => {
    let duplicated = false;
    return {
      groups: state.groups.map((group) => ({
        ...group,
        directories: group.directories.map((dir) => {
          const index = dir.items.findIndex((item) => item.id === itemId);
          if (index < 0 || duplicated) return dir;
          duplicated = true;
          const source = dir.items[index];
          const [copy] = cloneShortcutItemsForCopy(
            [source],
            index + 1,
            (entry) => `${entry.name} - 副本`,
          );
          copy.pinned = false;
          const next = [...dir.items.slice(0, index + 1), copy, ...dir.items.slice(index + 1)];
          return { ...dir, items: reindex(next) };
        }),
      })),
    };
  }),
  copyItemsToClipboard: (itemIds) => {
    const sources = collectItemsByIds(get().groups, itemIds);
    const items = snapshotShortcutItems(sources);
    set({ itemClipboard: items, itemClipboardMode: 'copy', navigationClipboard: null });
    return items.length;
  },
  cutItemsToClipboard: (itemIds) => {
    const sources = collectItemsByIds(get().groups, itemIds);
    if (!sources.length) return 0;
    const items = snapshotShortcutItems(sources);
    set({
      itemClipboard: items,
      itemClipboardMode: 'cut',
      navigationClipboard: null,
      // 目标位置还没定，选中状态先留着 —— 用户可能接着按 Delete 把这几项删掉。
      multiSelectMode: false,
    });
    return items.length;
  },
  pasteItemsToDirectory: (directoryId) => {
    const state = get();
    const clipboard = state.itemClipboard;
    if (!clipboard.length) return 0;

    // v167: 剪切模式 = 移动 —— 保留原 id（和「移动到父目录」一致），从原位置删掉。
    if (state.itemClipboardMode === 'cut') {
      const target = state.groups
        .flatMap((group) => group.directories)
        .find((directory) => directory.id === directoryId);
      if (!target || (target.kind ?? 'normal') !== 'normal') return 0;
      const alreadyThere = new Set(target.items.map((item) => item.id));
      // 剪切之后、粘贴之前就被删掉的那几项不再从快照里“复活”：只搬此刻还真实存在的项目。
      const existing = new Set(
        state.groups.flatMap((group) => group.directories.flatMap((directory) => directory.items.map((item) => item.id))),
      );
      const moving = clipboard.filter((item) => !alreadyThere.has(item.id) && existing.has(item.id));
      const movingIds = new Set(moving.map((item) => item.id));
      if (!moving.length) {
        set({ itemClipboard: [], itemClipboardMode: 'copy', selectedItemIds: [] });
        return 0;
      }
      set((current) => ({
        groups: current.groups.map((group) => ({
          ...group,
          directories: group.directories.map((directory) => {
            if (directory.id === directoryId && (directory.kind ?? 'normal') === 'normal') {
              return {
                ...directory,
                items: reindex([...directory.items, ...moving.map((item, index) => ({ ...item, order: directory.items.length + index }))]),
              };
            }
            if (directory.items.some((item) => movingIds.has(item.id))) {
              return { ...directory, items: reindex(directory.items.filter((item) => !movingIds.has(item.id))) };
            }
            return directory;
          }),
        })),
        itemClipboard: [],
        itemClipboardMode: 'copy',
        selectedItemIds: [],
      }));
      return moving.length;
    }

    let pasted = 0;
    set((state) => ({
      groups: state.groups.map((group) => ({
        ...group,
        directories: group.directories.map((dir) => {
          if (dir.id !== directoryId || (dir.kind ?? 'normal') !== 'normal') return dir;
          const copies = cloneShortcutItemsForCopy(clipboard, dir.items.length);
          pasted = copies.length;
          return { ...dir, items: reindex([...dir.items, ...copies]) };
        }),
      })),
      selectedItemIds: [],
    }));
    return pasted;
  },
  clearItemClipboard: () => set({ itemClipboard: [], itemClipboardMode: 'copy' }),
  recordItemLaunch: (itemId) => set((state) => ({
    groups: state.groups.map((group) => ({
      ...group,
      directories: group.directories.map((dir) => ({
        ...dir,
        items: dir.items.map((item) =>
          item.id === itemId
            ? {
                ...item,
                launchCount: Math.max(0, item.launchCount ?? 0) + 1,
                lastLaunchedAt: Date.now(),
              }
            : item,
        ),
      })),
    })),
  })),
  clearLaunchStats: () => set((state) => ({
    groups: state.groups.map((group) => ({
      ...group,
      directories: group.directories.map((dir) => ({
        ...dir,
        items: dir.items.map((item) => ({ ...item, launchCount: 0, lastLaunchedAt: undefined })),
      })),
    })),
  })),
  getItemById: (itemId) => {
    for (const group of get().groups) {
      for (const dir of group.directories) {
        const found = dir.items.find((item) => item.id === itemId);
        if (found) return found;
      }
    }
    return undefined;
  },
});
