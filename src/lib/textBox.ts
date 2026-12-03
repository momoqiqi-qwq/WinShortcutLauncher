import type { ImageCardSize, ShortcutItem, TextBoxCard } from '../types';
import { makeId } from './id';
import { sanitizeRichText } from './richText';

/**
 * 「文本框卡片」：项目带上 `item.textBox`（type 为 text）时，卡片正文就是一段文字。
 * 单击复制正文、双击直接改字（v216），八个方向的手柄拖拽改大小（和图片卡片同一套手感，v193）。
 *
 * 尺寸规则照着图片卡片那套写，但文本框更宽扁、最小更小，方便拿来当标签 / 备注卡。
 */

export const TEXT_BOX_DEFAULT_WIDTH = 260;
export const TEXT_BOX_DEFAULT_HEIGHT = 140;
export const TEXT_BOX_MIN_WIDTH = 120;
export const TEXT_BOX_MIN_HEIGHT = 72;
export const TEXT_BOX_MAX_WIDTH = 1200;
export const TEXT_BOX_MAX_HEIGHT = 1200;
export const TEXT_BOX_DEFAULT_FONT_SIZE = 15;
export const TEXT_BOX_MIN_FONT_SIZE = 12;
export const TEXT_BOX_MAX_FONT_SIZE = 48;
/** v245：新建文本框默认是空的 —— 不再预填「双击编辑文本」。 */
export const TEXT_BOX_DEFAULT_TEXT = '';
/** 老版本预填的占位说明，读到这种老数据就当空文本框处理。 */
export const LEGACY_TEXT_BOX_PLACEHOLDER = '双击编辑文本';
export const TEXT_BOX_MAX_TEXT_LENGTH = 20000;

export type TextBoxAlign = 'left' | 'center' | 'right';

export function clampTextBoxSize(size: Partial<ImageCardSize> | undefined | null): ImageCardSize {
  const rawWidth = Number(size?.width);
  const rawHeight = Number(size?.height);
  const width = Number.isFinite(rawWidth) ? Math.round(rawWidth) : TEXT_BOX_DEFAULT_WIDTH;
  const height = Number.isFinite(rawHeight) ? Math.round(rawHeight) : TEXT_BOX_DEFAULT_HEIGHT;
  return {
    width: Math.min(TEXT_BOX_MAX_WIDTH, Math.max(TEXT_BOX_MIN_WIDTH, width)),
    height: Math.min(TEXT_BOX_MAX_HEIGHT, Math.max(TEXT_BOX_MIN_HEIGHT, height))
  };
}

export function clampTextBoxFontSize(value: unknown): number {
  const size = Number(value);
  if (!Number.isFinite(size)) return TEXT_BOX_DEFAULT_FONT_SIZE;
  return Math.min(TEXT_BOX_MAX_FONT_SIZE, Math.max(TEXT_BOX_MIN_FONT_SIZE, Math.round(size)));
}

function normalizeAlign(value: unknown): TextBoxAlign {
  return value === 'center' || value === 'right' ? value : 'left';
}

function clampText(value: unknown): string {
  const text = typeof value === 'string' ? value : value == null ? '' : String(value);
  return text.slice(0, TEXT_BOX_MAX_TEXT_LENGTH);
}

/** 把任意（可能来自旧配置 / 手改 JSON）的值收敛成可渲染的文本框。 */
export function normalizeTextBoxCard(value: Partial<TextBoxCard> | Record<string, unknown> | null | undefined): TextBoxCard {
  const size = clampTextBoxSize({ width: value?.width as number, height: value?.height as number });
  const html = typeof value?.html === 'string' ? sanitizeRichText(value.html) : '';
  const rawText = clampText(value?.text);
  // v245：只留着一句旧占位字、又没有富文本的，就是当年自动预填的那句，清空。
  const text = !html && rawText.trim() === LEGACY_TEXT_BOX_PLACEHOLDER ? '' : rawText;
  return {
    text,
    ...(html ? { html } : {}),
    ...size,
    fontSize: clampTextBoxFontSize(value?.fontSize),
    align: normalizeAlign(value?.align)
  };
}

export function defaultTextBoxCard(): TextBoxCard {
  return {
    text: TEXT_BOX_DEFAULT_TEXT,
    width: TEXT_BOX_DEFAULT_WIDTH,
    height: TEXT_BOX_DEFAULT_HEIGHT,
    fontSize: TEXT_BOX_DEFAULT_FONT_SIZE,
    align: 'left'
  };
}

/** 这个项目是不是文本框；是的话返回归一化后的内容。 */
export function resolveTextBox(item: Pick<ShortcutItem, 'type' | 'textBox'> | null | undefined): TextBoxCard | null {
  if (!item || item.type !== 'text') return null;
  return normalizeTextBoxCard(item.textBox ?? {});
}

export function isTextBoxItem(item: Pick<ShortcutItem, 'type' | 'textBox'> | null | undefined): boolean {
  return Boolean(item && item.type === 'text');
}

/** 名称留空时用正文第一行当名字（菜单、提示、搜索都靠它）。 */
export function textBoxDisplayName(text: string): string {
  const firstLine = String(text ?? '').split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? '';
  if (!firstLine) return '文本框';
  return firstLine.length > 24 ? `${firstLine.slice(0, 24)}…` : firstLine;
}

export function createTextBoxItem(): ShortcutItem {
  const textBox = defaultTextBoxCard();
  return {
    id: makeId('item'),
    name: textBoxDisplayName(textBox.text),
    path: '',
    type: 'text',
    order: 0,
    textBox
  };
}
