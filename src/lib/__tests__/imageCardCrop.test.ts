import { describe, expect, it } from 'vitest';
import {
  IMAGE_CROP_MIN_RATIO,
  clampImageCropRect,
  layoutImageCrop,
  resolveImageCrop
} from '../imageCard';

/**
 * v229: 缩略图框选。
 *
 * 这一组测的是「框选那一块刚好铺满卡片」的像素布局 —— 它一旦算错，卡片上看到的
 * 就不是用户框的那块图，所以把四个象限、cover 裁切、脏数据都钉住。
 */
describe('缩略图框选的矩形清洗', () => {
  it('干净的矩形原样通过（保留四位小数）', () => {
    expect(clampImageCropRect({ x: 0.25, y: 0.5, width: 0.5, height: 0.25 }))
      .toEqual({ x: 0.25, y: 0.5, width: 0.5, height: 0.25 });
  });

  it('脏值一律丢掉（缩略图回到整张图，而不是画成空白）', () => {
    expect(clampImageCropRect(undefined)).toBeNull();
    expect(clampImageCropRect(null)).toBeNull();
    expect(clampImageCropRect('bad')).toBeNull();
    expect(clampImageCropRect({ x: 0.1, y: 0.1, width: Number.NaN, height: 0.2 })).toBeNull();
    expect(clampImageCropRect({ x: 0.1, y: 0.1, width: 0 })).toBeNull();
  });

  it('越界的坐标被推回图片里，太大的框被削到 1', () => {
    const rect = clampImageCropRect({ x: 0.9, y: -2, width: 3, height: 3 });
    expect(rect).not.toBeNull();
    expect(rect!.width).toBe(1);
    expect(rect!.height).toBe(1);
    expect(rect!.x).toBe(0);
    expect(rect!.y).toBe(0);
  });

  it('框超出右边/下边时往回推，保证整块都在图片里', () => {
    const rect = clampImageCropRect({ x: 0.9, y: 0.95, width: 0.4, height: 0.3 });
    expect(rect!.x).toBeCloseTo(0.6, 4);
    expect(rect!.y).toBeCloseTo(0.7, 4);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(1);
    expect(rect!.y + rect!.height).toBeLessThanOrEqual(1);
  });

  it('窄到看不出来的框至少撑到下限，不会变成一条线', () => {
    const rect = clampImageCropRect({ x: 0, y: 0, width: 0.0001, height: 0.0001 });
    expect(rect!.width).toBe(IMAGE_CROP_MIN_RATIO);
    expect(rect!.height).toBe(IMAGE_CROP_MIN_RATIO);
  });

  it('项目上没框选过就是 null', () => {
    expect(resolveImageCrop(undefined)).toBeNull();
    expect(resolveImageCrop({})).toBeNull();
    expect(resolveImageCrop({ imageCrop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } }))
      .toEqual({ x: 0.1, y: 0.1, width: 0.5, height: 0.5 });
  });
});

describe('框选那块铺满卡片的像素布局', () => {
  const natural = { width: 1000, height: 1000 };

  it('整张图 = 正好铺满盒子，不偏移', () => {
    const layout = layoutImageCrop({ x: 0, y: 0, width: 1, height: 1 }, natural, { width: 200, height: 200 });
    expect(layout).toEqual({ width: 200, height: 200, left: 0, top: 0 });
  });

  it('正中四分之一区域：放大 2 倍并居中偏移', () => {
    const layout = layoutImageCrop({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 }, natural, { width: 200, height: 200 });
    expect(layout).not.toBeNull();
    expect(layout!.width).toBeCloseTo(400, 5);
    expect(layout!.height).toBeCloseTo(400, 5);
    expect(layout!.left).toBeCloseTo(-100, 5);
    expect(layout!.top).toBeCloseTo(-100, 5);
  });

  it('右下角那块：偏移量把它送到盒子里', () => {
    const layout = layoutImageCrop({ x: 0.5, y: 0.5, width: 0.5, height: 0.5 }, natural, { width: 200, height: 200 });
    expect(layout!.left).toBeCloseTo(-200, 5);
    expect(layout!.top).toBeCloseTo(-200, 5);
    // 盒子左上角对应的原图像素应该正是框的左上角（500,500）
    expect((0 - layout!.left!) / (layout!.width / 1000)).toBeCloseTo(500, 5);
    expect((0 - layout!.top!) / (layout!.height / 1000)).toBeCloseTo(500, 5);
  });

  it('框和盒子比例不一致时按 cover 铺满，不拉伸', () => {
    const layout = layoutImageCrop({ x: 0, y: 0, width: 0.5, height: 0.5 }, natural, { width: 300, height: 150 });
    expect(layout!.width).toBeCloseTo(600, 5);
    expect(layout!.height).toBeCloseTo(600, 5);
    // 宽高比保持不变
    expect(layout!.width / layout!.height).toBeCloseTo(1, 5);
  });

  it('缺盒子尺寸 / 缺自然尺寸 / 零尺寸都算不出来', () => {
    expect(layoutImageCrop({ x: 0, y: 0, width: 0.5, height: 0.5 }, null, { width: 200, height: 200 })).toBeNull();
    expect(layoutImageCrop({ x: 0, y: 0, width: 0.5, height: 0.5 }, natural, null)).toBeNull();
    expect(layoutImageCrop({ x: 0, y: 0, width: 0.5, height: 0.5 }, natural, { width: 0, height: 200 })).toBeNull();
    expect(layoutImageCrop(null, natural, { width: 200, height: 200 })).toBeNull();
  });
});
