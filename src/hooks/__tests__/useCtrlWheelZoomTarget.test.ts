import { describe, expect, it } from 'vitest';
import { isImageCardTarget, isImageViewerTarget } from '../useCtrlWheelZoom';

function targetWithClosest(...matches: string[]): EventTarget {
  return {
    closest(selector: string) {
      return matches.includes(selector) ? {} : null;
    },
  } as unknown as EventTarget;
}

describe('Ctrl + wheel 缩放目标让行', () => {
  it('图片卡片目标交给图片卡片自己的缩放逻辑', () => {
    expect(isImageCardTarget(targetWithClosest('.item-card.image-card'))).toBe(true);
    expect(isImageViewerTarget(targetWithClosest('.item-card.image-card'))).toBe(false);
  });

  it('双击打开后的图片预览目标交给预览层缩放逻辑', () => {
    const target = targetWithClosest('.image-viewer');
    expect(isImageViewerTarget(target)).toBe(true);
    expect(isImageCardTarget(target)).toBe(false);
  });

  it('普通界面目标仍由全局 UI 缩放处理', () => {
    const target = targetWithClosest('.settings-panel');
    expect(isImageCardTarget(target)).toBe(false);
    expect(isImageViewerTarget(target)).toBe(false);
    expect(isImageViewerTarget(null)).toBe(false);
  });
});
