import type { DisplaySettings, WindowControlId } from '../types';
import {
  getConfigProfileConfig,
  listConfigProfiles,
  saveConfigProfileConfig,
} from './configProfiles';
import { resolveWindowControlOrder } from './windowControls';

/**
 * V267：右上角功能按钮的「隐藏」逻辑。
 *
 * 顶栏右键某个按钮 → 隐藏它，作用域两档：
 *  - 当前配置：顶栏直接 updateDisplay，本文件不参与（避免刚改的内存态被旧存档覆盖）；
 *  - 所有配置：当前配置照旧走 store，**其余配置**交给 hideWindowControlInOtherConfigProfiles
 *    逐个「读整份配置 → 只改 display.windowControlHidden → 写回」，别的键一个都不碰。
 *
 * 多配置存在 IndexedDB 里（src/lib/configProfiles.ts），每份配置各自带一份 display，
 * 所以「所有配置」必须真的把每一份都写一遍，不能只改当前这份。
 */

export function isWindowControlHidden(
  hidden: readonly WindowControlId[] | null | undefined,
  id: WindowControlId,
) {
  return Boolean(hidden?.includes(id));
}

/** 追加到隐藏列表末尾；已经藏过就原样返回（不产生重复项）。 */
export function addHiddenWindowControl(
  hidden: readonly WindowControlId[] | null | undefined,
  id: WindowControlId,
): WindowControlId[] {
  const next = Array.from(hidden ?? []);
  return next.includes(id) ? next : [...next, id];
}

/** 从隐藏列表里摘掉一个（设置页「全部显示」之类的入口可以复用）。 */
export function removeHiddenWindowControl(
  hidden: readonly WindowControlId[] | null | undefined,
  id: WindowControlId,
): WindowControlId[] {
  return Array.from(hidden ?? []).filter((entry) => entry !== id);
}

/** 按顶栏顺序 + 隐藏列表，算出真正渲染出来的按钮（顺序规则与顶栏同一份实现）。 */
export function visibleWindowControls(
  order: readonly WindowControlId[] | null | undefined,
  hidden: readonly WindowControlId[] | null | undefined,
): WindowControlId[] {
  const hiddenSet = new Set(hidden ?? []);
  return resolveWindowControlOrder(order).filter((id) => !hiddenSet.has(id));
}

/**
 * 还能不能藏这个按钮。
 *
 * 挡的是「把最后一个可见按钮也藏掉」——那时设置齿轮、右键菜单入口全都消失，
 * 用户就没有任何界面入口把按钮找回来了（只能手改配置文件）。
 */
export function canHideWindowControl(
  id: WindowControlId,
  order: readonly WindowControlId[] | null | undefined,
  hidden: readonly WindowControlId[] | null | undefined,
) {
  const visible = visibleWindowControls(order, hidden);
  return visible.includes(id) && visible.length > 1;
}

export interface HideWindowControlInOtherProfilesResult {
  /** 除当前配置外的配置数量。 */
  total: number;
  /** 真的写进去了几份。 */
  updated: number;
  /** 跳过：之前就藏过，或藏完就没按钮了。 */
  skipped: number;
  /** 读/写失败（单份失败不影响其它份）。 */
  failed: number;
}

/**
 * 把按钮藏进「除当前配置以外的每一份配置」。
 *
 * 单份读写失败只记一笔 failed，继续下一份 —— 多配置里一份坏记录不该让整次操作作废。
 * 当前配置由调用方用 store 的 updateDisplay 处理，这里按 skipProfileId 跳过。
 */
export async function hideWindowControlInOtherConfigProfiles(
  id: WindowControlId,
  options: { skipProfileId?: string | null } = {},
): Promise<HideWindowControlInOtherProfilesResult> {
  const result: HideWindowControlInOtherProfilesResult = { total: 0, updated: 0, skipped: 0, failed: 0 };
  const skipId = options.skipProfileId ?? null;
  const profiles = await listConfigProfiles();
  const targets = profiles.filter((profile) => profile.id !== skipId);
  result.total = targets.length;

  for (const profile of targets) {
    try {
      const config = await getConfigProfileConfig(profile.id);
      if (!config) {
        result.failed += 1;
        continue;
      }
      const display = (config.display ?? {}) as Partial<DisplaySettings>;
      if (isWindowControlHidden(display.windowControlHidden, id)
        || !canHideWindowControl(id, display.windowControlOrder, display.windowControlHidden)) {
        result.skipped += 1;
        continue;
      }
      await saveConfigProfileConfig(profile.id, {
        ...config,
        display: {
          ...display,
          windowControlHidden: addHiddenWindowControl(display.windowControlHidden, id),
        } as DisplaySettings,
      });
      result.updated += 1;
    } catch (error) {
      // 一份配置写失败不该拖累其它配置，记数后继续。
      console.warn('[windowControlVisibility] 写入配置失败', profile.id, error);
      result.failed += 1;
    }
  }
  return result;
}
