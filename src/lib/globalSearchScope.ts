/**
 * V234: 全局搜索输入框右上角的两个筛选开关（「全配置」「便签正文」）记住上次状态。
 *
 * V208 / V226 的设计是「一次性筛选」：面板每次打开都回到关闭状态，用一次就得重新点一遍。
 * 现在把这两个开关的状态单独存在 localStorage（跟快捷设置、设置面板折叠状态同一套存法），
 * 关掉面板、重启程序都保持；真正的搜索结果与索引缓存不受影响。
 *
 * 只存两个布尔值，读盘一律做布尔归一化 —— 旧值、手改的脏数据、存储被禁用都按默认（关）处理。
 */

/** V276: 结果区两种排法 —— 一行一条的列表，铺成多行多列的宫格。 */
export type GlobalSearchResultView = 'list' | 'grid';

export interface GlobalSearchScopeFilters {
  /** 「全配置」开关：把其它配置里的父目录、子目录、便签和项目一起搜。 */
  allProfiles: boolean;
  /** 「便签正文」开关：只保留便签条目。 */
  notesOnly: boolean;
  /** 结果视图：列表（默认）或宫格。 */
  resultView: GlobalSearchResultView;
}

export const GLOBAL_SEARCH_SCOPE_STORAGE_KEY = 'yue-launcher-global-search-scope-v1';

export function defaultGlobalSearchScopeFilters(): GlobalSearchScopeFilters {
  return { allProfiles: false, notesOnly: false, resultView: 'list' };
}

export function normalizeGlobalSearchScopeFilters(value?: Partial<GlobalSearchScopeFilters> | null): GlobalSearchScopeFilters {
  return {
    allProfiles: value?.allProfiles === true,
    notesOnly: value?.notesOnly === true,
    // 只认 'grid'，其余（旧配置、手改的脏值）一律回列表。
    resultView: value?.resultView === 'grid' ? 'grid' : 'list',
  };
}

/** 读上次的开关状态；存储不可用 / 内容损坏时退回「两个都关」。 */
export function readGlobalSearchScopeFilters(): GlobalSearchScopeFilters {
  try {
    const raw = localStorage.getItem(GLOBAL_SEARCH_SCOPE_STORAGE_KEY);
    if (!raw) return defaultGlobalSearchScopeFilters();
    return normalizeGlobalSearchScopeFilters(JSON.parse(raw) as Partial<GlobalSearchScopeFilters> | null);
  } catch {
    return defaultGlobalSearchScopeFilters();
  }
}

/** 合并写入（只改传进来的键），返回写完后的完整状态 —— 写盘失败也不影响界面。 */
export function writeGlobalSearchScopeFilters(patch: Partial<GlobalSearchScopeFilters>): GlobalSearchScopeFilters {
  const next = normalizeGlobalSearchScopeFilters({ ...readGlobalSearchScopeFilters(), ...patch });
  try {
    localStorage.setItem(GLOBAL_SEARCH_SCOPE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 存储被禁用 / 配额满：界面照旧用内存里的状态，下次启动回到默认。
  }
  return next;
}
