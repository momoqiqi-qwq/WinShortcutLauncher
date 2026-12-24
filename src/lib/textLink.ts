import { safeRichTextLink } from './richText';

/**
 * v290: 文本框卡片里的链接 —— Ctrl（或 Cmd）+ 左键点中 <a href> 时直接打开，
 * 其余点击仍然归卡片（单击复制正文、双击进入改字）。
 */

interface ClosestAnchor {
  closest(selector: string): { getAttribute(name: string): string | null } | null;
}

interface LinkGestureEvent {
  target: unknown;
  button?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

/** 取事件目标所在的 <a href>，只放行 http / https；mailto 等其它协议不走这条打开路径。 */
export function findOpenableTextLink(target: unknown): string | null {
  const element = target as Partial<ClosestAnchor> | null | undefined;
  if (!element || typeof element.closest !== 'function') return null;
  const anchor = element.closest('a[href]');
  if (!anchor) return null;
  const href = safeRichTextLink(anchor.getAttribute('href') ?? '');
  if (!href) return null;
  try {
    const url = new URL(href);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** 只有 Ctrl / Cmd + 左键（不带 Alt / Shift）命中链接才算「打开链接」手势。 */
export function shouldOpenTextLink(event: LinkGestureEvent): string | null {
  if (event.button !== 0 || !(event.ctrlKey || event.metaKey)) return null;
  if (event.altKey || event.shiftKey) return null;
  return findOpenableTextLink(event.target);
}
