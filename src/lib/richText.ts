import {
  ALLOWED_STYLE_PROPERTIES as allowedStyles,
  parseStyleRules,
  safeStyleValue,
  stripVerticalFontAliases,
} from './richTextCss';

export interface RichTextValue {
  text: string;
  html?: string;
}

export const MAX_RICH_TEXT_LENGTH = 20000;
const MAX_HTML_LENGTH = 400000;
const allowedTags = new Set('p div span br strong b em i u s strike del sub sup h1 h2 h3 h4 h5 h6 ul ol li a blockquote pre code hr table thead tbody tfoot tr th td caption colgroup col font'.split(' '));
const droppedTags = new Set('script style iframe object embed svg math video audio source link meta base input button textarea select template noscript'.split(' '));
const sanitizedCache = new Map<string, string>();
const flagPair = /^[\u{1f1e6}-\u{1f1ff}]{2}$/u;

function preferBundledFlags(target: HTMLElement) {
  // Inline fonts (including legacy <font face>) outrank the editor's stylesheet.
  // Keep their order for all non-flag characters; avoid growing the list on each save.
  const family = target.style.fontFamily;
  if (!family || /^(?:["']?Yue Flag Emoji["']?\s*(?:,|$)|(?:inherit|initial|unset|revert|revert-layer)$)/i.test(family)) return;
  target.style.fontFamily = '"Yue Flag Emoji", ' + family;
}

export function safeRichTextLink(value: string): string | undefined {
  try {
    const url = new URL(value);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

// v247: 粘贴来源里的特殊字体大多写在 <style> 的类规则里（Word 的 .MsoNormal、网页的 .c1、
// Excel 的 td.xl65），只抄内联样式会把字体整段丢掉。先把白名单声明内联到元素上，再逐节点拷贝。
function inlineStyleSheets(doc: Document) {
  const body = doc.body;
  if (!body) return;
  const sheets = doc.querySelectorAll('style');
  if (sheets.length === 0) return;
  for (let index = 0; index < sheets.length; index += 1) {
    const text = sheets[index]?.textContent ?? '';
    if (!text.trim()) continue;
    for (const rule of parseStyleRules(text)) {
      for (const selector of rule.selectors) {
        let targets: NodeListOf<Element>;
        try {
          targets = body.querySelectorAll(selector);
        } catch {
          continue;
        }
        const limit = Math.min(targets.length, 2000);
        for (let hit = 0; hit < limit; hit += 1) {
          const style = (targets[hit] as HTMLElement | undefined)?.style;
          if (!style) continue;
          for (const [property, value] of rule.declarations) {
            if (!style.getPropertyValue(property)) style.setProperty(property, value);
          }
        }
      }
    }
  }
}

function carriesAllowedStyle(source: HTMLElement): boolean {
  for (const property of allowedStyles) {
    if (source.style.getPropertyValue(property)) return true;
  }
  return false;
}

/** 只复制文字排版，不把来源页面的行为和资源带进启动器。 */
export function sanitizeRichText(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value || value.length > MAX_HTML_LENGTH || typeof document === 'undefined') return undefined;
  const cached = sanitizedCache.get(value);
  if (cached !== undefined) return cached || undefined;
  // v247: Excel / WPS 的 @宋体 必须在解析前去掉 @，否则浏览器整条 font-family 都不要。
  const parsed = new DOMParser().parseFromString(stripVerticalFontAliases(value), 'text/html');
  inlineStyleSheets(parsed);
  const output = document.createElement('div');
  let remaining = MAX_RICH_TEXT_LENGTH;
  let nodeBudget = 12000;
  let exhausted = false;

  function copy(node: Node, parent: HTMLElement, depth: number) {
    if (--nodeBudget < 0 || depth > 80) {
      exhausted = true;
      return;
    }
    if (remaining <= 0) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').slice(0, remaining);
      remaining -= text.length;
      parent.appendChild(document.createTextNode(text));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const source = node as HTMLElement;
    const tag = source.tagName.toLowerCase();
    if (tag === 'img') {
      // Only trust an exact text equivalent for a flag, never the URL or image bytes.
      const alt = source.getAttribute('alt') ?? '';
      if (alt.length === 4 && remaining >= alt.length && flagPair.test(alt)) {
        parent.appendChild(document.createTextNode(alt));
        remaining -= alt.length;
      }
      return;
    }
    if (droppedTags.has(tag)) return;
    let target: HTMLElement = parent;
    if (allowedTags.has(tag)) {
      target = document.createElement(tag === 'font' ? 'span' : tag);
    } else if (carriesAllowedStyle(source)) {
      // v247: 不认识的标签只要带着白名单样式（字体、字号、颜色等），就用 span 接住，
      // 否则 Word / 网页里包在 section、mark、nobr 之类标签上的字体会被扔掉。
      target = document.createElement('span');
    }
    if (target !== parent) {
      for (const property of allowedStyles) {
        const css = source.style.getPropertyValue(property);
        if (!css) continue;
        const safe = safeStyleValue(css);
        if (safe) target.style.setProperty(property, safe);
      }
      if (tag === 'font') {
        if (source.getAttribute('color')) target.style.color = source.getAttribute('color')!;
        if (source.getAttribute('face')) target.style.fontFamily = source.getAttribute('face')!;
        const sizes = [10, 13, 16, 18, 24, 32, 48];
        const size = Number(source.getAttribute('size'));
        if (Number.isInteger(size) && size >= 1 && size <= 7) target.style.fontSize = sizes[size - 1] + 'px';
      }
      preferBundledFlags(target);
      if (tag === 'a') {
        const href = safeRichTextLink(source.getAttribute('href') ?? '');
        if (href) {
          target.setAttribute('href', href);
          target.setAttribute('rel', 'noopener noreferrer');
        }
      }
      for (const attribute of ['colspan', 'rowspan', 'start', 'value', 'span']) {
        const raw = source.getAttribute(attribute);
        if (raw && /^\d{1,4}$/.test(raw) && Number(raw) > 0) target.setAttribute(attribute, raw);
      }
      if (source.getAttribute('dir') === 'rtl') target.setAttribute('dir', 'rtl');
      parent.appendChild(target);
    }
    for (const child of source.childNodes) copy(child, target, depth + 1);
  }

  for (const child of parsed.body.childNodes) copy(child, output, 0);
  // 预算用尽时让调用方使用完整纯文本，不能把 HTML 前缀当作完整正文。
  if (exhausted) return undefined;
  const html = output.innerHTML;
  if (sanitizedCache.size >= 64) sanitizedCache.delete(sanitizedCache.keys().next().value!);
  sanitizedCache.set(value, html);
  return html || undefined;
}

export function readRichText(element: HTMLElement): RichTextValue {
  const text = element.innerText.replace(/\u00a0/g, ' ');
  if (text.length > MAX_RICH_TEXT_LENGTH) return { text: text.slice(0, MAX_RICH_TEXT_LENGTH) };
  return { text, html: text ? sanitizeRichText(element.innerHTML) : undefined };
}

export function renderRichText(element: HTMLElement, value: RichTextValue) {
  const html = sanitizeRichText(value.html);
  if (html) element.innerHTML = html;
  else element.textContent = value.text;
}