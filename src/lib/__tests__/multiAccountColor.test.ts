import { describe, expect, it } from 'vitest';
import {
  MULTI_ACCOUNT_COLOR_PALETTE,
  normalizeMultiAccountColor,
  resolveMultiAccountItemColor,
} from '../multiAccountColor';
import { normalizeMultiAccountSettings } from '../../stores/appStore/normalizers';
import { defaultMultiAccount } from '../../stores/appStore/defaults';

describe('normalizeMultiAccountColor', () => {
  it('接受省略 # 的写法并统一成小写', () => {
    expect(normalizeMultiAccountColor('8B5CF6')).toBe('#8b5cf6');
    expect(normalizeMultiAccountColor('#8B5CF6')).toBe('#8b5cf6');
    expect(normalizeMultiAccountColor('  #abc  ')).toBe('#abc');
    expect(normalizeMultiAccountColor('#0ea5e9cc')).toBe('#0ea5e9cc');
  });

  it('认不出的一律当「跟随主题」', () => {
    expect(normalizeMultiAccountColor('')).toBe('');
    expect(normalizeMultiAccountColor('   ')).toBe('');
    expect(normalizeMultiAccountColor('red')).toBe('');
    expect(normalizeMultiAccountColor('#12')).toBe('');
    expect(normalizeMultiAccountColor('rgb(1,2,3)')).toBe('');
    expect(normalizeMultiAccountColor(undefined)).toBe('');
    expect(normalizeMultiAccountColor(42)).toBe('');
  });
});

describe('resolveMultiAccountItemColor', () => {
  it('没选颜色时不给 color 字段（跟随主题）', () => {
    expect(resolveMultiAccountItemColor({}, 0)).toBeUndefined();
    expect(resolveMultiAccountItemColor({ itemColor: '' }, 3)).toBeUndefined();
    expect(resolveMultiAccountItemColor({ itemColor: 'not-a-color' }, 0)).toBeUndefined();
  });

  it('统一色：所有网址都用同一个颜色', () => {
    expect(resolveMultiAccountItemColor({ itemColor: '#8b5cf6' }, 0)).toBe('#8b5cf6');
    expect(resolveMultiAccountItemColor({ itemColor: '8b5cf6' }, 7)).toBe('#8b5cf6');
  });

  it('按网址换色：一个站点一种颜色，超出长度循环', () => {
    const setting = { itemColor: '#8b5cf6', colorPerUrl: true };
    expect(resolveMultiAccountItemColor(setting, 0)).toBe(MULTI_ACCOUNT_COLOR_PALETTE[0]);
    expect(resolveMultiAccountItemColor(setting, 2)).toBe(MULTI_ACCOUNT_COLOR_PALETTE[2]);
    const size = MULTI_ACCOUNT_COLOR_PALETTE.length;
    expect(resolveMultiAccountItemColor(setting, size)).toBe(MULTI_ACCOUNT_COLOR_PALETTE[0]);
    expect(resolveMultiAccountItemColor(setting, size + 3)).toBe(MULTI_ACCOUNT_COLOR_PALETTE[3]);
  });
});

describe('normalizeMultiAccountSettings 的颜色字段', () => {
  it('旧配置没有这两个字段时补默认值', () => {
    const normalized = normalizeMultiAccountSettings({ batchName: '旧配置' });
    expect(normalized.itemColor).toBe('');
    expect(normalized.colorPerUrl).toBe(false);
  });

  it('脏色值被清成空串，色板值原样保留', () => {
    expect(normalizeMultiAccountSettings({ itemColor: 'javascript:' }).itemColor).toBe('');
    expect(normalizeMultiAccountSettings({ itemColor: '#10B981' }).itemColor).toBe('#10b981');
    expect(normalizeMultiAccountSettings({ itemColor: '#10b981', colorPerUrl: 'yes' }).colorPerUrl).toBe(false);
    expect(normalizeMultiAccountSettings({ colorPerUrl: true }).colorPerUrl).toBe(true);
  });

  it('模板也保存颜色，读回来仍然合法', () => {
    const normalized = normalizeMultiAccountSettings({
      templates: [{
        ...defaultMultiAccount,
        id: 'tpl-1',
        name: '站点分色',
        itemColor: '#ec4899',
        colorPerUrl: true,
      }],
    });
    expect(normalized.templates[0].itemColor).toBe('#ec4899');
    expect(normalized.templates[0].colorPerUrl).toBe(true);
    // 老模板没有颜色字段 → 回默认，不会变成 undefined
    const legacy = normalizeMultiAccountSettings({ templates: [{ id: 'tpl-2', name: '旧模板' }] });
    expect(legacy.templates[0].itemColor).toBe('');
    expect(legacy.templates[0].colorPerUrl).toBe(false);
  });
});
