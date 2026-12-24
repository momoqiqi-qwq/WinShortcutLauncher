import { describe, expect, it } from 'vitest';
import { canCopyPaletteEntry, canLocatePaletteEntry, getPaletteEntryCopyText } from '../commandPalette';
import type { PaletteEntry } from '../commandPalette';
import type { ShortcutItem } from '../../types';

function entry(overrides: Partial<PaletteEntry> = {}): PaletteEntry {
  return {
    id: 'item:a',
    kind: 'item',
    title: '虚拟机',
    subtitle: 'CTF / 虚拟机',
    keywords: [],
    usageKey: 'item:a',
    ...overrides,
  };
}

function item(overrides: Partial<ShortcutItem> = {}): ShortcutItem {
  return {
    id: 'a',
    name: '虚拟机',
    path: 'D:\\VM\\centos',
    type: 'folder',
    order: 0,
    ...overrides,
  };
}

describe('v275 全局搜索结果的「复制」取值', () => {
  it('项目复制路径', () => {
    expect(getPaletteEntryCopyText(entry({ item: item() }))).toBe('D:\\VM\\centos');
  });

  it('网址项目复制链接本身', () => {
    const url = entry({ item: item({ type: 'url', path: 'https://example.com/a?b=1' }) });
    expect(getPaletteEntryCopyText(url)).toBe('https://example.com/a?b=1');
  });

  it('文本框项目复制正文，正文空时退回名字', () => {
    const withText = entry({
      kind: 'item',
      title: '备忘',
      item: item({ type: 'text', path: '', textBox: { text: '今晚 8 点开会', width: 200, height: 120 } as ShortcutItem['textBox'] }),
    });
    expect(getPaletteEntryCopyText(withText)).toBe('今晚 8 点开会');
    const emptyText = entry({
      kind: 'item',
      title: '空文本框',
      item: item({ type: 'text', path: '', textBox: { text: '   ', width: 200, height: 120 } as ShortcutItem['textBox'] }),
    });
    expect(getPaletteEntryCopyText(emptyText)).toBe('空文本框');
  });

  it('路径缺失时项目退回名字，不留空串', () => {
    expect(getPaletteEntryCopyText(entry({ title: '没有路径', item: item({ path: '' }) }))).toBe('没有路径');
  });

  it('便签复制正文，优先用完整搜索文本', () => {
    const note = entry({ kind: 'note', title: '便签正文：周报', detail: '短预览', searchText: '完整正文' });
    expect(getPaletteEntryCopyText(note)).toBe('完整正文');
    expect(getPaletteEntryCopyText(entry({ kind: 'note', title: '便签', detail: '只有预览' }))).toBe('只有预览');
  });

  it('父目录 / 子目录没有可复制的路径，退回名字', () => {
    expect(getPaletteEntryCopyText(entry({ kind: 'group', title: 'CTF', id: 'group:1' }))).toBe('CTF');
    expect(getPaletteEntryCopyText(entry({ kind: 'directory', title: '虚拟机', id: 'directory:1' }))).toBe('虚拟机');
  });

  it('脏输入返回空串，不炸', () => {
    expect(getPaletteEntryCopyText(null as unknown as PaletteEntry)).toBe('');
  });
});

describe('v275 哪些结果带「复制 / 转跳」按钮', () => {
  it('项目、父目录、子目录、便签都有', () => {
    for (const kind of ['item', 'group', 'directory', 'note'] as const) {
      expect(canLocatePaletteEntry(entry({ kind }))).toBe(true);
      expect(canCopyPaletteEntry(entry({ kind }))).toBe(true);
    }
  });

  it('设置、命令、主题、字体没有树位置，不出这两个按钮', () => {
    for (const kind of ['setting', 'command', 'theme', 'font'] as const) {
      expect(canLocatePaletteEntry(entry({ kind }))).toBe(false);
      expect(canCopyPaletteEntry(entry({ kind }))).toBe(false);
    }
  });
});
