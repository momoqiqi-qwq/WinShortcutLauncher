/**
 * v266: 会被写进配置文件的切片 —— 与 exportConfig() 返回的键一一对应。
 *
 * store 里还有一大堆纯界面状态（选中项、多选模式、剪贴板、当前焦点导航项……
 * 见 configSlice 的 selectedItemIds / multiSelectMode / itemClipboard /
 * selectedNavTarget / settingsOpen 等）。以前只要 store 有任何变化都会重置
 * 700ms 的自动保存定时器，然后跑一次 exportConfig()（内含 normalizeGroups
 * 全量归一化）+ 整份配置的 JSON.stringify，最后才发现内容没变、被
 * skipIfUnchanged 丢掉 —— 选中/取消选中一个图标就白做一次全量序列化。
 *
 * 现在只有下面这些键真的换了引用才排保存；纯界面操作不再触发。
 */
const PERSISTED_CONFIG_KEYS = [
  'groups',
  'theme',
  'display',
  'behavior',
  'browserRouter',
  'multiAccount',
  'windowState',
  'autoSave',
  'githubBackup',
  'transferItems',
  'imageBrowserItems',
  'globalSearch',
  'transferStation',
  'imageBrowser',
  'notes',
  'rainbow',
  'experience',
  'shortcuts',
  'commandUsage',
] as const;

export function touchesPersistedConfig(
  next: Record<string, unknown>,
  prev: Record<string, unknown>,
) {
  if (!next || !prev) return true;
  for (const key of PERSISTED_CONFIG_KEYS) {
    if (next[key] !== prev[key]) return true;
  }
  return false;
}
