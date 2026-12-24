import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  clampClusterSegmentsToWidth,
  mergeColumnClusterSegments,
  moveClusterBlock,
  resolveClusterDropTarget,
  type ColorClusterSegmentRect,
  type ColorFrameCluster,
} from '../lib/colorFrames';
import { observeClusterLayout } from '../lib/observeClusterLayout';
import { applyClusterBackfill, clearClusterBackfill } from '../lib/applyClusterBackfill';

/**
 * v166: 通用的「同色相邻成组框」。
 *
 * 原本只服务于内容区的项目卡片（v156 `ItemColorClusterFrames`），左侧子目录也要同一套画法，
 * 于是把它抽成这个与具体元素无关的组件：给什么选择器、读哪个 data id、用哪套 class 都由调用方决定。
 *
 * 画法（与 v138「同色相邻父目录」成组框一致）：量出同组元素覆盖的区域，在上面盖一个描边 + 发光的框。
 * 框本身 `pointer-events: none`，点击、右键、拖动全部照旧穿透到下面的元素；
 * 换行（布局挤到下一行）时按行拆成多段矩形，一组跨行也能分别框住。
 *
 * v259: 单列布局（左侧子目录默认 1 列）里「一行 = 一个成员」，逐行拆段会让每个成员各自被圈一圈，
 * 变成「每个都套两层框」。所以同一列里纵向叠着的段会并成一个覆盖整组的大框（`mergeColumnClusterSegments`），
 * 每个成员只剩自己那一层彩色框，外面只有一个大框把它们框在一起。
 *
 * v227: 传 `dragEnabled` 后，框的四条边各有一条细把手，抓住任意一条边即可把**整组**元素
 * 作为一个块拖到别的位置（成员一起位移、落点画插入指示条），松手后由 `onClusterDrop` 决定新顺序。
 */

type ClusterSegmentRect = ColorClusterSegmentRect;

export interface ColorClusterFramesProps {
  backfill?: boolean;
  clusters: ColorFrameCluster[];
  /** 定位父级（必须 `position: relative`）；框用子元素的 offsetLeft/offsetTop 定位。 */
  containerRef: RefObject<HTMLElement | null>;
  /** 参与成组的元素选择器，例如 `.item-card[data-item-id]`。 */
  itemSelector: string;
  /** 从哪个 data 属性读 id（camelCase，例如 `itemId` 对应 `data-item-id`）。 */
  dataKey: string;
  /** 覆盖层根 class。 */
  className: string;
  /** 每一段框的 class。 */
  segmentClassName: string;
  /** 框比元素外扩的像素，让描边落进元素之间的缝隙；默认 5。 */
  pad?: number;
  /**
   * 把框夹在容器可视区内（默认 false）。
   * 容器自己是滚动容器时（子目录侧栏 `.sidebar-tabs` 是 `overflow: auto`）必须开，
   * 否则左上第一条框会因为负偏移被裁掉一半。
   */
  clampInside?: boolean;
  /** 排序拖动中淡出，避免框停在旧位置。 */
  suppressed?: boolean;
  /**
   * v286: 外部布局变化信号（自动填充重摆后会传入新的对象）。
   * 卡片位置变了但 `clusters` 没变时，靠它触发重新量测，否则框会停在旧坐标上。
   */
  layoutKey?: unknown;
  /** v227: 允许抓框边把整组一起拖动（默认关闭）。 */
  dragEnabled?: boolean;
  /** v227: 落点指示条，由调用方渲染在同一个定位父级里。 */
  insertIndicatorRef?: RefObject<HTMLDivElement | null>;
  /** v227: 松手时把整组插到 `targetId` 的前面 / 后面。 */
  onClusterDrop?: (cluster: ColorFrameCluster, targetId: string, before: boolean) => void;
  /** v227: 拖动开始 / 结束回调（null 表示结束）。 */
  onClusterDragChange?: (clusterId: string | null) => void;
}

interface ClusterDragRuntime {
  startX: number;
  startY: number;
  clientX: number;
  clientY: number;
  zoom: number;
  activated: boolean;
  frame: number;
  offsetX: number;
  offsetY: number;
  target: { id: string; before: boolean } | null;
  members: HTMLElement[];
  handle: HTMLDivElement;
  root: HTMLDivElement;
  indicator: HTMLDivElement | null;
  onMove: (event: globalThis.PointerEvent) => void;
  onUp: (event: globalThis.PointerEvent) => void;
  onCancel: (event: globalThis.PointerEvent) => void;
  onKey: (event: KeyboardEvent) => void;
  finish: (commit: boolean) => void;
}

