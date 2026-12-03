import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Directory, DisplaySettings, Group } from '../types';
import { cloneConfig } from './appStore/defaults';
import { getFirstDirectory } from './appStore/normalizers';
import { appPersistOptions } from './appStore/persistence';
import { createConfigSlice } from './appStore/slices/configSlice';
import { createCommandSlice } from './appStore/slices/commandSlice';
import { createItemSlice } from './appStore/slices/itemSlice';
import { createMediaSlice } from './appStore/slices/mediaSlice';
import { createNavigationSlice } from './appStore/slices/navigationSlice';
import { createSettingsSlice } from './appStore/slices/settingsSlice';
import { createStartMenuSlice } from './appStore/slices/startMenuSlice';
import { createMappedSlice } from './appStore/slices/mappedSlice';
import { createHtmlSlice } from './appStore/slices/htmlSlice';
import { createLinkSlice } from './appStore/slices/linkSlice';
import type { AppState } from './appStore/types';

export type { AppState } from './appStore/types';
export {
  cloneConfig,
  defaultAutoSave,
  defaultBehavior,
  defaultDisplay,
  defaultNotes,
  defaultMultiAccount,
  defaultRainbow,
  defaultWindowState,
} from './appStore/defaults';
export {
  cleanDisplayPatch,
  getFirstDirectory,
  normalizeBehavior,
  normalizeDirectory,
  normalizeDisplay,
  normalizeGroups,
  normalizeImageBrowserSettings,
  normalizeMultiAccountSettings,
  normalizeNoteSettings,
  normalizeRainbow,
} from './appStore/normalizers';

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => {
      const defaults = cloneConfig();
      const first = getFirstDirectory(defaults.groups);
      return {
        ...createNavigationSlice(set, get),
        ...createItemSlice(set, get),
        ...createSettingsSlice(set, get),
        ...createMediaSlice(set, get),
        ...createConfigSlice(set, get),
        ...createCommandSlice(set, get),
        ...createStartMenuSlice(set, get),
        ...createMappedSlice(set, get),
        ...createHtmlSlice(set, get),
        ...createLinkSlice(set, get),
        ...defaults,
        activeGroupId: first.groupId,
        activeDirectoryId: first.directoryId,
        selectedItemIds: [],
        multiSelectMode: false,
        itemSelectionAnchor: null,
        itemViewOrder: [],
        itemClipboard: [],
        itemClipboardMode: 'copy',
        selectedNavTarget: null,
        selectedGroupIds: [first.groupId],
        selectedDirectoryIds: [first.directoryId],
        navSelectionAnchor: null,
        navigationClipboard: null,
        settingsOpen: false,
        transferItems: defaults.transferItems ?? [],
        imageBrowserItems: defaults.imageBrowserItems ?? [],
        globalSearch: defaults.globalSearch!,
        transferStation: defaults.transferStation!,
        imageBrowser: defaults.imageBrowser!,
        notes: defaults.notes!,
        rainbow: defaults.rainbow!,
        experience: defaults.experience!,
        shortcuts: defaults.shortcuts!,
        browserRouter: defaults.browserRouter!,
        multiAccount: defaults.multiAccount!,
        commandUsage: defaults.commandUsage ?? {},
        startMenuItems: [],
        startMenuLoading: false,
        startMenuError: null,
        startMenuFolder: '',
        startMenuLoadedAt: 0,
        mappedItems: {},
        mappedLoading: {},
        mappedError: {},
        mappedLoadedAt: {},
        htmlPages: {},
        htmlLoading: {},
        htmlError: {},
        htmlLoadedAt: {},
      };
    },
    appPersistOptions,
  ),
);

export function selectGroups(state: AppState): Group[] {
  return state.groups;
}

export function getEffectiveDisplay(globalDisplay: DisplaySettings, directory?: Directory): DisplaySettings {
  return { ...globalDisplay, ...(directory?.display ?? {}) };
}
