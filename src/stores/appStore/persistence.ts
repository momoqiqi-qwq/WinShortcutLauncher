import { normalizeExperience } from '../../lib/experienceSettings';
import { normalizeShortcutSettings } from '../../lib/keyboardShortcuts';
import { normalizeCommandUsage } from '../../lib/commandUsage';
import { normalizeGlobalSearchSettings } from '../../lib/globalSearchSettings';
import { normalizeBrowserRouter } from '../../lib/browserRouter';
import type { AppConfig } from '../../types';
import {
  DEFAULT_GLOBAL_SEARCH_SETTINGS,
  DEFAULT_TRANSFER_STATION_SETTINGS,
} from '../../utils/v16Types';
import { cloneConfig, defaultAutoSave, defaultGitHubBackup, defaultWindowState } from './defaults';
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
} from './normalizers';
import type { AppState } from './types';

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : {};
}

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function resolveActiveLocation(
  groups: AppConfig['groups'],
  requestedGroupId: unknown,
  requestedDirectoryId: unknown,
) {
  const directoryId = typeof requestedDirectoryId === 'string' ? requestedDirectoryId : '';
  const containingGroup = directoryId
    ? groups.find((group) => group.directories.some((directory) => directory.id === directoryId))
    : undefined;
  const requestedGroup = typeof requestedGroupId === 'string'
    ? groups.find((group) => group.id === requestedGroupId)
    : undefined;
  const group = requestedGroup ?? containingGroup ?? groups[0];
  const directory = group.directories.find((entry) => entry.id === directoryId) ?? group.directories[0];
  return { groupId: group.id, directoryId: directory.id };
}

export function restorePersistedState(savedValue: unknown, current?: AppState) {
  const saved = asRecord(savedValue);
  const browserRouterSource = Object.prototype.hasOwnProperty.call(saved, 'browserRouter')
    ? saved.browserRouter
    : Object.prototype.hasOwnProperty.call(saved, 'behavior')
      ? undefined
      : current?.browserRouter;
  const fallbackGroups = current?.groups ?? cloneConfig().groups;
  const groups = normalizeGroups(saved.groups, fallbackGroups);
  const first = getFirstDirectory(groups, { normalized: true });
  const experience = normalizeExperience((saved.experience ?? current?.experience) as never);
  const remembered = experience.rememberLastPage
    ? resolveActiveLocation(groups, saved.activeGroupId ?? current?.activeGroupId, saved.activeDirectoryId ?? current?.activeDirectoryId)
    : first;
  const currentWindowState = asRecord(current?.windowState);
  const savedWindowState = asRecord(saved.windowState);
  const currentAutoSave = asRecord(current?.autoSave);
  const savedAutoSave = asRecord(saved.autoSave);
  const currentGitHubBackup = asRecord(current?.githubBackup);
  const savedGitHubBackup = asRecord(saved.githubBackup);
  const currentGlobalSearch = asRecord(current?.globalSearch);
  const savedGlobalSearch = asRecord(saved.globalSearch);
  const currentTransferStation = asRecord(current?.transferStation);
  const savedTransferStation = asRecord(saved.transferStation);

  const behavior = normalizeBehavior((saved.behavior ?? current?.behavior) as never);

  return {
    ...(current ?? {}),
    theme: asString(saved.theme, current?.theme || 'dark-soft'),
    groups,
    display: normalizeDisplay((saved.display ?? current?.display) as never),
    behavior,
    browserRouter: normalizeBrowserRouter(browserRouterSource, asRecord(saved.behavior ?? current?.behavior).urlOpenMode),
    multiAccount: normalizeMultiAccountSettings(saved.multiAccount ?? current?.multiAccount),
    windowState: {
      ...defaultWindowState,
      ...currentWindowState,
      ...savedWindowState,
      opacity: normalizeWindowOpacity(
        savedWindowState.opacity ?? currentWindowState.opacity,
        defaultWindowState.opacity,
      ),
      edgeAutoHide: behavior.edgeAutoHide,
    },
    autoSave: { ...defaultAutoSave, ...currentAutoSave, ...savedAutoSave },
    githubBackup: { ...defaultGitHubBackup, ...currentGitHubBackup, ...savedGitHubBackup },
    transferItems: Array.isArray(saved.transferItems)
      ? saved.transferItems
      : Array.isArray(current?.transferItems) ? current.transferItems : [],
    imageBrowserItems: Array.isArray(saved.imageBrowserItems)
      ? saved.imageBrowserItems
      : Array.isArray(current?.imageBrowserItems) ? current.imageBrowserItems : [],
    globalSearch: normalizeGlobalSearchSettings({
      ...DEFAULT_GLOBAL_SEARCH_SETTINGS,
      ...currentGlobalSearch,
      ...savedGlobalSearch,
    }),
    transferStation: {
      ...DEFAULT_TRANSFER_STATION_SETTINGS,
      ...currentTransferStation,
      ...savedTransferStation,
    },
    imageBrowser: normalizeImageBrowserSettings((saved.imageBrowser ?? current?.imageBrowser) as never),
    notes: normalizeNoteSettings((saved.notes ?? current?.notes) as never),
    rainbow: normalizeRainbow((saved.rainbow ?? current?.rainbow) as never),
    experience,
    shortcuts: normalizeShortcutSettings((saved.shortcuts ?? current?.shortcuts) as never),
    commandUsage: normalizeCommandUsage({ ...asRecord(current?.commandUsage), ...asRecord(saved.commandUsage) }),
    activeGroupId: remembered.groupId,
    activeDirectoryId: remembered.directoryId,
    selectedItemIds: [],
    multiSelectMode: false,
    itemSelectionAnchor: null,
    itemViewOrder: [],
    selectedNavTarget: null,
    settingsOpen: false,
  };
}

export function workingSnapshot(state: AppState) {
  return {
    groups: state.groups,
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
    activeGroupId: state.experience.rememberLastPage ? state.activeGroupId : undefined,
    activeDirectoryId: state.experience.rememberLastPage ? state.activeDirectoryId : undefined,
  };
}