/** 指针移动超过该距离才真正开始拖动，避免点一下框边就误触发整组位移。 */
const CLUSTER_DRAG_THRESHOLD = 6;

export function ColorClusterFrames({
  backfill = false,
  clusters,
  containerRef,
  itemSelector,
  dataKey,
  className,
  segmentClassName,
  pad = 5,
  clampInside = false,
  suppressed = false,
  layoutKey,
  dragEnabled = false,
  insertIndicatorRef,
  onClusterDrop,
  onClusterDragChange,
}: ColorClusterFramesProps) {
  const [segments, setSegments] = useState<Record<string, ClusterSegmentRect[]>>({});

  // 子组件的 layout effect 运行时，父容器 ref 可能还未绑定。
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;

    function measure() {
      if (node!.classList.contains('cluster-sorting')) return;
      if (!clusters.length) {
        setSegments((current) => (Object.keys(current).length ? {} : current));
        return;
      }
      const elementById = new Map<string, HTMLElement>();
      node!.querySelectorAll<HTMLElement>(itemSelector).forEach((element) => {
        const id = element.dataset[dataKey];
        if (id) elementById.set(id, element);
      });
      if (backfill) {
        applyClusterBackfill(node!, elementById, clusters);
      } else {
        // v286: 关掉补位（例如开了「自动填充空位」）时，把上次补位留下的 left/top 和标记清干净，
        // 否则卡片会带着旧的绝对坐标停在原地，和新的坐标打架。
        node!.querySelectorAll<HTMLElement>('[data-backfilled]').forEach(clearClusterBackfill);
      }

      // 外扩 pad 后夹进容器：只夹左上（右上/下溢出属于滚动内容，裁掉才是对的）。
      const frameRect = (element: HTMLElement): ClusterSegmentRect => {
        const left = clampInside ? Math.max(0, element.offsetLeft - pad) : element.offsetLeft - pad;
        const top = clampInside ? Math.max(0, element.offsetTop - pad) : element.offsetTop - pad;
        return {
          left,
          top,
          width: element.offsetLeft + element.offsetWidth + pad - left,
          height: element.offsetTop + element.offsetHeight + pad - top,
        };
      };

      // v260: 容器不横向滚动时，条目本来就顶到 padding box 右缘，再外扩 pad 就有 `pad - padding-right`
      // 那段跑到可视区外，被 `overflow` 裁掉 —— 单列并成一个大框后，右边看着就是「没有边」。
      // 这种情况下把右边界收紧到可视宽度；真的能横向滚动的容器不夹，免得框和元素错位。
      const horizontalOverflow = node!.scrollWidth > node!.clientWidth + 1;

      const next: Record<string, ClusterSegmentRect[]> = {};
      for (const cluster of clusters) {
        // 按 offsetTop 分行：同一组的元素被挤到下一行时，会拆成两条独立的框段。
        const rows = new Map<number, ClusterSegmentRect>();
        for (const clusterItemId of cluster.itemIds) {
          const element = elementById.get(clusterItemId);
          // A backfilled card is already enclosed by its host row's frame.
          if (!element || (backfill && element.hasAttribute('data-backfilled'))) continue;
          const rect = frameRect(element);
          const row = rows.get(element.offsetTop);
          if (!row) {
            rows.set(element.offsetTop, rect);
            continue;
          }
          const right = Math.max(row.left + row.width, rect.left + rect.width);
          const bottom = Math.max(row.top + row.height, rect.top + rect.height);
          row.left = Math.min(row.left, rect.left);
          row.top = Math.min(row.top, rect.top);
          row.width = right - row.left;
          row.height = bottom - row.top;
        }
        // v259: 同一列纵向叠着的段并成一个框，别让单列布局里每个成员各套一圈。
        const merged = mergeColumnClusterSegments(Array.from(rows.values()));
        next[cluster.id] = horizontalOverflow
          ? merged
          : clampClusterSegmentsToWidth(merged, node!.clientWidth);
      }
      setSegments((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    }

    const stop = observeClusterLayout(node, itemSelector, measure);
    return () => {
      stop();
      if (backfill) node.querySelectorAll<HTMLElement>('[data-backfilled]').forEach(clearClusterBackfill);
    };
  }, [clusters, containerRef, itemSelector, dataKey, pad, clampInside, suppressed, backfill, layoutKey]);

  const frames = clusters
    .map((cluster) => ({ cluster, segments: segments[cluster.id] ?? [] }))
    .filter((frame) => frame.segments.length > 0);
  if (!frames.length) return null;

  return (
    <div className={`${className} ${suppressed ? 'suppressed' : ''}`} aria-hidden="true">
      {frames.map(({ cluster, segments: clusterSegments }) => (
        <ClusterFrame
          key={cluster.id}
          cluster={cluster}
          segments={clusterSegments}
          segmentClassName={segmentClassName}
          dragEnabled={dragEnabled}
          containerRef={containerRef}
          itemSelector={itemSelector}
          dataKey={dataKey}
          insertIndicatorRef={insertIndicatorRef}
          onClusterDrop={onClusterDrop}
          onClusterDragChange={onClusterDragChange}
        />
      ))}
    </div>
  );
}

