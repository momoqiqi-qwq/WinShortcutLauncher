import { describe, expect, it } from 'vitest';
import type { Directory } from '../../types';
import {
  isHtmlPageHidden,
  moveVisibleHtmlPage,
  normalizeHtmlOrder,
  resolveHtmlPageColor,
  resolveHtmlPageName,
  resolveHtmlView,
  sortHtmlPages,
  type HtmlPage,
} from '../htmlFolder';

function page(path: string, stem: string): HtmlPage {
  return {
    name: `${stem}.html`,
    stem,
    path,
    extension: 'html',
    relative: `${stem}.html`,
    directory: '',
    isIndex: stem === 'index',
  };
}

function directory(overrides: Partial<Directory> = {}): Directory {
  return { id: 'dir-1', name: 'HTML', order: 0, kind: 'html', items: [], ...overrides };
}

describe('HTML 卡片显示名与颜色（v175）', () => {
  it('没改过名时用文件名（不含扩展名）', () => {
    expect(resolveHtmlPageName(directory(), page('C:\\a\\index.html', 'index'))).toBe('index');
  });

  it('改过名就用改过的名字，空白名回退到文件名', () => {
    const dir = directory({ htmlNames: { 'C:\\a\\index.html': '  首页  ' } });
    expect(resolveHtmlPageName(dir, page('C:\\a\\index.html', 'index'))).toBe('首页');
    expect(resolveHtmlPageName(directory({ htmlNames: { 'C:\\a\\index.html': '   ' } }), page('C:\\a\\index.html', 'index'))).toBe('index');
  });

  it('颜色按绝对路径命中，没上色返回 undefined', () => {
    const dir = directory({ htmlColors: { 'C:\\a\\index.html': '#8b5cf6' } });
    expect(resolveHtmlPageColor(dir, page('C:\\a\\index.html', 'index'))).toBe('#8b5cf6');
    expect(resolveHtmlPageColor(dir, page('C:\\a\\about.html', 'about'))).toBeUndefined();
    expect(resolveHtmlPageColor(directory(), page('C:\\a\\index.html', 'index'))).toBeUndefined();
  });

  it('目录显示设置缺字段时补默认值（递归扫描默认开）', () => {
    const view = resolveHtmlView(directory());
    expect(view.recursive).toBe(true);
    expect(view.preview).toBe(true);
    expect(view.previewScale).toBe('fit');
  });
});

describe('HTML 卡片隐藏（v196）', () => {
  it('按绝对路径判断隐藏，没记录的卡片默认可见', () => {
    const dir = directory({ htmlHidden: { 'C:\\a\\index.html': true } });
    expect(isHtmlPageHidden(dir, 'C:\\a\\index.html')).toBe(true);
    expect(isHtmlPageHidden(dir, 'C:\\a\\about.html')).toBe(false);
    expect(isHtmlPageHidden(directory(), 'C:\\a\\index.html')).toBe(false);
  });

  it('「显示隐藏项目」默认关闭，打开后记住在目录设置里', () => {
    expect(resolveHtmlView(directory()).showHidden).toBe(false);
    expect(resolveHtmlView(directory({ htmlView: { showHidden: true } })).showHidden).toBe(true);
  });
});

describe('HTML 卡片手动排序', () => {
  const pages = ['a', 'b', 'c', 'd'].map((name) => page(`${name}.html`, name));

  it('恢复保存顺序，忽略已删除页面，将新页面追加到后面', () => {
    expect(sortHtmlPages(pages, ['c.html', 'removed.html', 'a.html']).map((entry) => entry.path))
      .toEqual(['c.html', 'a.html', 'b.html', 'd.html']);
    expect(sortHtmlPages(pages)).toBe(pages);
  });

  it('跨行向后和向前移动，仅改变可见页面的槽位', () => {
    expect(moveVisibleHtmlPage(pages, ['a.html', 'c.html', 'd.html'], 'a.html', 'd.html'))
      .toEqual(['c.html', 'b.html', 'd.html', 'a.html']);
    expect(moveVisibleHtmlPage(pages, ['a.html', 'c.html', 'd.html'], 'd.html', 'a.html'))
      .toEqual(['d.html', 'b.html', 'a.html', 'c.html']);
    expect(moveVisibleHtmlPage(pages, ['a.html', 'c.html'], 'b.html', 'a.html'))
      .toEqual(pages.map((entry) => entry.path));
  });

  it('清理无效顺序值和重复路径', () => {
    expect(normalizeHtmlOrder([' c.html ', null, '', 5, 'c.html', 'a.html']))
      .toEqual(['c.html', 'a.html']);
    expect(normalizeHtmlOrder('broken')).toBeUndefined();
    expect(normalizeHtmlOrder([])).toBeUndefined();
  });
});
