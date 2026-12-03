import { normalizeExperience } from '../../../lib/experienceSettings';
import { normalizeShortcutSettings } from '../../../lib/keyboardShortcuts';
import { normalizeCommandUsage } from '../../../lib/commandUsage';
import { normalizeGlobalSearchSettings } from '../../../lib/globalSearchSettings';
import { normalizeBrowserRouter } from '../../../lib/browserRouter';
import {
  DEFAULT_GLOBAL_SEARCH_SETTINGS,
  DEFAULT_TRANSFER_STATION_SETTINGS,
} from '../../../utils/v16Types';
import {
  cloneConfig,
  defaultAutoSave,
  defaultGitHubBackup,
  defaultWindowState,
} from '../defaults';
import {
  getFirstDirectory,
  normalizeBehavior,
  normalizeDisplay,
  normalizeGroups,
  normalizeImageBrowserSettings,
  normalizeMultiAccountSettings,
  normalizeNoteSettings,
  normalizeRainbow,
  normalizeWindowOpacity,
} from '../normalizers';
import type { AppSliceCreator, ConfigSlice } from '../types';

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : {};
}

export const createConfigSlice: AppSliceCreator<ConfigSlice> = (set, get) => ({
  importConfig: (configValue, options) => set((state) => {
    const config = asRecord(configValue);
    const groups = normalizeGroups(config.groups, cloneConfig().groups);
    const first = getFirstDirectory(groups, { normalized: true });
    // V202: 切换配置时保留「项目剪贴板」—— 复制过的项目切到别的配置还能直接粘贴。
    // 剪贴板里存的是快照（snapshotShortcutItems），跨配置粘贴走克隆、生成新 id，不会撞 id。
    // 剪切（Ctrl+X）跨配置没有移动语义可依：源目录留在原配置里，所以一律降级成复制，
    // 用户在新配置里粘到的是一份副本，原配置里的项目原封不动。
    const keepClipboard = options?.keepItemClipboard === true && state.itemClipboard.length > 0;
    return {
      groups,
      theme: typeof config.theme === 'string' && config.theme.trim() ? config.theme.trim() : 'dark-soft',
      display: normalizeDisplay(config.display as never),
      behavior: normalizeBehavior(config.behavior as never),
      browserRouter: normalizeBrowserRouter(config.browserRouter, asRecord(config.behavior).urlOpenMode),
      multiAccount: normalizeMultiAccountSettings(config.multiAccount),
      windowState: {
        ...defaultWindowState,
        ...asRecord(config.windowState),
        opacity: normalizeWindowOpacity(asRecord(config.windowState).opacity, defaultWindowState.opacity),
      },
      autoSave: { ...defaultAutoSave, ...asRecord(config.autoSave) },
      githubBackup: { ...defaultGitHubBackup, ...asRecord(config.githubBackup) },
      transferItems: Array.isArray(config.transferItems) ? config.transferItems : [],
      imageBrowserItems: Array.isArray(config.imageBrowserItems) ? config.imageBrowserItems : [],
      globalSearch: normalizeGlobalSearchSettings({ ...DEFAULT_GLOBAL_SEARCH_SETTINGS, ...asRecord(config.globalSearch) }),
      transferStation: { ...DEFAULT_TRANSFER_STATION_SETTINGS, ...asRecord(config.transferStation) },
      imageBrowser: normalizeImageBrowserSettings(config.imageBrowser as never),
      notes: normalizeNoteSettings(config.notes as never),
      rainbow: normalizeRainbow(config.rainbow as never),
      experience: normalizeExperience(config.experience as never),
      shortcuts: normalizeShortcutSettings(config.shortcuts as never),
      commandUsage: normalizeCommandUsage(asRecord(config.commandUsage)),
      activeGroupId: first.groupId,
      activeDirectoryId: first.directoryId,
      selectedItemIds: [],
      multiSelectMode: false,
      itemClipboard: keepClipboard ? state.itemClipboard : [],
      itemClipboardMode: 'copy',
      selectedNavTarget: null,
      settingsOpen: get().settingsOpen,
    };
  }),
  exportConfig: () => {
    const state = get();
    return {
      groups: normalizeGroups(state.groups),
      theme: state.theme,
      display: state.display,
      behavior: state.behavior,
      browserRouter: state.browserRouter,
      multiAccount: state.multiAccount,
      windowState: state.windowState,
      autoSave: state.autoSave,
      githubBackup: state.githubBackup,
      transferItems: state.transferItems,
      imageBrowserItems: state.imageBrowserItems,
      globalSearch: state.globalSearch,
      transferStation: state.transferStation,
      imageBrowser: state.imageBrowser,
      notes: state.notes,
      rainbow: state.rainbow,
      experience: state.experience,
      shortcuts: state.shortcuts,
      commandUsage: state.commandUsage,
    };
  },
  resetAll: () => {
    const fresh = cloneConfig();
    const firstFresh = getFirstDirectory(fresh.groups);
    set({
      ...fresh,
      activeGroupId: firstFresh.groupId,
      activeDirectoryId: firstFresh.directoryId,
      selectedItemIds: [],
      multiSelectMode: false,
      itemClipboard: [],
      itemClipboardMode: 'copy',
      navigationClipboard: null,
      selectedNavTarget: null,
      settingsOpen: false,
    });
  },
});
