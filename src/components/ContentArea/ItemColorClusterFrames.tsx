import type { RefObject } from 'react';
import { ColorClusterFrames } from '../ColorClusterFrames';
import type { ColorFrameCluster } from '../../lib/colorFrames';

/**
 * v156: 同色相邻项目成组框（内容区项目卡片专用）。
 *
 * v166 起实现搬到通用的 `ColorClusterFrames`（左侧子目录也要同一套画法），这里只固定内容区的参数：
 * 项目卡片 `.item-card[data-item-id]`、外扩 5px、网格不是滚动容器所以不夹边。
 *
 * v227: 内容区的框可以抓着边把整组一起拖动（左侧子目录不开），
 * 落点指示条由 `ShortcutGrid` 渲染在网格里，通过 ref 传进来。
 */

interface ItemColorClusterFramesProps {
  clusters: ColorFrameCluster[];
  /** 内容区网格容器；框用它的 offsetLeft/offsetTop 定位。 */
  gridRef: { current: HTMLDivElement | null };
  /** 排序拖动中淡出，避免框停在旧位置。 */
  suppressed: boolean;
  /** 允许抓框边拖动整组（排序模式不对 / 有搜索词时为 false）。 */
  dragEnabled?: boolean;
  insertIndicatorRef?: RefObject<HTMLDivElement | null>;
  onClusterDrop?: (cluster: ColorFrameCluster, targetId: string, before: boolean) => void;
  onClusterDragChange?: (clusterId: string | null) => void;
  /**
   * v286: 组内补位（把同色组里的小卡片塞回本行的洞里）。
   * 开了「自动填充空位」就整体重排了，这里必须关掉，否则两套定位会互相覆盖。
   */
  backfill?: boolean;
  layoutKey?: unknown;
}

export function ItemColorClusterFrames({
  clusters,
  gridRef,
  suppressed,
  dragEnabled = false,
  insertIndicatorRef,
  onClusterDrop,
  onClusterDragChange,
  backfill = true,
  layoutKey,
}: ItemColorClusterFramesProps) {
  return (
    <ColorClusterFrames
      backfill={backfill}
      layoutKey={layoutKey}
      clusters={clusters}
      containerRef={gridRef}
      itemSelector=".item-card[data-item-id]"
      dataKey="itemId"
      className="item-color-clusters"
      segmentClassName="item-color-cluster-segment"
      pad={5}
      suppressed={suppressed}
      dragEnabled={dragEnabled}
      insertIndicatorRef={insertIndicatorRef}
      onClusterDrop={onClusterDrop}
      onClusterDragChange={onClusterDragChange}
    />
  );
}
