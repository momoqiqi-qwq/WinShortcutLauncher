import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '../../appStore';

/**
 * v243: 删除页面卡片后，那张卡留下的改名 / 颜色 / 隐藏 / 尺寸 / 排序占位要一起消失。
 *
 * 不清的话，同名页面（尤其是 index.html）以后再解压回目录，会直接继承旧设定 ——
 * 用户看到的就是「删掉的卡片又自己长回来了，还带着上次的名字」。
 */
describe('删除页面后清理卡片配置', () => {
  beforeEach(() => useAppStore.getState().resetAll());
  afterEach(() => useAppStore.getState().resetAll());

  function addHtmlDirectory() {
    const group = useAppStore.getState().groups.find((entry) => entry.id === 'group_default')!;
    return useAppStore.getState().addDirectory(group.id, 'HTML', 'html');
  }

  function directoryOf(id: string) {
    return useAppStore.getState().groups.flatMap((group) => group.directories).find((entry) => entry.id === id)!;
  }

  it('只清被删那张卡的配置，别的卡片原样保留', () => {
    const id = addHtmlDirectory();
    const store = useAppStore.getState();
    const dead = 'C:/pages/a.html';
    const alive = 'C:/pages/b.html';
    store.setHtmlPageName(id, dead, '首页 A');
    store.setHtmlPageColor(id, dead, '#ff0000');
    store.setHtmlPageHidden(id, dead, true);
    store.setHtmlCardSize(id, dead, { width: 400, height: 300 });
    store.setHtmlPageName(id, alive, 'B 页');
    store.setHtmlPageColor(id, alive, '#00ff00');
    store.setHtmlCardSize(id, alive, { width: 500, height: 350 });
    store.reorderHtmlPages(id, [dead, alive]);

    useAppStore.getState().forgetHtmlPageConfig(id, dead);

    const directory = directoryOf(id);
    expect(directory.htmlNames).toEqual({ [alive]: 'B 页' });
    expect(directory.htmlColors).toEqual({ [alive]: '#00ff00' });
    expect(directory.htmlHidden).toBeUndefined();
    expect(directory.htmlCards).toEqual({ [alive]: { width: 500, height: 350 } });
    expect(directory.htmlOrder).toEqual([alive]);
  });

  it('清空最后一项时字段整体消失，空路径和无关目录都不动', () => {
    const id = addHtmlDirectory();
    const dead = 'C:/pages/a.html';
    useAppStore.getState().setHtmlPageName(id, dead, 'A');
    useAppStore.getState().forgetHtmlPageConfig(id, dead);
    expect(directoryOf(id).htmlNames).toBeUndefined();
    expect(directoryOf(id)).not.toHaveProperty('htmlNames');

    const before = useAppStore.getState().groups;
    useAppStore.getState().forgetHtmlPageConfig(id, '   ');
    expect(useAppStore.getState().groups).toBe(before);

    const group = useAppStore.getState().groups.find((entry) => entry.id === 'group_default')!;
    const other = useAppStore.getState().addDirectory(group.id, '普通目录', 'normal');
    useAppStore.getState().forgetHtmlPageConfig(other, dead);
    expect(directoryOf(other)).toBe(useAppStore.getState().groups
      .flatMap((entry) => entry.directories)
      .find((entry) => entry.id === other));
  });
});
