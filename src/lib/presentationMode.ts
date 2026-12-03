/**
 * v228: 演示模式。
 *
 * 打开后，文字框卡片正文和便签正文在**显示层**只露出前 N 个字符，
 * 方便把界面投屏 / 截图给别人看时不把私密内容整段露出来。
 *
 * 这里只做「渲染前遮罩」：`item.textBox.text` 和 `directory.note` 的真实内容一个字节都不动，
 * 关掉演示模式立刻恢复全文。所以调用方千万不要把遮罩后的字符串写回 store。
 */

/** 演示模式下露出的字符数。 */
export const PRESENTATION_VISIBLE_CHARS = 3;

/**
 * 把一段文字遮成「前 3 位 + …」。
 *
 * - 空白（换行 / 制表符 / 连续空格）先压成一个空格再取前几位，否则前 3 位可能全是空白，屏幕上什么都看不到。
 * - 按码点切，避免把 emoji 之类的代理对切成半个字符。
 * - 不超过 3 位的原文原样返回，不加省略号。
 */
export function maskPresentationText(text: string | null | undefined): string {
  const raw = String(text ?? '');
  if (!raw) return '';
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  const chars = Array.from(normalized);
  if (chars.length <= PRESENTATION_VISIBLE_CHARS) return normalized;
  return `${chars.slice(0, PRESENTATION_VISIBLE_CHARS).join('')}…`;
}
