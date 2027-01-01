import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const groupMenu = read('../../components/ContextMenu/GroupContextMenu.tsx');
const directoryMenu = read('../../components/ContextMenu/DirectoryContextMenu.tsx');
const areaMenu = read('../../components/ContextMenu/AreaContextMenu.tsx');
const itemMenu = read('../../components/ContextMenu/ItemContextMenu.tsx');
const htmlPageMenu = read('../../components/ContextMenu/HtmlPageContextMenu.tsx');
const settingsMenu = read('../../components/Settings/ContextMenuSettingsSection.tsx');

function count(text: string, pattern: string) {
  return text.split(pattern).length - 1;
}

describe('V301 context-menu organization', () => {
  it('gives parent and child directory menus an object heading and category sections', () => {
    expect(groupMenu).toContain('context-menu-object-heading');
    expect(groupMenu).toContain('剪贴板与复制');
    expect(groupMenu).toContain('父目录与子目录结构');
    expect(groupMenu).toContain('危险操作');

    expect(directoryMenu).toContain('context-menu-object-heading');
    expect(directoryMenu).toContain('当前子目录专用操作');
    expect(directoryMenu).toContain('名称与外观');
    expect(directoryMenu).toContain('链接状态');
  });

  it('keeps sidebar blank-area and content blank-area ownership separate', () => {
    expect(areaMenu).toContain('SIDEBAR_AREA_ITEM_IDS');
    expect(areaMenu).toContain("isSidebarMenu ? '目录结构' : '添加内容'");
    expect(areaMenu).toContain('当前页面视图');
    expect(areaMenu).toContain('全局视图');
  });

  it('labels item categories and avoids a duplicate text edit action', () => {
    expect(itemMenu).toContain('itemScopeLabel');
    expect(itemMenu).toContain('开始菜单项目');
    expect(itemMenu).toContain('映射文件项目');
    expect(itemMenu).toContain('真实文件操作');
    expect(count(itemMenu, '<span>编辑文本</span>')).toBe(1);
  });

  it('organizes HTML page cards as a distinct project category', () => {
    expect(htmlPageMenu).toContain('项目 · HTML 页面');
    expect(htmlPageMenu).toContain('卡片管理');
    expect(htmlPageMenu).toContain('复制');
    expect(htmlPageMenu).toContain('危险操作');
  });

  it('documents menu ownership by screen position in settings', () => {
    expect(settingsMenu).toContain('菜单位置说明');
    expect(settingsMenu).toContain('顶栏父目录标签');
    expect(settingsMenu).toContain('侧栏空白处');
    expect(settingsMenu).toContain('内容区空白处');
    expect(settingsMenu).toContain('项目 / HTML 卡片');
  });
});
