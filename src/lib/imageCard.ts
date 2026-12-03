import { invoke } from '@tauri-apps/api/core';
import type { ImageCardSize, ImageCropRect, ShortcutItem } from '../types';

/**
 * 「图片卡片」：项目一旦带上 `item.imageSize`，就不再画成「图标 + 名字」，
 * 而是把图片本身铺满整张卡片，并且能用八个方向的手柄拖拽改大小（v188）。
 *
 * 和 HTML 目录卡片的区别：图片卡片是**项目级**的（跟着项目走，能排序、能拖进别的
 * 子目录），HTML 卡片是目录级扫描出来的临时卡片。尺寸规则照着 HTML 那套写，
 * 手感一致。
 *
 * v198: 卡片框架的尺寸（`imageSize`）和图片本体的缩放（`imageZoom`）是两件事 ——
 * Ctrl + 滚轮（触控板双指捏合）只改后者，框一个像素都不动。
 */

/** 对话框里筛选的图片扩展名（不含点）。 */
export const IMAGE_CARD_EXTENSIONS = [
  'png',
  'apng',
  'jpg',
  'jpeg',
  'jfif',
  'webp',
  'gif',
  'bmp',
  'avif',
  'svg',
  'ico'
];

const IMAGE_CARD_FILE_RE = new RegExp(`\\.(${IMAGE_CARD_EXTENSIONS.join('|')})$`, 'i');

export const IMAGE_CARD_DEFAULT_WIDTH = 240;
export const IMAGE_CARD_DEFAULT_HEIGHT = 180;
export const IMAGE_CARD_MIN_WIDTH = 96;
export const IMAGE_CARD_MIN_HEIGHT = 96;
export const IMAGE_CARD_MAX_WIDTH = 960;
export const IMAGE_CARD_MAX_HEIGHT = 960;

/**
 * v198: 图片卡片内部的「缩放」倍数（框不动，只放大/缩小框里的那张图）。
 *
 * 1 = 按铺法原样显示；上限 6 倍。**下限就是 1**，不往下走 —— 铺满模式下缩到 1 以下
 * 图片会比框小、露出卡片底色，看起来像坏掉了，所以缩放只往「看得更细」这个方向走。
 */
export const IMAGE_CARD_ZOOM_MIN = 1;
export const IMAGE_CARD_ZOOM_MAX = 6;

/** 一次滚轮事件（或一次捏合）的缩放步进比例。 */
export const IMAGE_CARD_ZOOM_STEP = 1.12;

/** 路径/网址是不是图片文件（按扩展名判断，够用且不必读盘）。 */
export function isImageFilePath(path: string): boolean {
  return IMAGE_CARD_FILE_RE.test((path ?? '').trim());
}

/** 把任意输入夹进合法区间；缺项按默认值补齐。 */
export function clampImageCardSize(size: Partial<ImageCardSize> | undefined | null): ImageCardSize {
  const rawWidth = Number(size?.width);
  const rawHeight = Number(size?.height);
  const width = Number.isFinite(rawWidth) ? Math.round(rawWidth) : IMAGE_CARD_DEFAULT_WIDTH;
  const height = Number.isFinite(rawHeight) ? Math.round(rawHeight) : IMAGE_CARD_DEFAULT_HEIGHT;
  return {
    width: Math.min(IMAGE_CARD_MAX_WIDTH, Math.max(IMAGE_CARD_MIN_WIDTH, width)),
    height: Math.min(IMAGE_CARD_MAX_HEIGHT, Math.max(IMAGE_CARD_MIN_HEIGHT, height))
  };
}

export function defaultImageCardSize(): ImageCardSize {
  return { width: IMAGE_CARD_DEFAULT_WIDTH, height: IMAGE_CARD_DEFAULT_HEIGHT };
}

/** 这个项目是不是图片卡片；是的话返回它的有效尺寸。 */
export function resolveImageCardSize(item: Pick<ShortcutItem, 'imageSize'> | null | undefined): ImageCardSize | null {
  if (!item?.imageSize) return null;
  return clampImageCardSize(item.imageSize);
}

export function isImageCardItem(item: Pick<ShortcutItem, 'imageSize'> | null | undefined): boolean {
  return Boolean(item?.imageSize);
}

/**
 * v270: 这个项目能不能「一键变成图片卡片」。
 *
 * 只认**图片格式的文件**项目（png / jpg / webp / gif / svg / ico …，按扩展名判断、不读盘），
 * 而且必须还没变成图片卡片 —— 已经是图片卡片的再点一次没有意义。
 * 网址项目不算：图片卡片是把磁盘上那张图铺进卡片，网址走的是浏览器路由那套。
 */
export function canBecomeImageCard(item: Pick<ShortcutItem, 'type' | 'path' | 'imageSize'> | null | undefined): boolean {
  if (!item) return false;
  if (item.type !== 'file') return false;
  if (isImageCardItem(item)) return false;
  return isImageFilePath(item.path ?? '');
}

/**
 * v270: 变成图片卡片要落盘的补丁 —— 和空白处「添加图片」长出来的卡片完全一致
 * （默认尺寸 + 裁切铺满），所以两条入口做出来的卡片手感相同。
 */
export function imageCardPatch(): Partial<ShortcutItem> {
  return { imageSize: defaultImageCardSize(), imageFit: 'cover', imageZoom: undefined, imageCrop: undefined };
}

/**
 * v270: 图片卡片还原成普通「图标 + 名字」卡片的补丁。
 *
 * 四个字段一起清：只清 imageSize 会留下孤立的缩放/框选值，下次再变回图片卡片
 * 就会把上一次的放大倍数（甚至别的图上的框选）带回来。
 */
