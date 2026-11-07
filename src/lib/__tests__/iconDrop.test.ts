import { describe, expect, it, vi } from 'vitest';
import {
  consumeIconDrop,
  iconDropDisplayName,
  isAbsoluteFilePath,
  isIconImagePath,
  isIconSourcePath,
  pickIconDropPath,
  registerIconDropHandler,
  toCssPoint,
} from '../iconDrop';

describe('v215 图标框拖入', () => {
  it('优先挑图片，其次挑能当图标的程序文件', () => {
    expect(pickIconDropPath(['C:\\tmp\\note.txt', 'C:\\tmp\\logo.PNG'])).toBe('C:\\tmp\\logo.PNG');
    expect(pickIconDropPath(['C:\\tmp\\note.txt', 'C:\\Apps\\tool.exe'])).toBe('C:\\Apps\\tool.exe');
    expect(pickIconDropPath(['C:\\tmp\\note.txt'])).toBeNull();
    expect(pickIconDropPath([])).toBeNull();
  });

  it('区分图片与程序图标来源', () => {
    expect(isIconImagePath('C:/icons/a.webp')).toBe(true);
    expect(isIconImagePath('C:/Apps/a.exe')).toBe(false);
    expect(isIconSourcePath('C:/Apps/a.exe')).toBe(true);
    expect(isIconSourcePath('C:/Apps/a.lnk')).toBe(true);
    expect(isIconSourcePath('C:/docs/a.txt')).toBe(false);
  });

  it('只认磁盘上的绝对路径', () => {
    expect(isAbsoluteFilePath('C:\\Users\\yile\\a.png')).toBe(true);
    expect(isAbsoluteFilePath('D:/icons/a.ico')).toBe(true);
    expect(isAbsoluteFilePath('\\\\nas\\share\\a.png')).toBe(true);
    expect(isAbsoluteFilePath('a.png')).toBe(false);
  });

  it('物理坐标换算成 CSS 像素，非法坐标返回 null', () => {
    expect(toCssPoint(0, 0)).toEqual({ x: 0, y: 0 });
    expect(toCssPoint(undefined, 10)).toBeNull();
  });

  it('取文件名用于提示文案', () => {
    expect(iconDropDisplayName('C:\\tmp\\logo.png')).toBe('logo.png');
    expect(iconDropDisplayName('/tmp/logo.png')).toBe('logo.png');
    expect(iconDropDisplayName('logo.png')).toBe('logo.png');
  });

  it('落点没人接时不吃掉这次拖入', () => {
    expect(consumeIconDrop({ paths: ['C:\\tmp\\logo.png'], point: { x: 1, y: 1 } })).toBe(false);
    expect(consumeIconDrop({ paths: ['C:\\tmp\\logo.png'], point: null })).toBe(false);
  });

  it('图标框接住后同一次拖拽不会重复处理', () => {
    const handler = vi.fn(() => true);
    const unregister = registerIconDropHandler(handler);
    const request = { paths: ['C:\\tmp\\logo.png'], point: { x: 24, y: 36 } };
    expect(consumeIconDrop(request)).toBe(true);
    expect(consumeIconDrop(request)).toBe(true);
    expect(handler).toHaveBeenCalledTimes(1);
    unregister();
    expect(consumeIconDrop(request)).toBe(false);
  });
});
