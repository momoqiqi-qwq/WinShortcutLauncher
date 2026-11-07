/**
 * v215: 「图标」框直接接收拖入的文件。
 *
 * 外部文件拖进窗口时有三条链路会各自报到（Windows OLE 原生桥、Tauri webview 事件、
 * 网页 HTML5 拖放），它们最后都汇到 useWebsiteDropController。这里只放一张极小的
 * 登记表：编辑对话框把图标框挂上，落点命中就由它消费掉，控制器不再当成「拖入建项目」。
 */

export type IconDropPoint = { x: number; y: number };

export interface IconDropRequest {
  paths: string[];
  /** 已换算成 CSS 像素的落点；拿不到坐标时为 null。 */
  point: IconDropPoint | null;
}

/** 能当图标直接读的图片格式（与 read_icon_as_data_url 支持的一致）。 */
const ICON_IMAGE_RE = /\.(png|apng|jpe?g|jfif|webp|gif|svg|ico|bmp|avif)$/i;
/** 程序与快捷方式：改走系统图标提取。 */
const ICON_PROGRAM_RE = /\.(exe|lnk|dll|cpl|msc)$/i;

export function isIconImagePath(value: string) {
  return ICON_IMAGE_RE.test(value.trim());
}

export function isIconSourcePath(value: string) {
  const trimmed = value.trim();
  return ICON_IMAGE_RE.test(trimmed) || ICON_PROGRAM_RE.test(trimmed);
}

/** 一次拖进多个文件时：优先第一张图片，其次第一个能当图标的文件。 */
export function pickIconDropPath(paths: string[]) {
  const cleaned = (paths || []).map((path) => path.trim()).filter(Boolean);
  return cleaned.find(isIconImagePath) ?? cleaned.find(isIconSourcePath) ?? null;
}

/** Windows OLE / Tauri 给的是物理像素，命中测试用的是 CSS 像素。 */
export function toCssPoint(x?: number | null, y?: number | null): IconDropPoint | null {
  if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return null;
  const dpr = typeof window === 'undefined' ? 1 : Math.max(1, window.devicePixelRatio || 1);
  return { x: Number(x) / dpr, y: Number(y) / dpr };
}

export function pointInsideElement(element: Element | null | undefined, point: IconDropPoint | null) {
  if (!element || !point) return false;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  return point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
}

/** 拖拽悬停：坐标来自原生桥（物理像素），直接对着元素做命中测试。 */
export function isDragPointInside(element: Element | null | undefined, x?: number | null, y?: number | null) {
  return pointInsideElement(element, toCssPoint(x, y));
}

/** 拖入的内容必须是磁盘上的真实路径（HTML5 拖放常常只给一个文件名）。 */
export function isAbsoluteFilePath(value: string) {
  return /^[a-zA-Z]:[\\/]/.test(value) || value.startsWith('\\\\');
}

export function iconDropDisplayName(path: string) {
  const trimmed = path.trim();
  const index = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'));
  return index >= 0 ? trimmed.slice(index + 1) : trimmed;
}

/** 图标框的类名：拖拽控制器靠它判断「这次拖进来的是不是图标」。 */
export const ICON_DROP_ZONE_CLASS = 'icon-drop-field';

export function isIconDropZoneElement(target: EventTarget | null | undefined) {
  return target instanceof Element && Boolean(target.closest(`.${ICON_DROP_ZONE_CLASS}`));
}

/** 原生拖拽给的是物理坐标，命中测试前先换算成 CSS 像素。 */
export function isIconDropZoneAt(x?: number | null, y?: number | null) {
  if (typeof document === 'undefined') return false;
  const point = toCssPoint(x, y);
  if (!point) return false;
  return isIconDropZoneElement(document.elementFromPoint(point.x, point.y));
}

type IconDropHandler = (request: IconDropRequest) => boolean;

const handlers = new Set<IconDropHandler>();
let lastConsumed: { signature: string; at: number } | null = null;
/** 同一次拖拽可能被多条链路各报一遍，同一落点同一批文件只处理一次。 */
const DEDUPE_WINDOW_MS = 600;

export function registerIconDropHandler(handler: IconDropHandler) {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

/**
 * 把一次落在窗口里的文件交给图标框。
 * 返回 true = 已由图标框吃掉，调用方不要再当成「拖入建项目」。
 */
export function consumeIconDrop(request: IconDropRequest) {
  if (handlers.size === 0) return false;
  if (!request.point) return false;
  const paths = (request.paths || []).filter(Boolean);
  if (paths.length === 0) return false;

  const signature = `${Math.round(request.point.x)},${Math.round(request.point.y)}|${paths.join('|')}`;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (lastConsumed && lastConsumed.signature === signature && now - lastConsumed.at < DEDUPE_WINDOW_MS) {
    return true;
  }

  for (const handler of Array.from(handlers)) {
    let consumed = false;
    try {
      consumed = handler({ paths, point: request.point });
    } catch {
      consumed = false;
    }
    if (consumed) {
      lastConsumed = { signature, at: now };
      return true;
    }
  }
  return false;
}
