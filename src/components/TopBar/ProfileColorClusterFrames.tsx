import { useEffect, useState, type CSSProperties, type RefObject } from 'react';
import type { ColorFrameCluster } from '../../lib/colorFrames';
import { observeClusterLayout } from '../../lib/observeClusterLayout';

/**
 * v189: 「配置文件」列表里的同色相邻成组框。
 *
 * 与 `ColorClusterFrames`（项目卡片 / 左侧子目录）同一套观感，但布局是**竖排一列**：
 * 通用组件按 `offsetTop` 分行拆段，竖排时每一行都会变成独立的一小段框，两个相邻配置
 * 会显出上下两道接缝。这里改成「一组只画一个矩形」，量出整组覆盖的包围盒即可。
 *
 * 框 `pointer-events: none`，不吃点击、不吃右键、也不挡拖动排序；
 * 列表本身是滚动容器时框跟着内容一起滚（绝对定位在容器内，坐标用 offsetTop/offsetLeft）。
 */
export function ProfileColorClusterFrames({
  clusters,
  containerRef,
  suppressed = false,
}: {
  clusters: ColorFrameCluster[];
  /** 定位父级，必须 `position: relative`（`.config-profiles-list`）。 */
  containerRef: RefObject<HTMLElement | null>;
  /** 拖动排序中淡出，避免框停在旧位置。 */
  suppressed?: boolean;
}) {
  const [rects, setRects] = useState<Record<string, { left: number; top: number; width: number; height: number }>>({});

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const pad = 3;

    function measure() {
      if (!clusters.length) {
        setRects((current) => (Object.keys(current).length ? {} : current));
        return;
      }
      const elementById = new Map<string, HTMLElement>();
      node!.querySelectorAll<HTMLElement>('.config-profile-row[data-profile-id]').forEach((element) => {
        const id = element.dataset.profileId;
        if (id) elementById.set(id, element);
      });

      const next: Record<string, { left: number; top: number; width: number; height: number }> = {};
      for (const cluster of clusters) {
        let left = Number.POSITIVE_INFINITY;
        let top = Number.POSITIVE_INFINITY;
        let right = Number.NEGATIVE_INFINITY;
        let bottom = Number.NEGATIVE_INFINITY;
        for (const id of cluster.itemIds) {
          const element = elementById.get(id);
          if (!element) continue;
          left = Math.min(left, element.offsetLeft);
          top = Math.min(top, element.offsetTop);
          right = Math.max(right, element.offsetLeft + element.offsetWidth);
          bottom = Math.max(bottom, element.offsetTop + element.offsetHeight);
        }
        if (!Number.isFinite(left)) continue;
        // 夹进容器左侧：列表左内边距只有 1–2px，外扩后别让描边被裁掉。
        const frameLeft = Math.max(0, left - pad);
        const frameTop = Math.max(0, top - pad);
        next[cluster.id] = {
          left: frameLeft,
          top: frameTop,
          width: right + pad - frameLeft,
          height: bottom + pad - frameTop,
        };
      }
      setRects((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    }

    return observeClusterLayout(node, '.config-profile-row', measure);
  }, [clusters, containerRef, suppressed]);

  const entries = clusters.flatMap((cluster) => (rects[cluster.id] ? [{ cluster, rect: rects[cluster.id] }] : []));
  if (!entries.length) return null;

  return (
    <div className={`config-profile-clusters ${suppressed ? 'suppressed' : ''}`} aria-hidden="true">
      {entries.map(({ cluster, rect }) => (
        <div
          key={cluster.id}
          className="config-profile-cluster-segment"
          style={{
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
            '--cluster-accent': cluster.color,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}
