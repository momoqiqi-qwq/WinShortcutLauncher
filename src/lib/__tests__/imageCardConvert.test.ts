import { describe, expect, it } from 'vitest';
import {
  IMAGE_CARD_DEFAULT_HEIGHT,
  IMAGE_CARD_DEFAULT_WIDTH,
  canBecomeImageCard,
  iconCardPatch,
  imageCardPatch
} from '../imageCard';
import type { ShortcutItem } from '../../types';

function item(overrides: Partial<ShortcutItem> = {}): Pick<ShortcutItem, 'type' | 'path' | 'imageSize'> {
  return { type: 'file', path: 'C:\\Users\\yile\\Pictures\\img_7345c2a5fc7fb5ce.png', ...overrides };
}

describe('v270 图片文件 → 图片卡片', () => {
  it('普通图片文件项目可以变成图片卡片', () => {
    expect(canBecomeImageCard(item())).toBe(true);
    expect(canBecomeImageCard(item({ path: 'C:\\a\\b.WEBP' }))).toBe(true);
    expect(canBecomeImageCard(item({ path: 'C:\\a\\b.svg' }))).toBe(true);
    expect(canBecomeImageCard(item({ path: 'C:\\a\\b.ico' }))).toBe(true);
  });

  it('已经是图片卡片的项目不再出现这个入口', () => {
    expect(canBecomeImageCard(item({ imageSize: { width: 240, height: 180 } }))).toBe(false);
  });

  it('非图片格式 / 非文件项目都排除（这个按钮是图片格式专属）', () => {
    expect(canBecomeImageCard(item({ path: 'C:\\a\\b.exe' }))).toBe(false);
    expect(canBecomeImageCard(item({ path: 'C:\\a\\b.txt' }))).toBe(false);
    expect(canBecomeImageCard(item({ path: '' }))).toBe(false);
    expect(canBecomeImageCard(item({ type: 'url', path: 'https://example.com/a.png' }))).toBe(false);
    expect(canBecomeImageCard(item({ type: 'folder', path: 'C:\\a\\png' }))).toBe(false);
  });

  it('脏输入不炸', () => {
    expect(canBecomeImageCard(null)).toBe(false);
    expect(canBecomeImageCard(undefined)).toBe(false);
  });

  it('变成图片卡片的补丁：默认尺寸 + 裁切铺满，不留旧的缩放/框选', () => {
    const patch = imageCardPatch();
    expect(patch.imageSize).toEqual({ width: IMAGE_CARD_DEFAULT_WIDTH, height: IMAGE_CARD_DEFAULT_HEIGHT });
    expect(patch.imageFit).toBe('cover');
    expect(patch.imageZoom).toBeUndefined();
    expect(patch.imageCrop).toBeUndefined();
  });

  it('还原成图标卡片的补丁：四个字段一起清掉', () => {
    const patch = iconCardPatch();
    expect(patch.imageSize).toBeUndefined();
    expect(patch.imageFit).toBeUndefined();
    expect(patch.imageZoom).toBeUndefined();
    expect(patch.imageCrop).toBeUndefined();
    expect(Object.keys(patch).sort()).toEqual(['imageCrop', 'imageFit', 'imageSize', 'imageZoom']);
  });
});