export function iconCardPatch(): Partial<ShortcutItem> {
  return { imageSize: undefined, imageFit: undefined, imageZoom: undefined, imageCrop: undefined };
}

/**
 * v198: 把缩放倍数夹进合法区间；缺项 / 脏值一律回到 1（原样显示）。
 *
 * 保留三位小数：滚轮是一路乘上去的，不留小数位会让连续缩放越来越粗糙。
 */
export function clampImageCardZoom(value: unknown): number {
  const raw = Number(value);
  if (!Number.isFinite(raw) || raw <= 0) return IMAGE_CARD_ZOOM_MIN;
  const clamped = Math.min(IMAGE_CARD_ZOOM_MAX, Math.max(IMAGE_CARD_ZOOM_MIN, raw));
  return Math.round(clamped * 1000) / 1000;
}

/** v198: 这个项目当前的图片缩放倍数（没设过就是 1）。 */
export function resolveImageCardZoom(item: Pick<ShortcutItem, 'imageZoom'> | null | undefined): number {
  return clampImageCardZoom(item?.imageZoom);
}

/**
 * v198: 一次滚轮/捏合的缩放结果。
 *
 * `deltaY < 0`（往上滚 / 双指张开）放大，反方向缩小。乘性步进所以大倍数时手感一致；
 * 到边界直接返回边界值，调用方拿返回值跟当前值比一下就能知道「到头了」。
 */
export function stepImageCardZoom(current: number, deltaY: number): number {
  const direction = deltaY < 0 ? 1 : -1;
  const base = clampImageCardZoom(current);
  const next = direction > 0 ? base * IMAGE_CARD_ZOOM_STEP : base / IMAGE_CARD_ZOOM_STEP;
  return clampImageCardZoom(next);
}

/**
 * 把图片所在的**文件**加进 asset 协议作用域，之后 `convertFileSrc(path)` 才能读到它。
 *
 * 作用域是运行时的，重启应用就没了 —— 所以每次渲染图片卡片前都调一次，
 * 重复调用是幂等的。
 */
export function allowImagePreview(path: string): Promise<string> {
  return invoke<string>('allow_image_preview', { path });
}

/* ------------------------------------------------------------------ v229 缩略图框选 */

/** 框选至少要占图片这么多比例，太窄的框当脏数据丢掉。 */
export const IMAGE_CROP_MIN_RATIO = 0.02;

function roundCropValue(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * v229: 归一化框选矩形清洗。坏值（NaN / 负数 / 到处都是）一律返回 null，
 * 让缩略图回到整张图，而不是画成一块空白。
 */
export function clampImageCropRect(value: unknown): ImageCropRect | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const numbers = [raw.x, raw.y, raw.width, raw.height].map((entry) => Number(entry));
  if (!numbers.every((entry) => Number.isFinite(entry))) return null;
  const [x, y, rawWidth, rawHeight] = numbers;
  const width = Math.min(1, Math.max(IMAGE_CROP_MIN_RATIO, rawWidth));
  const height = Math.min(1, Math.max(IMAGE_CROP_MIN_RATIO, rawHeight));
  return {
    x: roundCropValue(Math.min(Math.max(0, x), 1 - width)),
    y: roundCropValue(Math.min(Math.max(0, y), 1 - height)),
    width: roundCropValue(width),
    height: roundCropValue(height)
  };
}

/** v229: 这个项目当前的缩略图框选；没框选过就是 null（整张图）。 */
export function resolveImageCrop(item: Pick<ShortcutItem, 'imageCrop'> | null | undefined): ImageCropRect | null {
  if (!item?.imageCrop) return null;
  return clampImageCropRect(item.imageCrop);
}

export interface ImageCropLayout {
  /** 图片按「框选那块刚好铺满」放大后的显示尺寸。 */
  width: number;
  height: number;
  /** 相对图片盒子左上角的偏移（负值 = 图片被推向左边 / 上边）。 */
  left: number;
  top: number;
}

/**
 * v229: 把「框选那块」铺满卡片盒子的像素布局算出来。
 *
 * 思路：先按框选的宽高把图片放大到刚好盖住盒子（cover 语义，等比，绝不拉伸），
 * 再把框的中心对齐到盒子中心 —— 于是盒子（`overflow: hidden`）里看到的就是框内那块。
 * 缩放/平移都在这里一次算完，样式里只写 px 和 absolute，不再叠 transform，省得和
 * `imageZoom` 的 transform 打架。
 */
export function layoutImageCrop(
  crop: ImageCropRect | null | undefined,
  natural: { width: number; height: number } | null | undefined,
  box: { width: number; height: number } | null | undefined
): ImageCropLayout | null {
  if (!crop || !natural || !box) return null;
  const { width: naturalWidth, height: naturalHeight } = natural;
  const { width: boxWidth, height: boxHeight } = box;
  if (!(naturalWidth > 0 && naturalHeight > 0 && boxWidth > 0 && boxHeight > 0)) return null;
  const cropWidth = crop.width * naturalWidth;
  const cropHeight = crop.height * naturalHeight;
  if (!(cropWidth > 0 && cropHeight > 0)) return null;
  const scale = Math.max(boxWidth / cropWidth, boxHeight / cropHeight);
  return {
    width: naturalWidth * scale,
    height: naturalHeight * scale,
    left: boxWidth / 2 - (crop.x * naturalWidth + cropWidth / 2) * scale,
    top: boxHeight / 2 - (crop.y * naturalHeight + cropHeight / 2) * scale
  };
}
