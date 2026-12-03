import { describe, expect, it, vi } from 'vitest';
import type { AppConfig, DisplaySettings, WindowControlId } from '../../types';
import { resolveWindowControlOrder } from '../windowControls';

/** V267：右键隐藏按钮的公共逻辑 —— 不让最后一件按钮也藏掉、跨配置批量写入要逐份读改写。 */
const store = vi.hoisted(() => ({
  profiles: [] as { id: string; name: string }[],
  configs: new Map<string, unknown>(),
  saves: [] as string[],
  failIds: new Set<string>(),
}));

vi.mock('../configProfiles', () => ({
  listConfigProfiles: async () => store.profiles.slice(),
  getConfigProfileConfig: async (id: string) => {
    if (store.failIds.has(id)) throw new Error('boom');
    return (store.configs.get(id) ?? null) as AppConfig | null;
  },
  saveConfigProfileConfig: async (id: string, config: AppConfig) => {
    store.configs.set(id, config);
    store.saves.push(id);
    return { id };
  },
}));

const mod = await import('../windowControlVisibility');

function makeConfig(display: Partial<DisplaySettings>, extra: Partial<AppConfig> = {}): AppConfig {
  return {
    groups: extra.groups ?? [{ id: 'g1', name: '工具' }],
    theme: extra.theme ?? 'midnight',
    display: display as DisplaySettings,
    behavior: extra.behavior ?? { alwaysOnTop: false },
  } as unknown as AppConfig;
}

const ALL: WindowControlId[] = resolveWindowControlOrder();

describe('windowControlVisibility', () => {
  it('addHiddenWindowControl 追加且不重复', () => {
    expect(mod.addHiddenWindowControl([], 'pin')).toEqual(['pin']);
    expect(mod.addHiddenWindowControl(['pin'], 'pin')).toEqual(['pin']);
    expect(mod.addHiddenWindowControl(['pin'], 'close')).toEqual(['pin', 'close']);
    expect(mod.addHiddenWindowControl(null, 'close')).toEqual(['close']);
  });

  it('removeWindowControl 摘掉指定项，其余顺序不变', () => {
    expect(mod.removeHiddenWindowControl(['pin', 'close'], 'pin')).toEqual(['close']);
    expect(mod.removeHiddenWindowControl(null, 'pin')).toEqual([]);
  });

  it('visibleWindowControls 按顶栏顺序过滤隐藏项，并补全缺失按钮', () => {
    const visible = mod.visibleWindowControls(['settings', 'search'], ['search']);
    expect(visible[0]).toBe('settings');
    expect(visible).not.toContain('search');
    expect(visible).toHaveLength(12);
  });

  it('最后一个可见按钮不许藏（否则没有入口再打开设置）', () => {
    const onlyOneLeft = ALL.slice(1);
    expect(mod.canHideWindowControl(ALL[0], ALL, onlyOneLeft)).toBe(false);
    expect(mod.canHideWindowControl(ALL[0], ALL, ALL.slice(2))).toBe(true);
    // 已经藏着的按钮也不该再藏一次。
    expect(mod.canHideWindowControl(ALL[1], ALL, onlyOneLeft)).toBe(false);
  });

  it('跨配置写入：只有需要的配置被写，已藏过的算 skipped', async () => {
    store.profiles = [{ id: 'p1', name: '默认' }, { id: 'p2', name: '工作' }, { id: 'p3', name: '测试' }];
    store.configs.clear();
    store.saves.length = 0;
    store.failIds.clear();
    store.configs.set('p1', makeConfig({ windowControlHidden: [] }));
    store.configs.set('p2', makeConfig({ windowControlHidden: ['pin'] }));
    store.configs.set('p3', makeConfig({ windowControlHidden: [] }));

    const result = await mod.hideWindowControlInOtherConfigProfiles('pin', { skipProfileId: 'p1' });

    expect(result).toEqual({ total: 2, updated: 1, skipped: 1, failed: 0 });
    expect(store.saves).toEqual(['p3']);
    const saved = store.configs.get('p3') as AppConfig;
    expect(saved.display.windowControlHidden).toEqual(['pin']);
    // 别把整份配置写坏：其它键原样保留。
    expect(saved.theme).toBe('midnight');
    expect(saved.groups).toHaveLength(1);
  });

  it('当前配置永远不在这里被写（它走 store）', async () => {
    store.profiles = [{ id: 'current', name: '当前' }, { id: 'other', name: '其它' }];
    store.configs.clear();
    store.saves.length = 0;
    store.failIds.clear();
    store.configs.set('current', makeConfig({ windowControlHidden: [] }));
    store.configs.set('other', makeConfig({ windowControlHidden: [] }));

    await mod.hideWindowControlInOtherConfigProfiles('image', { skipProfileId: 'current' });
    expect(store.saves).toEqual(['other']);
  });

  it('藏完就一个不剩的配置直接跳过，不写', async () => {
    store.profiles = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
    store.configs.clear();
    store.saves.length = 0;
    store.failIds.clear();
    store.configs.set('b', makeConfig({ windowControlHidden: ALL.slice(1) }));

    const result = await mod.hideWindowControlInOtherConfigProfiles(ALL[0], { skipProfileId: 'a' });
    expect(result).toEqual({ total: 1, updated: 0, skipped: 1, failed: 0 });
    expect(store.saves).toEqual([]);
  });

  it('单份读失败只记 failed，继续处理下一份', async () => {
    store.profiles = [{ id: 'bad', name: '坏' }, { id: 'good', name: '好' }];
    store.configs.clear();
    store.saves.length = 0;
    store.failIds.clear();
    store.failIds.add('bad');
    store.configs.set('good', makeConfig({ windowControlHidden: [] }));

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await mod.hideWindowControlInOtherConfigProfiles('transfer', { skipProfileId: null });
    warn.mockRestore();

    expect(result).toEqual({ total: 2, updated: 1, skipped: 0, failed: 1 });
    expect(store.saves).toEqual(['good']);
  });
});
