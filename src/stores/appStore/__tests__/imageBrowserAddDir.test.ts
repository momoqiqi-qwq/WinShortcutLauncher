import { describe, expect, it } from 'vitest';
import { normalizeImageBrowserSettings } from '../normalizers';
import { DEFAULT_ADD_IMAGE_DIR, DEFAULT_IMAGE_BROWSER_SETTINGS } from '../../../utils/v16Types';

/**
 * v249：「添加图片」的默认目录从写死改成可在设置里指定。
 * 归一化要保证三件事 —— 老配置有默认值、自定义值能存住、清空视为「不指定」。
 */
describe('图片浏览设置 · 添加图片默认目录', () => {
  it('默认就是 E:\\Pictures\\Yue', () => {
    expect(DEFAULT_IMAGE_BROWSER_SETTINGS.addImageDir).toBe('E:\\Pictures\\Yue');
    expect(DEFAULT_ADD_IMAGE_DIR).toBe('E:\\Pictures\\Yue');
  });

  it('老配置里没有这个字段时落到默认目录', () => {
    expect(normalizeImageBrowserSettings({}).addImageDir).toBe(DEFAULT_ADD_IMAGE_DIR);
  });

  it('自定义目录保留，首尾空白被去掉', () => {
    expect(normalizeImageBrowserSettings({ addImageDir: '  D:\\Pics\\Yue  ' }).addImageDir).toBe('D:\\Pics\\Yue');
  });

  it('清成空串表示不指定，不会被悄悄改回默认', () => {
    expect(normalizeImageBrowserSettings({ addImageDir: '' }).addImageDir).toBe('');
    expect(normalizeImageBrowserSettings({ addImageDir: '   ' }).addImageDir).toBe('');
  });

  it('非字符串按默认目录处理', () => {
    expect(normalizeImageBrowserSettings({ addImageDir: null as never }).addImageDir).toBe(DEFAULT_ADD_IMAGE_DIR);
  });
});
