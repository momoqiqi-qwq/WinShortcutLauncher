import { isHexColor } from './colorFrames';

/**
 * v200: 多账号批量生成时的「项目颜色」。
 *
 * 批量生成一次可能吐出几十个项目，默认全是跟随主题的同色卡片，一眼看不出
 * 哪几个是同一个站点的账号。这里给两条路：
 * - 统一色：这一批全部染成同一个颜色（整批像一块，和别的项目区分开）；
 * - 按网址换色：一个站点一种颜色，同一站点的所有账号共用，天然按站点分块。
 *
 * 色板与项目 / 子目录 / 父目录右键菜单那一套完全一致，避免「生成时选的颜色」
 * 和「右键改颜色」看起来像两种体系。
 */

/** 轮换顺序即数组顺序；第一个是琥珀，和右键菜单的第二格对齐。 */
export const MULTI_ACCOUNT_COLOR_PALETTE = [
  '#f59e0b',
  '#10b981',
  '#0ea5e9',
  '#8b5cf6',
  '#ec4899',
  '#f97316',
  '#64748b',
] as const;

export const MULTI_ACCOUNT_COLOR_PRESETS = [
  { label: '琥珀', value: '#f59e0b' },
  { label: '青绿', value: '#10b981' },
  { label: '天蓝', value: '#0ea5e9' },
  { label: '紫色', value: '#8b5cf6' },
  { label: '玫红', value: '#ec4899' },
  { label: '珊瑚', value: '#f97316' },
  { label: '石墨', value: '#64748b' },
] as const;

export interface MultiAccountColorSetting {
  /** 空字符串 = 跟随主题。 */
  itemColor?: string;
  /** 勾上就按网址轮换色板，此时 itemColor 不参与。 */
  colorPerUrl?: boolean;
}

/** 把用户输入（可省略 #）收拾成规范的 hex；认不出来就返回空串（= 跟随主题）。 */
export function normalizeMultiAccountColor(value: unknown): string {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!raw) return '';
  const withHash = raw.startsWith('#') ? raw : `#${raw}`;
  return isHexColor(withHash) ? withHash.toLowerCase() : '';
}

/**
 * 算第 urlIndex 个网址这一批项目要用的颜色。
 * 返回 undefined 表示跟随主题（不写 item.color 字段）。
 */
export function resolveMultiAccountItemColor(
  setting: MultiAccountColorSetting,
  urlIndex: number,
): string | undefined {
  if (setting.colorPerUrl) {
    const size = MULTI_ACCOUNT_COLOR_PALETTE.length;
    const index = ((Math.trunc(urlIndex) % size) + size) % size;
    return MULTI_ACCOUNT_COLOR_PALETTE[index];
  }
  const color = normalizeMultiAccountColor(setting.itemColor);
  return color || undefined;
}
