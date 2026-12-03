import { DEFAULT_WINDOW_CONTROL_ORDER } from '../stores/appStore/defaults';
import type { WindowControlId } from '../types';

export type WindowControlEntry = {
  id: WindowControlId;
  label: string;
  hint?: string;
};

/**
 * V264：右上角功能按钮的「名字表」。
 * 顺序不在表里写死，一律由 DEFAULT_WINDOW_CONTROL_ORDER 决定 ——
 * 设置页的开关列表、「显示 → 右上角功能按钮」上方的实时预览、顶栏的按钮都读同一份。
 */
const WINDOW_CONTROL_META: Record<WindowControlId, { label: string; hint?: string }> = {
  search: { label: '全局搜索' },
  transfer: { label: '文件中转站' },
  linkDrop: { label: 'Link Drop 收件箱', hint: '接收 Chrome 扩展「Yue Link Drop」发过来的标签页与书签' },
  image: { label: '图片预览' },
  profiles: { label: '多配置', hint: '管理多个独立配置并切换当前配置' },
  multiAccount: { label: '多账号', hint: '把同一网址批量分配到 Chrome / Floorp 等浏览器 Profile' },
  sortGroups: { label: '父目录 A-Z 排列', hint: '点击先保存当前顺序并按字母排列，再点一次还原之前的顺序' },
  add: { label: '新增父目录' },
  settingsQuick: { label: '设置快捷入口', hint: '打开常用子设置菜单' },
  settings: { label: '设置' },
  pin: { label: '置顶钉子' },
  minimize: { label: '最小化' },
  close: { label: '关闭' },
};

export const WINDOW_CONTROL_ENTRIES: WindowControlEntry[] = DEFAULT_WINDOW_CONTROL_ORDER.map((id) => ({
  id,
  label: WINDOW_CONTROL_META[id].label,
  hint: WINDOW_CONTROL_META[id].hint,
}));

/**
 * 把存下来的顺序补全成「13 个按钮都在、顺序与顶栏一致」的列表。
 * 缺失的按钮插在「默认顺序里它前面最近的那个已存在按钮」后面，与顶栏实现完全相同；
 * 未知 / 重复的 id 直接丢掉。设置页的实时预览必须用这个函数，否则会和顶栏顺序对不上。
 */
export function resolveWindowControlOrder(order?: readonly WindowControlId[] | null): WindowControlId[] {
  const next: WindowControlId[] = [];
  for (const id of order ?? []) {
    if (DEFAULT_WINDOW_CONTROL_ORDER.includes(id) && !next.includes(id)) next.push(id);
  }
  for (const id of DEFAULT_WINDOW_CONTROL_ORDER) {
    if (next.includes(id)) continue;
    const defaultIndex = DEFAULT_WINDOW_CONTROL_ORDER.indexOf(id);
    const previous = DEFAULT_WINDOW_CONTROL_ORDER.slice(0, defaultIndex).reverse().find((candidate) => next.includes(candidate));
    if (previous) next.splice(next.indexOf(previous) + 1, 0, id);
    else next.push(id);
  }
  return next;
}
