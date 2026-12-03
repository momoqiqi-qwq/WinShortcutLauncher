import { describe, expect, it } from 'vitest';
import { copiedTextNotice, isPreviewTitleDrag } from '../imageViewerInteraction';

describe('图片标题栏移动', () => {
  const event = { button: 0, detail: 2, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };

  it('只允许左键双击的第二次按下启动移动', () => {
    expect(isPreviewTitleDrag(event)).toBe(true);
    expect(isPreviewTitleDrag({ ...event, detail: 1 })).toBe(false);
    expect(isPreviewTitleDrag({ ...event, detail: 3 })).toBe(false);
    expect(isPreviewTitleDrag({ ...event, button: 2 })).toBe(false);
  });

  it('快捷键修饰下不启动窗口移动', () => {
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey'] as const) {
      expect(isPreviewTitleDrag({ ...event, [modifier]: true })).toBe(false);
    }
  });
});

describe('复制内容提醒', () => {
  it('保留实际复制内容的换行与空格', () => {
    const text = 'ICCID: 123\n我的组合';
    expect(copiedTextNotice(text)).toBe(`已复制 15 个字符：\n${text}`);
  });

  it('按完整Unicode字符计数并保留完整长内容', () => {
    expect(copiedTextNotice('😀 A')).toBe('已复制 3 个字符：\n😀 A');
    const text = '文字'.repeat(500);
    expect(copiedTextNotice(text)).toBe(`已复制 1000 个字符：\n${text}`);
  });
});
