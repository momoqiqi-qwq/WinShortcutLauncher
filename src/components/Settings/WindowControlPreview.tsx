import { useMemo, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowDownAZ,
  Archive,
  Files,
  Images,
  Inbox,
  Minus,
  Pin,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  UsersRound,
  X,
} from 'lucide-react';
import type { DisplaySettings, WindowControlId } from '../../types';
import { WINDOW_CONTROL_ENTRIES, resolveWindowControlOrder } from '../../lib/windowControls';

/** 预览里的图标与顶栏 actionMap 一一对应（16px 也照抄），否则「预览」和真界面会长得不一样。 */
const PREVIEW_ICONS: Record<WindowControlId, ReactNode> = {
  search: <Search size={16} />,
  transfer: <Archive size={16} />,
  linkDrop: <Inbox size={16} />,
  image: <Images size={16} />,
  profiles: <Files size={16} />,
  multiAccount: <UsersRound size={16} />,
  sortGroups: <ArrowDownAZ size={16} />,
  add: <Plus size={16} />,
  settingsQuick: <SlidersHorizontal size={16} />,
  settings: <Settings size={16} />,
  pin: <Pin size={16} />,
  minimize: <Minus size={16} />,
  close: <X size={16} />,
};

const PREVIEW_LABELS: Record<string, string> = Object.fromEntries(
  WINDOW_CONTROL_ENTRIES.map((entry) => [entry.id, entry.label])
);

/**
 * V264：「右上角功能按钮」上方的实时预览。
 *
 * 以前这里是 9 个写死的字符（⌕ ⇅ ▤ A-Z ＋ ⚙ 📌 － ×），下面开关怎么点它都不变，
 * 而且真实按钮有 13 个、还能拖动排序 —— 预览应该是顶栏的镜子，不是另一张图。
 *
 * 现在的做法：
 * - 顺序读 windowControlOrder（与顶栏同一个 resolveWindowControlOrder）；
 * - 关掉的按钮**不卸载**，只把 data-visible 置 false，让 CSS 把它收成 0 宽 0 高 +
 *   淡出 + 缩到 0.3 —— 这样它旁边那些按钮会平滑地挤过来，而不是整排瞬间重排；
 * - 按钮外观（圆 / 方 / 横条 / 四宫格）与大小、间距仍然由 --window-control-size /
 *   --window-control-gap 驱动，滑块一动预览也跟着动。
 */
export function WindowControlPreview({ display }: { display: DisplaySettings }) {
  const order = useMemo(() => resolveWindowControlOrder(display.windowControlOrder), [display.windowControlOrder]);
  const hidden = useMemo(() => new Set(display.windowControlHidden ?? []), [display.windowControlHidden]);
  const style = {
    '--window-control-size': `${display.windowControlSize ?? 34}px`,
    '--window-control-gap': `${display.windowControlGap ?? 8}px`,
  } as CSSProperties;
  const visibleCount = order.length - order.filter((id) => hidden.has(id)).length;

  return (
    <div
      className={`window-control-preview window-control-preview-${display.windowControlStyle ?? 'round'}`}
      style={style}
      data-visible-count={visibleCount}
      data-total-count={order.length}
    >
      {order.map((id) => {
        const visible = !hidden.has(id);
        return (
          <span
            key={id}
            className="window-control-preview-item"
            data-window-control-id={id}
            data-visible={visible ? 'true' : 'false'}
            aria-hidden={visible ? undefined : 'true'}
            title={visible ? PREVIEW_LABELS[id] : `${PREVIEW_LABELS[id]}（已关闭）`}
          >
            {PREVIEW_ICONS[id]}
          </span>
        );
      })}
    </div>
  );
}