/** 一组框（可能跨多行、拆成多段）—— 一个实例持有一条拖动运行时。 */
function ClusterFrame({
  cluster,
  segments,
  segmentClassName,
  dragEnabled,
  containerRef,
  itemSelector,
  dataKey,
  insertIndicatorRef,
  onClusterDrop,
  onClusterDragChange,
}: {
  cluster: ColorFrameCluster;
  segments: ClusterSegmentRect[];
  segmentClassName: string;
  dragEnabled: boolean;
  containerRef: RefObject<HTMLElement | null>;
  itemSelector: string;
  dataKey: string;
  insertIndicatorRef?: RefObject<HTMLDivElement | null>;
  onClusterDrop?: (cluster: ColorFrameCluster, targetId: string, before: boolean) => void;
  onClusterDragChange?: (clusterId: string | null) => void;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<ClusterDragRuntime | null>(null);

  // 卸载兜底：清掉内联 transform 和全局监听，避免残留。
  useEffect(() => () => dragRef.current?.finish(false), []);

  function beginTracking(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragEnabled || event.button !== 0 || dragRef.current) return;
    const rootCandidate = rootRef.current;
    const container = containerRef.current;
    if (!rootCandidate || !container) return;
    // 单独取一个非空常量，闭包里才能保住类型收窄。
    const rootNode = rootCandidate;
    event.stopPropagation();
    event.preventDefault();

    const handle = event.currentTarget;
    const memberIds = new Set(cluster.itemIds);
    const items = Array.from(container.querySelectorAll<HTMLElement>(itemSelector));
    const members = items.filter((element) => memberIds.has(element.dataset[dataKey] ?? ''));
    const ids = items.map((element) => element.dataset[dataKey] as string);
    const originalStyles = items.map((element) => ({
      element,
      order: element.style.order,
      transform: element.style.transform,
      willChange: element.style.willChange,
    }));
    const rects = items.map((element) => ({
      id: element.dataset[dataKey] as string,
      left: element.offsetLeft,
      top: element.offsetTop,
      width: element.offsetWidth,
      height: element.offsetHeight,
    }));
    const originalRects = new Map(rects.map((rect) => [rect.id, rect]));
    const originalBounds = container.getBoundingClientRect();
    const indicator = insertIndicatorRef?.current ?? null;
    // .app-main-layer 上的 UI 缩放（zoom）会让视觉像素和布局像素差一个系数，位移要除回去。
    const zoom = rootNode.offsetWidth ? rootNode.getBoundingClientRect().width / rootNode.offsetWidth : 1;

    function activate() {
      state.activated = true;
      container!.classList.add('cluster-sorting');
      rootNode.classList.add('dragging');
      setDragging(true);
      onClusterDragChange?.(cluster.id);
      for (const member of members) {
        member.classList.add('cluster-drag-member');
        member.style.willChange = 'transform';
      }
      if (indicator) {
        indicator.style.setProperty('--cluster-indicator-color', cluster.color);
        indicator.classList.add('visible');
      }
    }

    function updateIndicator() {
      const bounds = container!.getBoundingClientRect();
      const inside = state.clientX >= bounds.left && state.clientX <= bounds.left + originalBounds.width
        && state.clientY >= bounds.top && state.clientY <= bounds.top + originalBounds.height;
      state.target = inside ? resolveClusterDropTarget(
        rects, cluster.itemIds,
        (state.clientX - bounds.left) / zoom,
        (state.clientY - bounds.top) / zoom,
      ) : null;
      const next = state.target
        ? moveClusterBlock(ids, cluster.itemIds, state.target.id, state.target.before)
        : ids;
      const order = new Map(next.map((id, index) => [id, index]));
      for (const item of items) item.style.order = String(order.get(item.dataset[dataKey] as string));
      // flex 负责可变尺寸卡片的补位；成员抵消布局位移后继续跟手。
      for (const member of members) {
        const origin = originalRects.get(member.dataset[dataKey] as string)!;
        member.style.transform = `translate(${origin.left + state.offsetX - member.offsetLeft}px, ${origin.top + state.offsetY - member.offsetTop}px)`;
      }
      if (!indicator) return;
      const first = members[0];
      if (!state.target || !first) {
        indicator.classList.remove('visible');
        return;
      }
      indicator.style.left = `${first.offsetLeft - 6}px`;
      indicator.style.top = `${first.offsetTop - 2}px`;
      indicator.style.height = `${first.offsetHeight + 4}px`;
      indicator.classList.add('visible');
    }

    function applyFrame() {
      state.frame = 0;
      const dx = state.offsetX;
      const dy = state.offsetY;
      rootNode.style.transform = `translate(${dx}px, ${dy}px)`;
      updateIndicator();
    }

    function finish(commit: boolean) {
      if (dragRef.current !== state) return;
      dragRef.current = null;
      if (state.frame) window.cancelAnimationFrame(state.frame);
      handle.removeEventListener('pointermove', state.onMove);
      handle.removeEventListener('pointerup', state.onUp);
      handle.removeEventListener('pointercancel', state.onCancel);
      handle.removeEventListener('lostpointercapture', state.onCancel);
      window.removeEventListener('keydown', state.onKey, true);
      if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
      for (const saved of originalStyles) {
        saved.element.classList.remove('cluster-drag-member');
        saved.element.style.order = saved.order;
        saved.element.style.willChange = saved.willChange;
        saved.element.style.transform = saved.transform;
      }
      container!.classList.remove('cluster-sorting');
      rootNode.style.transform = '';
      indicator?.classList.remove('visible');
      setDragging(false);
      onClusterDragChange?.(null);
      if (commit && state.activated && state.target) {
        onClusterDrop?.(cluster, state.target.id, state.target.before);
      }
    }

    function onMove(nativeEvent: globalThis.PointerEvent) {
      if (!state.activated && Math.hypot(nativeEvent.clientX - state.startX, nativeEvent.clientY - state.startY) < CLUSTER_DRAG_THRESHOLD) return;
      if (!state.activated) activate();
      state.clientX = nativeEvent.clientX;
      state.clientY = nativeEvent.clientY;
      state.offsetX = (nativeEvent.clientX - state.startX) / state.zoom;
      state.offsetY = (nativeEvent.clientY - state.startY) / state.zoom;
      if (!state.frame) state.frame = window.requestAnimationFrame(applyFrame);
    }

    const state: ClusterDragRuntime = {
      startX: event.clientX,
      startY: event.clientY,
      clientX: event.clientX,
      clientY: event.clientY,
      zoom,
      activated: false,
      frame: 0,
      offsetX: 0,
      offsetY: 0,
      target: null,
      members,
      handle,
      root: rootNode,
      indicator,
      onMove,
      onUp: (nativeEvent) => {
        if (state.activated) {
          state.clientX = nativeEvent.clientX;
          state.clientY = nativeEvent.clientY;
          updateIndicator();
        }
        finish(true);
      },
      onCancel: () => finish(false),
      onKey: (nativeEvent) => {
        if (nativeEvent.key === 'Escape') finish(false);
      },
      finish,
    };
    dragRef.current = state;

    handle.setPointerCapture(event.pointerId);
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', state.onUp);
    handle.addEventListener('pointercancel', state.onCancel);
    handle.addEventListener('lostpointercapture', state.onCancel);
    window.addEventListener('keydown', state.onKey, true);
  }

  return (
    <div
      ref={rootRef}
      className={`item-color-cluster ${dragging ? 'dragging' : ''}`}
      aria-hidden="true"
    >
      {segments.map((segment) => (
        <div
          key={`${segment.top}-${segment.left}`}
          className={segmentClassName}
          style={{
            left: segment.left,
            top: segment.top,
            width: segment.width,
            height: segment.height,
            '--cluster-accent': cluster.color,
          } as CSSProperties}
        >
          {dragEnabled && (
            <>
              <div className="item-color-cluster-handle edge-n" title="拖动整组移动这些同色项目" onPointerDown={beginTracking} />
              <div className="item-color-cluster-handle edge-s" title="拖动整组移动这些同色项目" onPointerDown={beginTracking} />
              <div className="item-color-cluster-handle edge-w" title="拖动整组移动这些同色项目" onPointerDown={beginTracking} />
              <div className="item-color-cluster-handle edge-e" title="拖动整组移动这些同色项目" onPointerDown={beginTracking} />
            </>
          )}
        </div>
      ))}
    </div>
  );
}
