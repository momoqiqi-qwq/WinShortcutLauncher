import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { CheckSquare, Inbox, RefreshCw, Search, X } from 'lucide-react';
import type { Directory, DisplaySettings, Group, ShortcutItem } from '../../../types';
import { useAppStore } from '../../../stores/appStore';
import { sortShortcutItemsForDisplay } from '../../../lib/sort';
import { setIconParallelTasks } from '../../../lib/iconCache';
import { ItemCard } from '../ItemCard';
import { launchShortcutItem } from '../../../lib/launchShortcut';
import { matchesItemQuery, nextKeyboardItemIndex } from '../../../lib/itemExperience';
import { uiAlert } from '../../../lib/uiDialog';
import { formatShortcut, shortcutMatchesEvent } from '../../../lib/keyboardShortcuts';
import { getMappedPath, isMappedDirectory } from '../../../lib/mappedFolder';
import { moveClusterBlock, resolveColorFrameClusters, resolveColorFrameColors } from '../../../lib/colorFrames';
import type { ColorFrameCluster } from '../../../lib/colorFrames';
import { getEffectiveCardMinHeight, getEffectiveCardWidth } from '../../../lib/cardMetrics';
import { packCardRects, type PackLayout } from '../../../lib/gridPacking';
import { ItemColorClusterFrames } from '../ItemColorClusterFrames';
import type { MirrorKind } from '../../../lib/folderMirror';

interface ShortcutGridProps {
  activeGroup?: Group;
  activeDirectory: Directory;
  display: DisplaySettings;
  isAllDirectory: boolean;
  /** 镜像子目录（开始菜单 / 映射文件夹）；null 表示普通子目录。 */
  mirrorKind: MirrorKind | null;
  onContextMenuItem: (itemId: string, x: number, y: number) => void;
}

