import { describe, expect, it } from 'vitest';
import { AREA_CONTEXT_MENU_IDS, DIRECTORY_CONTEXT_MENU_IDS, GROUP_CONTEXT_MENU_IDS, defaultExperience, normalizeExperience } from '../experienceSettings';

describe('experience settings migration', () => {
  it('migrates old special-directory styles to name superscripts and preserves the switch', () => {
    for (const value of ['outline', 'ribbon', 'bar', 'superscript', 'invalid', null]) {
      expect(normalizeExperience({ specialDirectoryStyle: value as never }).specialDirectoryStyle).toBe('superscript');
    }
    expect(normalizeExperience({ showSpecialDirectoryMarkers: false }).showSpecialDirectoryMarkers).toBe(false);
  });
  it('keeps the linked-group badge on unless it is explicitly turned off', () => {
    expect(normalizeExperience().showLinkedGroupBadge).toBe(true);
    expect(normalizeExperience({ showLinkedGroupBadge: false }).showLinkedGroupBadge).toBe(false);
    expect(normalizeExperience({ showLinkedGroupBadge: null as never }).showLinkedGroupBadge).toBe(true);
  });

  it('fills all missing settings from defaults', () => {
    expect(normalizeExperience({ rememberLastPage: false })).toEqual({
      ...defaultExperience,
      rememberLastPage: false
    });
  });

  it('uses strict booleans for opt-in settings', () => {
    expect(normalizeExperience({ showLaunchNotice: true, reduceMotion: true })).toMatchObject({
      showLaunchNotice: true,
      reduceMotion: true
    });
    expect(normalizeExperience({ showLaunchNotice: false, reduceMotion: false })).toMatchObject({
      showLaunchNotice: false,
      reduceMotion: false
    });
  });

  it('normalizes navigation and context-menu freedom settings', () => {
    expect(normalizeExperience({
      directoryRightClickMode: 'manage',
      promptDirectoryNameOnCreate: true,
      activateNewDirectoryAfterCreate: false,
      compactContextMenus: true,
      showContextMenuIcons: false,
    })).toMatchObject({
      directoryRightClickMode: 'manage',
      promptDirectoryNameOnCreate: true,
      activateNewDirectoryAfterCreate: false,
      compactContextMenus: true,
      showContextMenuIcons: false,
    });
  });


  it('normalizes hidden items for the three context-menu categories', () => {
    const normalized = normalizeExperience({
      directoryContextMenuHiddenItems: ['rename', 'rename', 'bad-value' as never],
      groupContextMenuHiddenItems: ['merge'],
      areaContextMenuHiddenItems: ['addUrl', 'clearDirectory' as never],
    });
    expect(normalized.directoryContextMenuHiddenItems).toEqual(['rename']);
    expect(normalized.groupContextMenuHiddenItems).toEqual(['merge']);
    expect(normalized.areaContextMenuHiddenItems).toEqual(['addUrl']);
  });

  it('keeps parent, child and blank-area menu definitions independent', () => {
    expect(GROUP_CONTEXT_MENU_IDS).toEqual(['copyGroup', 'pasteGroup', 'pasteDirectory', 'create', 'merge', 'color', 'delete', 'linkDirectory', 'linkGroup', 'linkRefresh', 'linkResetName', 'linkDetach']);
    expect(DIRECTORY_CONTEXT_MENU_IDS).toEqual(['copyDirectory', 'pasteDirectory', 'moveToGroup', 'paste', 'refreshStartMenu', 'openStartMenuFolder', 'refreshMappedFolder', 'openMappedFolder', 'changeMappedFolder', 'refreshHtmlFolder', 'openHtmlFolder', 'changeHtmlFolder', 'toggleHtmlPreview', 'resetHtmlCardSizes', 'rename', 'color', 'fullNames', 'merge', 'switchToNotes', 'switchToNormal', 'clear', 'delete', 'linkRefresh', 'linkLocate', 'linkRetarget', 'linkResetName', 'linkDetach']);
    expect(AREA_CONTEXT_MENU_IDS).toEqual(['paste', 'createDirectory', 'addFile', 'addFolder', 'addImage', 'addText', 'addExe', 'addUrl', 'addSystem', 'iconSize', 'viewMode', 'sortMode', 'directoryColumns', 'sidebarFullNames', 'globalIconSize', 'globalViewMode', 'globalSortMode', 'refreshIcons', 'linkDirectory', 'linkGroup']);
    expect(DIRECTORY_CONTEXT_MENU_IDS.filter((id) => AREA_CONTEXT_MENU_IDS.includes(id as never))).toEqual(['paste']);
  });

  it('keeps per-category settings scroll memory enabled by default and allows disabling it', () => {
    expect(normalizeExperience({}).rememberSettingsScrollPosition).toBe(true);
    expect(normalizeExperience({ rememberSettingsScrollPosition: false }).rememberSettingsScrollPosition).toBe(false);
  });

  it('shows settings descriptions by default and persists concise mode', () => {
    expect(normalizeExperience({}).showSettingsDescriptions).toBe(true);
    expect(normalizeExperience({ showSettingsDescriptions: false }).showSettingsDescriptions).toBe(false);
  });

  it('normalizes the last-seen version used by the update notice', () => {
    expect(normalizeExperience({}).lastSeenVersion).toBe('');
    expect(normalizeExperience({ lastSeenVersion: '0.1.143' }).lastSeenVersion).toBe('0.1.143');
    expect(normalizeExperience({ lastSeenVersion: '  0.1.143  ' }).lastSeenVersion).toBe('0.1.143');
    expect(normalizeExperience({ lastSeenVersion: 123 as never }).lastSeenVersion).toBe('');
    expect(normalizeExperience({ lastSeenVersion: null as never }).lastSeenVersion).toBe('');
  });

});
