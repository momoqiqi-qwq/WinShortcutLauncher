import { describe, expect, it } from 'vitest';
import { defaultBehavior } from '../../stores/appStore/defaults';
import { normalizeBehavior } from '../../stores/appStore/normalizers';

// v271: 「拖动文件或网页时提前显示面板」开关的默认值与归一化。
// 默认开启是刻意的：绝大多数用户第一次遇到贴边隐藏，都是拖东西进来时发现面板不出来。
describe('revealPanelOnExternalDrag', () => {
  it('默认开启', () => {
    expect(defaultBehavior.revealPanelOnExternalDrag).toBe(true);
  });

  it('旧配置里没有这个字段时按开启处理', () => {
    const legacy = { ...defaultBehavior } as Record<string, unknown>;
    delete legacy.revealPanelOnExternalDrag;
    expect(normalizeBehavior(legacy).revealPanelOnExternalDrag).toBe(true);
    expect(normalizeBehavior(undefined).revealPanelOnExternalDrag).toBe(true);
    expect(normalizeBehavior({}).revealPanelOnExternalDrag).toBe(true);
  });

  it('显式关掉以后保持关闭', () => {
    expect(normalizeBehavior({ revealPanelOnExternalDrag: false }).revealPanelOnExternalDrag).toBe(false);
  });

  it('显式开启以后保持开启', () => {
    expect(normalizeBehavior({ revealPanelOnExternalDrag: true }).revealPanelOnExternalDrag).toBe(true);
  });
});