export function ShortcutGrid({
  activeGroup,
  activeDirectory,
  display,
  isAllDirectory,
  mirrorKind,
  onContextMenuItem,
}: ShortcutGridProps) {
  const isStartMenuDirectory = mirrorKind === 'startMenu';
  const isMappedDirectory = mirrorKind === 'mapped';
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement | null>(null);
  const selectedItemIds = useAppStore((state) => state.selectedItemIds);
  const multiSelectMode = useAppStore((state) => state.multiSelectMode);
  const finishMultiSelect = useAppStore((state) => state.finishMultiSelect);
  const behavior = useAppStore((state) => state.behavior);
  const experience = useAppStore((state) => state.experience);
  const shortcuts = useAppStore((state) => state.shortcuts);
  const globalSearchSettings = useAppStore((state) => state.globalSearch);
  const transferStation = useAppStore((state) => state.transferStation);
  const reorderItems = useAppStore((state) => state.reorderItems);
  const selectItem = useAppStore((state) => state.selectItem);
  const setItemViewOrder = useAppStore((state) => state.setItemViewOrder);
  const startMenuItems = useAppStore((state) => state.startMenuItems);
  const startMenuLoading = useAppStore((state) => state.startMenuLoading);
  const refreshStartMenu = useAppStore((state) => state.refreshStartMenu);
  const mappedItems = useAppStore((state) => state.getMappedItems(activeDirectory.id));
  const mappedLoading = useAppStore((state) => Boolean(state.mappedLoading[activeDirectory.id]));
  const mappedError = useAppStore((state) => state.mappedError[activeDirectory.id] ?? '');
  const refreshMappedFolder = useAppStore((state) => state.refreshMappedFolder);
  const mappedRoot = isMappedDirectory ? getMappedPath(activeDirectory) : '';
  // 两类镜像子目录共用的加载态与刷新入口。
  const mirrorLoading = isStartMenuDirectory ? startMenuLoading : mappedLoading;
  const refreshMirror = () => (isStartMenuDirectory ? refreshStartMenu() : refreshMappedFolder(activeDirectory.id));

  const items = useMemo(() => {
    // 镜像子目录的条目是运行时扫描出来的，不来自配置。
    if (isStartMenuDirectory) {
      return sortShortcutItemsForDisplay(
        startMenuItems,
        display.sortMode,
        experience.pinnedItemsFirst,
      );
    }
    if (isMappedDirectory) {
      return sortShortcutItemsForDisplay(
        mappedItems,
        display.sortMode,
        experience.pinnedItemsFirst,
      );
    }
    if (isAllDirectory) {
      return sortShortcutItemsForDisplay(
        (activeGroup?.directories ?? [])
          .filter((dir) => (dir.kind ?? 'normal') === 'normal')
          .flatMap((dir) => dir.items),
        display.sortMode,
        experience.pinnedItemsFirst,
      );
    }
    return sortShortcutItemsForDisplay(
      activeDirectory.items,
      display.sortMode,
      experience.pinnedItemsFirst,
    );
  }, [activeDirectory.items, activeGroup, display.sortMode, experience.pinnedItemsFirst, isAllDirectory, isStartMenuDirectory, isMappedDirectory, startMenuItems, mappedItems]);

  const filteredItems = useMemo(
    () => items.filter((item) => matchesItemQuery(item, query, experience.searchIncludesPath)),
    [experience.searchIncludesPath, items, query],
  );
  const ids = useMemo(() => filteredItems.map((item) => item.id), [filteredItems]);
  // v254: Shift 连选按「你看到的顺序」量范围，所以每帧的显示顺序都交给 store 一份。
  useEffect(() => { setItemViewOrder(ids); }, [ids, setItemViewOrder]);
  // v148: 相邻组合 —— 内容区按显示顺序（含搜索过滤后的顺序）分组，组内共用同一基色系。
  const frameColors = useMemo(() => resolveColorFrameColors(
    filteredItems.map((item) => ({ id: item.id, color: item.color })),
    {
      blend: display.colorFrameBlend,
      groupSize: display.colorFrameGroupSize,
      groupTint: display.colorFrameGroupTint,
    },
  ), [filteredItems, display.colorFrameBlend, display.colorFrameGroupSize, display.colorFrameGroupTint]);
  // v156: 同色相邻成组框 —— 与顶部父目录（v138）同一套规则，按显示顺序把「实际渲染色相同且相邻」的项目并成一组。
  // 用 frameColors（组合后的颜色）而不是 item.color：用户看到同色才框，相邻组合模式下组内渐浅就不会被硬框成一个色块。
  const colorClusters = useMemo(
    () => resolveColorFrameClusters(filteredItems.map((item) => ({ id: item.id, color: frameColors[item.id] }))),
    [filteredItems, frameColors],
  );
  const showColorClusters = (display.colorFrameClusterFrame ?? true) && colorClusters.length > 0;
  const gridRef = useRef<HTMLDivElement | null>(null);
  const clusterIndicatorRef = useRef<HTMLDivElement | null>(null);
  const [sorting, setSorting] = useState(false);
  // v227: 抓成组框的边把整组一起拖动 —— 只有「自定义排序 + 无搜索词 + 普通子目录 + 非多选」时才有意义。
  const clusterDragEnabled = display.sortMode === 'custom'
    && !query.trim()
    && !isAllDirectory
    && !mirrorKind
    && !multiSelectMode;
  const selectedItemIdSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);
  // v286: 自动填充空位 —— 卡片改成按坐标摆，图片卡片 / 文字框留下的空白由后面的项目补上。
  const autoFillGrid = display.autoFillGrid === true;
  const [packedLayout, setPackedLayout] = useState<PackLayout | null>(null);
  // 上一次量到的「容器宽 + 每张卡片宽高」指纹，一样就不重新摆，避免 ResizeObserver 自己把自己刷爆。
  const packSignatureRef = useRef('');
  const itemDragActivationConstraint = behavior.launchMode === 'single'
    ? { distance: Math.max(2, Math.min(8, Math.round((behavior.itemDragTolerance ?? 10) / 2))) }
    : { distance: 8 };
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: itemDragActivationConstraint }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    setQuery('');
  }, [activeDirectory.id]);

  useEffect(() => {
    setIconParallelTasks(display.iconParallelTasks ?? 6);
  }, [display.iconParallelTasks]);

  /**
   * v286: 自动填充空位的量测与摆位。
   *
   * 卡片宽高各不相同（图片卡片、文字框、文件夹框都能拖大小），flex-wrap 按行排一定会留洞，
   * 所以这里先让卡片按自己的尺寸排一遍，量出每张卡的 offsetWidth/offsetHeight，
   * 再交给 `packCardRects` 算坐标。`useLayoutEffect` 保证坐标在浏览器绘制之前就生效，看不到跳动。
   */
  useLayoutEffect(() => {
    if (!autoFillGrid) {
      packSignatureRef.current = '';
      setPackedLayout((current) => (current ? null : current));
      return;
    }
    // 排序拖动中先不重摆：卡片正在被 dnd-kit 用 transform 挪，这时候换坐标会抖。
    // 拖完 `sorting` 变 false，effect 会重跑一次补上。
    if (sorting) return;
    const grid = gridRef.current;
    if (!grid) return;

    let retryTimer = 0;

    function measure() {
      if (!grid) return;
      // 正在拖卡片边缘改大小 / 正在拖动卡片：等它停手再摆，否则卡片会在手底下跳位置。
      if (grid.querySelector('.item-card.dragging, .image-card-resizing, .text-card-resizing, .folder-card-resizing')) {
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(measure, 160);
        return;
      }
      const cards = Array.from(grid.querySelectorAll<HTMLElement>('.item-card[data-item-id]'));
      const containerWidth = grid.clientWidth;
      const sizes = cards.map((element) => ({
        id: element.dataset.itemId as string,
        width: element.offsetWidth,
        height: element.offsetHeight,
      }));
      if (!sizes.length || containerWidth <= 0) {
        packSignatureRef.current = '';
        setPackedLayout((current) => (current ? null : current));
        return;
      }
      const signature = `${containerWidth}|${display.gridGap}|${sizes.map((size) => `${size.id}:${size.width}x${size.height}`).join(',')}`;
      // 尺寸没变就不重摆：否则 setState → 重新布局 → ResizeObserver → setState 会自己转圈。
      if (signature === packSignatureRef.current) return;
      packSignatureRef.current = signature;
      setPackedLayout(packCardRects(sizes, containerWidth, display.gridGap));
    }

    measure();
    const observer = new ResizeObserver(() => measure());
    observer.observe(grid);
    grid.querySelectorAll<HTMLElement>('.item-card[data-item-id]').forEach((element) => observer.observe(element));
    return () => {
      window.clearTimeout(retryTimer);
      observer.disconnect();
    };
  }, [autoFillGrid, filteredItems, display.gridGap, sorting]);

  useEffect(() => {
    function focusSelectedCard(itemId: string) {
      window.setTimeout(() => {
        // v162: 直接按属性值查询，不再把所有卡片都取出来再逐个比对。
        const target = document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(itemId)}"]`);
        target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }, 0);
    }

    function hasBlockingOverlay() {
      return Boolean(document.querySelector('.global-search-modal, .transfer-station-panel, .image-browser-panel, .floating-settings-panel, .modal-card, .edit-dialog, .menu-surface'));
    }

    async function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || document.body.dataset.uiDialogOpen === 'true') return;
      const target = event.target as HTMLElement | null;
      const isSearchFocused = document.activeElement === searchRef.current;
      if (isSearchFocused) {
        if (shortcutMatchesEvent(shortcuts.closeOverlay, event)) {
          event.preventDefault();
          setQuery('');
          searchRef.current?.blur();
        }
        return;
      }
      if (target?.closest('input, textarea, select, [contenteditable="true"]') || hasBlockingOverlay()) return;

      if (shortcutMatchesEvent(shortcuts.focusPageSearch, event)) {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }

      if (
        experience.typeToSearch
        && !event.ctrlKey
        && !event.metaKey
        && !event.altKey
        && event.key.length === 1
        && !/\s/.test(event.key)
      ) {
        event.preventDefault();
        setQuery((current) => `${current}${event.key}`);
        searchRef.current?.focus();
        return;
      }

      if (!experience.keyboardNavigation || event.ctrlKey || event.metaKey || event.altKey) return;
      if (shortcutMatchesEvent(shortcuts.launchSelectedItem, event)) {
        const selected = filteredItems.find((item) => selectedItemIdSet.has(item.id));
        if (!selected) return;
        event.preventDefault();
        try {
          await launchShortcutItem(selected, false);
        } catch (error) {
          console.error(error);
          void uiAlert(`启动失败：${String(error)}`);
        }
        return;
      }

      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      if (filteredItems.length === 0) return;
      event.preventDefault();
      const currentIndex = filteredItems.findIndex((item) => selectedItemIdSet.has(item.id));
      const nextIndex = nextKeyboardItemIndex(currentIndex, filteredItems.length, event.key);
      const nextItem = filteredItems[nextIndex];
      if (!nextItem) return;
      selectItem(nextItem.id, false);
      focusSelectedCard(nextItem.id);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [experience.keyboardNavigation, experience.typeToSearch, filteredItems, selectedItemIdSet, selectItem, shortcuts]);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (
      display.sortMode !== 'custom' ||
      query.trim() ||
      isAllDirectory ||
      isStartMenuDirectory ||
      isMappedDirectory ||
      !over ||
      active.id === over.id
    ) return;
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    reorderItems(activeDirectory.id, arrayMove(ids, oldIndex, newIndex));
  }

  // v227: 抓框边把整组项目搬到目标卡片的前 / 后 —— 成员在块内保持原相对顺序。
  function handleClusterDrop(cluster: ColorFrameCluster, targetId: string, before: boolean) {
    if (!clusterDragEnabled) return;
    const next = moveClusterBlock(ids, cluster.itemIds, targetId, before);
    if (next === ids) return;
    reorderItems(activeDirectory.id, next);
  }

  function renderGrid() {
    if (items.length === 0) {
      if (mirrorKind) {
        const label = isStartMenuDirectory ? '开始菜单' : '映射文件夹';
        // 映射子目录没选文件夹 / 读取失败时，提示「怎么办」而不是「没有项目」。
        const mappedHint = !mappedRoot
          ? '还没有选择要映射的文件夹：在左侧该子目录上右键 →「重新选择文件夹」'
          : mappedError
            ? `读取失败：${mappedError}`
            : '这个文件夹里还没有内容';
        return (
          <div className="empty-state">
            <Inbox size={38} />
            <div>{isStartMenuDirectory ? '开始菜单文件夹里还没有快捷方式' : '映射文件夹里还没有内容'}</div>
            {isMappedDirectory ? (
              <small>{mappedHint}</small>
            ) : experience.showEmptyGuide ? (
              <small>把应用、文件或文件夹拖到这里，就会在{label}里生成快捷方式</small>
            ) : null}
            <button
              type="button"
              className="btn-secondary btn-compact"
              onClick={() => void refreshMirror()}
              disabled={mirrorLoading || (isMappedDirectory && !mappedRoot)}
            >
              <RefreshCw size={13} /> {mirrorLoading ? '正在刷新…' : `刷新${label}`}
            </button>
          </div>
        );
      }
      return (
        <div className="empty-state">
          <Inbox size={38} />
          <div>{isAllDirectory ? '普通标签中还没有快捷项目' : '当前标签还没有项目'}</div>
          {experience.showEmptyGuide && (
            <small>
              {isAllDirectory
                ? '「全部」只集中显示普通标签，便签不会出现在这里'
                : '可拖入文件、文件夹、浏览器网页，或在空白处右键添加'}
            </small>
          )}
        </div>
      );
    }

    if (filteredItems.length === 0) {
      return (
        <div className="empty-state">
          <Search size={38} />
          <div>没有找到匹配项目</div>
          <small>可输入中文、完整拼音或首字母，例如 gz、wjj、llq</small>
        </div>
      );
    }

    // v286: 自动填充开启且坐标已经算好时，卡片改成绝对定位；否则照旧走 flex 排。
    const packedPositions = autoFillGrid ? packedLayout?.positions : undefined;
    const packedPositionStyle = (id: string): CSSProperties | undefined => {
      const position = packedPositions?.[id];
      return position ? { position: 'absolute', left: position.x, top: position.y } : undefined;
    };
    const gridClassName = autoFillGrid ? 'packed-grid' : '';
    const gridStyle = autoFillGrid && packedLayout
      ? ({ height: packedLayout.height } as CSSProperties)
      : undefined;

    const cards = filteredItems.map((item) => (
      <ItemCard
        key={item.id}
        item={item}
        selected={selectedItemIdSet.has(item.id)}
        display={display}
        behavior={behavior}
        transferStation={transferStation}
        frameColor={frameColors[item.id]}
        positionStyle={packedPositionStyle(item.id)}
        onContextMenu={onContextMenuItem}
      />
    ));

    // v156: 同色相邻项目的成组框，作为网格里的绝对定位子元素，不占网格单元、不吃点击。
    // v227: 框的边变成把手，抓住即可把整组一起搬到别处。
    const clusterFrames = showColorClusters ? (
      <ItemColorClusterFrames
        clusters={colorClusters}
        gridRef={gridRef}
        suppressed={sorting}
        dragEnabled={clusterDragEnabled}
        insertIndicatorRef={clusterIndicatorRef}
        onClusterDrop={handleClusterDrop}
        layoutKey={packedLayout}
        backfill={!autoFillGrid}
      />
    ) : null;

    if (isAllDirectory || mirrorKind) {
      return (
        <div ref={gridRef} className={`items-grid all-items-grid ${gridClassName}`} style={gridStyle}>
          {clusterFrames}
          {cards}
        </div>
      );
    }

    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={() => setSorting(true)}
        onDragCancel={() => setSorting(false)}
        onDragEnd={(event) => {
          setSorting(false);
          handleDragEnd(event);
        }}
      >
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          <div ref={gridRef} className={`items-grid ${gridClassName}`} style={gridStyle}>
            {clusterFrames}
            {cards}
            {/* v227: 整组拖动时的落点指示条（不占布局，位置由拖动运行时写入）。 */}
            <div ref={clusterIndicatorRef} className="item-cluster-insert-indicator" aria-hidden="true" />
          </div>
        </SortableContext>
      </DndContext>
    );
  }

  return (
    <>
      {items.length > 0 && (
        <div className={`content-toolbar ${multiSelectMode ? 'multi-select-toolbar' : ''}`} onMouseDown={(event) => event.stopPropagation()}>
          <Search size={15} />
          <input
            ref={searchRef}
            value={query}
            placeholder={globalSearchSettings.placeholder?.trim() || (experience.searchIncludesPath ? `搜索名称、拼音、路径或网址（${formatShortcut(shortcuts.focusPageSearch) || "未设置快捷键"}）` : `搜索项目名称 / 拼音 / 首字母（${formatShortcut(shortcuts.focusPageSearch) || "未设置快捷键"}）`)}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button className="toolbar-clear" onClick={() => setQuery('')} title="清除搜索">
              <X size={14} />
            </button>
          )}
          <span>{filteredItems.length}/{items.length}</span>
          {mirrorKind && (
            <button
              type="button"
              className="toolbar-clear"
              title={isStartMenuDirectory ? '重新扫描系统开始菜单文件夹' : `重新扫描 ${mappedRoot || '映射文件夹'}`}
              onClick={() => void refreshMirror()}
              disabled={mirrorLoading || (isMappedDirectory && !mappedRoot)}
            >
              <RefreshCw size={14} />
            </button>
          )}
          {multiSelectMode && (
            <button
              type="button"
              className="multi-select-finish"
              onClick={finishMultiSelect}
              title="完成多选并恢复项目原本的点击动作"
            >
              <CheckSquare size={13} />
              <strong>已选 {selectedItemIds.length}</strong>
              <em>完成</em>
            </button>
          )}
        </div>
      )}
      {renderGrid()}
    </>
  );
}

export function getContentAreaStyle(display: DisplaySettings, behavior: ReturnType<typeof useAppStore.getState>['behavior']) {
  // v154: 卡片宽度同时受「每行字数」约束，否则 .item-label 的 max-width 会被卡片内容宽夹住。
  const cardWidth = getEffectiveCardWidth(display);
  const minHeight = getEffectiveCardMinHeight(display);
  return {
    '--item-card-width': `${cardWidth}px`,
    '--item-icon-size': `${display.iconSize}px`,
    '--item-icon-img-size': `${Math.max(28, display.iconSize - 6)}px`,
    '--item-card-min-height': `${minHeight}px`,
    '--items-gap': `${display.gridGap}px`,
    '--item-drag-bg': behavior.itemDragBackgroundColor || 'var(--accent)',
    '--item-drag-glow': behavior.itemDragGlowColor || 'var(--accent)',
    '--item-drag-glow-brightness': String(behavior.itemDragGlowBrightness ?? 0.72),
  } as CSSProperties;
}
