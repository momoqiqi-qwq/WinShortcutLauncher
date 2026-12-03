/**
 * v247: 粘贴来源里的「特殊格式字体」大多不在内联 style 上，而在 <style> 的类规则里
 * （Word 的 .MsoNormal、网页的 .c1、Excel 的 td.xl65），或者藏在 @宋体 这种东亚字体别名里，
 * 甚至被 Word 写成 \5B8B\4F53 这样的 CSS 转义。这里只做纯字符串解析与校验，不碰 DOM，
 * 方便单独跑测试；DOM 应用见 richText.ts 的 inlineStyleSheets。
 */

export const ALLOWED_STYLE_PROPERTIES: ReadonlySet<string> = new Set(
  (
    'color background background-color ' +
    'font font-family font-size font-weight font-style font-variant font-stretch ' +
    'text-transform text-decoration text-decoration-line text-decoration-color text-decoration-style ' +
    'text-align vertical-align white-space line-height letter-spacing word-spacing text-indent text-shadow ' +
    'list-style-type padding padding-left margin-left ' +
    'border-collapse border-color border-style border-width'
  ).split(' '),
);

/** 危险写法一律拒绝；@ 不再拦，否则 Excel / WPS 复制出来的 @宋体 会整条丢失。 */
const UNSAFE_VALUE = /url\s*\(|expression\s*\(|var\s*\(|javascript:|vbscript:|-moz-binding|behavior\s*:|[<>]/i;

const MAX_VALUE_LENGTH = 400;
const MAX_SELECTOR_LENGTH = 200;
const MAX_RULE_COUNT = 3000;
const MAX_SHEET_CHARS = 300000;

export interface StyleRule {
  selectors: string[];
  declarations: Array<[string, string]>;
}

/** 把 CSS 转义还原成真实字符（\5B8B\4F53 还原成 宋体）。无法安全还原时返回 null。 */
export function decodeCssEscapes(value: string): string | null {
  if (!value.includes('\\')) return value;
  let out = '';
  let index = 0;
  while (index < value.length) {
    const char = value.charAt(index);
    if (char !== '\\') {
      out += char;
      index += 1;
      continue;
    }
    const hex = /^[0-9a-fA-F]{1,6}[ \t]?/.exec(value.slice(index + 1));
    if (hex) {
      const code = Number.parseInt(hex[0].trim(), 16);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return null;
      out += String.fromCodePoint(code);
      index += 1 + hex[0].length;
      continue;
    }
    const next = value.charAt(index + 1);
    if (!next) return null;
    out += next;
    index += 2;
  }
  return out;
}

/** 校验一条声明值；返回可以安全写入 DOM 的值。 */
export function safeStyleValue(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > MAX_VALUE_LENGTH) return null;
  const decoded = decodeCssEscapes(value);
  if (!decoded) return null;
  const trimmed = decoded.trim();
  if (!trimmed) return null;
  if (trimmed.includes('\\')) return null;
  if (UNSAFE_VALUE.test(trimmed)) return null;
  return trimmed;
}

/**
 * Excel / WPS 复制出来的中文字体会写成 font-family:@宋体（@ 表示竖排变体）。
 * CSS 标识符不允许以 @ 开头，浏览器解析 HTML 的 style 属性时会把整条 font-family 丢掉，
 * 所以必须在交给 DOMParser 之前把字体值里的 @ 去掉：@宋体 与 宋体 是同一个字体。
 */
export function stripVerticalFontAliases(html: string): string {
  if (!html.includes('@')) return html;
  return html.replace(/(font-family\s*:[^;}"'>)]*)/gi, (segment) => segment.replace(/@/g, ''));
}

/** 去掉 @media / @supports / @font-face / @import 这类整块，只留普通规则。 */
export function stripAtBlocks(css: string): string {
  let out = '';
  let index = 0;
  while (index < css.length) {
    if (css.charAt(index) !== '@') {
      out += css.charAt(index);
      index += 1;
      continue;
    }
    let cursor = index + 1;
    while (cursor < css.length && css.charAt(cursor) !== '{' && css.charAt(cursor) !== ';') cursor += 1;
    if (cursor >= css.length) break;
    if (css.charAt(cursor) === ';') {
      index = cursor + 1;
      continue;
    }
    let depth = 0;
    let scan = cursor;
    for (; scan < css.length; scan += 1) {
      const char = css.charAt(scan);
      if (char === '{') depth += 1;
      else if (char === '}') {
        depth -= 1;
        if (depth === 0) {
          scan += 1;
          break;
        }
      }
    }
    index = scan;
  }
  return out;
}

/** 解析样式表文本，只留下白名单属性。 */
export function parseStyleRules(css: string): StyleRule[] {
  const cleaned = stripAtBlocks(css.slice(0, MAX_SHEET_CHARS)).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: StyleRule[] = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null = pattern.exec(cleaned);
  while (match) {
    if (rules.length >= MAX_RULE_COUNT) break;
    const selectors = match[1]
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0 && entry.length <= MAX_SELECTOR_LENGTH);
    if (selectors.length > 0) {
      const declarations: Array<[string, string]> = [];
      for (const part of match[2].split(';')) {
        const colon = part.indexOf(':');
        if (colon <= 0) continue;
        const property = part.slice(0, colon).trim().toLowerCase();
        if (!ALLOWED_STYLE_PROPERTIES.has(property)) continue;
        const value = safeStyleValue(part.slice(colon + 1).replace(/!important/gi, ''));
        if (value) declarations.push([property, value]);
      }
      if (declarations.length > 0) rules.push({ selectors, declarations });
    }
    match = pattern.exec(cleaned);
  }
  return rules;
}