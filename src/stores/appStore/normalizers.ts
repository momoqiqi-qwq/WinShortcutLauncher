import type {
  BehaviorSettings,
  Directory,
  DirectoryDisplaySettings,
  DirectoryKind,
  DirectoryLinkRef,
  DisplaySettings,
  FaviconProviderId,
  FontApplyArea,
  Group,
  HtmlCardSize,
  HtmlViewSettings,
  MultiAccountSettings,
  NoteSettings,
  RainbowSettings,
  ShortcutItem,
  ShortcutType,
  WindowControlId,
} from '../../types';
import { makeId } from '../../lib/id';
import { byOrder, reindex } from '../../lib/sort';
import { clampCardSize, normalizeHtmlOrder } from '../../lib/htmlFolder';
import { clampImageCardSize, clampImageCardZoom, clampImageCropRect } from '../../lib/imageCard';
import { clampFolderFrameSize } from '../../lib/folderFrame';
import { normalizeQuickerOcr } from '../../lib/quickerOcr';
import { normalizeTextBoxCard, defaultTextBoxCard, textBoxDisplayName, LEGACY_TEXT_BOX_PLACEHOLDER } from '../../lib/textBox';
import {
  DEFAULT_IMAGE_BROWSER_SETTINGS,
  type ImageBrowserGroup,
  type ImageBrowserSettings,
} from '../../utils/v16Types';
import {
  DEFAULT_WINDOW_CONTROL_ORDER,
  defaultBehavior,
  defaultDisplay,
  defaultMultiAccount,
  defaultNotes,
  defaultRainbow,
} from './defaults';
import { normalizeUiScale } from '../../lib/uiScale';
import { normalizeBrowserRouteOverride } from '../../lib/browserRouter';
import { normalizeItemClickAction } from '../../lib/itemClickActions';
import { normalizeMultiAccountColor } from '../../lib/multiAccountColor';

function normalizeWindowControlOrder(order?: unknown): WindowControlId[] {
  const allowed = new Set<WindowControlId>(DEFAULT_WINDOW_CONTROL_ORDER);
  const input = Array.isArray(order) ? order : [];
  const next: WindowControlId[] = [];
  for (const raw of input) {
    if (allowed.has(raw as WindowControlId) && !next.includes(raw as WindowControlId)) next.push(raw as WindowControlId);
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



function normalizeFontApplyAreas(value: unknown): FontApplyArea[] {
  const allowed: FontApplyArea[] = ['main', 'settings', 'menus', 'notes'];
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is FontApplyArea => allowed.includes(item as FontApplyArea))
    .filter((item, index, list) => list.indexOf(item) === index);
}

function normalizeFontFamily(value: unknown) {
  return String(value ?? '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 180);
}

// v179: 全局字号缩放是百分比量（0.8–1.5），保留两位小数，避免滑杆抖动产生浮点脏值。
function normalizeFontScale(value: unknown) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return defaultDisplay.fontScale;
  return Math.round(Math.max(0.8, Math.min(1.5, parsed)) * 100) / 100;
}

function normalizeWindowControlHidden(hidden?: unknown): WindowControlId[] {
  const allowed = new Set<WindowControlId>(DEFAULT_WINDOW_CONTROL_ORDER);
  const input = Array.isArray(hidden) ? hidden : [];
  const next: WindowControlId[] = [];
  for (const raw of input) {
    if (allowed.has(raw as WindowControlId) && !next.includes(raw as WindowControlId)) next.push(raw as WindowControlId);
  }
  return next;
}

function normalizeSortGroupsSavedOrder(value?: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const next = value.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
  return next.length ? next : null;
}

export function normalizeMultiAccountSettings(value?: unknown): MultiAccountSettings {
  const raw = value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Partial<MultiAccountSettings> : {};
  const separator = typeof raw.separator === 'string' ? raw.separator.slice(0, 12) : defaultMultiAccount.separator;
  const targetMode = raw.targetMode === 'selected' || raw.targetMode === 'new' ? raw.targetMode : 'current';
  const nameOrder = raw.nameOrder === 'profile-prefix' || raw.nameOrder === 'profile-only' ? raw.nameOrder : 'prefix-profile';
  const selectedTargetKeys = Array.isArray(raw.selectedTargetKeys)
    ? raw.selectedTargetKeys.filter((value): value is string => typeof value === 'string' && value.length > 0).slice(0, 512)
    : [];
  const url = typeof raw.url === 'string' ? raw.url.trim().slice(0, 8192) : '';
  const urlsText = typeof raw.urlsText === 'string' && raw.urlsText.trim()
    ? raw.urlsText.slice(0, 65536)
    : url;
  const templates = Array.isArray(raw.templates) ? raw.templates.slice(0, 128).map((entry, index) => {
    const template = entry !== null && typeof entry === 'object' && !Array.isArray(entry) ? entry as any : {};
    const templateTargetMode = template.targetMode === 'selected' || template.targetMode === 'new' ? template.targetMode : 'current';
    const templateNameOrder = template.nameOrder === 'profile-prefix' || template.nameOrder === 'profile-only' ? template.nameOrder : 'prefix-profile';
    return {
      id: typeof template.id === 'string' && template.id ? template.id.slice(0, 240) : `multi-template-${index + 1}`,
      name: typeof template.name === 'string' && template.name.trim() ? template.name.trim().slice(0, 240) : `模板 ${index + 1}`,
      urlsText: typeof template.urlsText === 'string' ? template.urlsText.slice(0, 65536) : '',
      batchName: typeof template.batchName === 'string' ? template.batchName.trim().slice(0, 240) : '',
      projectPrefix: typeof template.projectPrefix === 'string' ? template.projectPrefix.trim().slice(0, 240) : '',
      separator: typeof template.separator === 'string' ? template.separator.slice(0, 12) : ' ',
      nameOrder: templateNameOrder,
      lettersOnlyProfileName: template.lettersOnlyProfileName !== false,
      includeBrowserName: template.includeBrowserName === true,
      targetMode: templateTargetMode,
      selectedDirectoryId: typeof template.selectedDirectoryId === 'string' ? template.selectedDirectoryId.slice(0, 240) : '',
      newDirectoryName: typeof template.newDirectoryName === 'string' && template.newDirectoryName.trim() ? template.newDirectoryName.trim().slice(0, 240) : defaultMultiAccount.newDirectoryName,
      selectedTargetKeys: Array.isArray(template.selectedTargetKeys) ? template.selectedTargetKeys.filter((key: unknown): key is string => typeof key === 'string' && Boolean(key)).slice(0, 512) : [],
      skipDuplicates: template.skipDuplicates !== false,
      autoFetchIcon: template.autoFetchIcon !== false,
      pinGenerated: template.pinGenerated === true,
      activateTargetAfterCreate: template.activateTargetAfterCreate !== false,
      itemColor: normalizeMultiAccountColor(template.itemColor),
      colorPerUrl: template.colorPerUrl === true,
    };
  }) : [];
  return {
    url,
    urlsText,
    batchName: typeof raw.batchName === 'string' ? raw.batchName.trim().slice(0, 240) : '',
    projectPrefix: typeof raw.projectPrefix === 'string' ? raw.projectPrefix.trim().slice(0, 240) : '',
    separator,
    nameOrder,
    lettersOnlyProfileName: raw.lettersOnlyProfileName !== false,
    includeBrowserName: raw.includeBrowserName === true,
    targetMode,
    selectedDirectoryId: typeof raw.selectedDirectoryId === 'string' ? raw.selectedDirectoryId.slice(0, 240) : '',
    newDirectoryName: typeof raw.newDirectoryName === 'string' && raw.newDirectoryName.trim() ? raw.newDirectoryName.trim().slice(0, 240) : defaultMultiAccount.newDirectoryName,
    selectedTargetKeys,
    skipDuplicates: raw.skipDuplicates !== false,
    autoFetchIcon: raw.autoFetchIcon !== false,
    pinGenerated: raw.pinGenerated === true,
    activateTargetAfterCreate: raw.activateTargetAfterCreate !== false,
    itemColor: normalizeMultiAccountColor(raw.itemColor),
    colorPerUrl: raw.colorPerUrl === true,
    templates,
  };
}

export function normalizeBehavior(value?: unknown): BehaviorSettings {
  const settings = asRecord(value) as Partial<BehaviorSettings>;
  const merged = { ...defaultBehavior, ...settings };
  const finiteOr = (value: unknown, fallback: number) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  return {
    ...merged,
    launchMode: merged.launchMode === 'single' ? 'single' : 'double',
    imageOcrEngine: 'high',
    urlOpenMode: merged.urlOpenMode === 'foreground-browser' || merged.urlOpenMode === 'specified' ? merged.urlOpenMode : 'default',
    edgeIgnoreTaskbar: merged.edgeIgnoreTaskbar === true,
    edgeHideDelaySeconds: Math.max(0, Math.min(10, finiteOr(merged.edgeHideDelaySeconds, 0))),
    edgeAnimationMs: Math.max(0, Math.min(1000, Math.round(finiteOr(merged.edgeAnimationMs, defaultBehavior.edgeAnimationMs)))),
    autoEdgeSnapBack: Boolean((merged as any).autoEdgeSnapBack),
    autoEdgeSnapBackAnimation: (merged as any).autoEdgeSnapBackAnimation !== false,
    autoEdgeSnapBackAnimationMs: Math.max(80, Math.min(600, Math.round(finiteOr((merged as any).autoEdgeSnapBackAnimationMs, defaultBehavior.autoEdgeSnapBackAnimationMs)))),
    autoEdgeHideDelay: Math.max(0, Math.min(10000, Math.round(finiteOr(merged.autoEdgeHideDelay, defaultBehavior.autoEdgeHideDelay)))),
    edgeVisiblePixels: Math.max(1, Math.min(64, Math.round(finiteOr(merged.edgeVisiblePixels, defaultBehavior.edgeVisiblePixels)))),
    edgeMouseLeaveHideMs: Math.max(0, Math.min(1000, Math.round(finiteOr(merged.edgeMouseLeaveHideMs, defaultBehavior.edgeMouseLeaveHideMs)))),
    edgeStripSize: Math.max(2, Math.min(64, Math.round(finiteOr(merged.edgeStripSize, defaultBehavior.edgeStripSize)))),
    edgeStripOpacity: Math.max(0.05, Math.min(1, finiteOr(merged.edgeStripOpacity, defaultBehavior.edgeStripOpacity))),
    rememberMainWindowBounds: merged.rememberMainWindowBounds !== false,
    manualWindowStateEnabled: typeof settings?.manualWindowStateEnabled === 'boolean'
      ? settings.manualWindowStateEnabled
      : false,
    restoreWindowStateOnLaunch: typeof settings?.restoreWindowStateOnLaunch === 'boolean'
      ? settings.restoreWindowStateOnLaunch
      : merged.rememberMainWindowBounds !== false,
    saveWindowStateOnExit: typeof settings?.saveWindowStateOnExit === 'boolean'
      ? settings.saveWindowStateOnExit
      : merged.rememberMainWindowBounds !== false,
    rememberSettingsPanelBounds: merged.rememberSettingsPanelBounds !== false,
    settingsPanelAdaptiveSize: merged.settingsPanelAdaptiveSize !== false,
    itemDragLongPressMs: Math.max(80, Math.min(1200, Math.round(finiteOr(merged.itemDragLongPressMs, defaultBehavior.itemDragLongPressMs)))),
    itemDragTolerance: Math.max(2, Math.min(28, Math.round(finiteOr(merged.itemDragTolerance, defaultBehavior.itemDragTolerance)))),
    itemDragBackgroundColor: /^#[0-9a-f]{6}$/i.test(String(merged.itemDragBackgroundColor)) ? String(merged.itemDragBackgroundColor) : defaultBehavior.itemDragBackgroundColor,
    itemDragGlowColor: /^#[0-9a-f]{6}$/i.test(String(merged.itemDragGlowColor)) ? String(merged.itemDragGlowColor) : defaultBehavior.itemDragGlowColor,
    itemDragGlowBrightness: Math.max(0, Math.min(1, finiteOr(merged.itemDragGlowBrightness, defaultBehavior.itemDragGlowBrightness))),
    promptRenameDroppedWebsite: merged.promptRenameDroppedWebsite !== false,
    revealPanelOnExternalDrag: merged.revealPanelOnExternalDrag !== false,
  };
}

export function normalizeNoteSettings(value?: unknown): NoteSettings {
  const settings = asRecord(value) as Partial<NoteSettings>;
  const merged = { ...defaultNotes, ...settings };
  const cleanChar = (value: unknown, fallback: string) => {
    const str = String(value ?? '').trim();
    return str ? Array.from(str)[0] : fallback;
  };
  return {
    fontSize: Math.max(10, Math.min(32, Math.round(Number(merged.fontSize) || defaultNotes.fontSize))),
    lineHeight: Math.max(1, Math.min(3, Number(merged.lineHeight) || defaultNotes.lineHeight)),
    padding: Math.max(6, Math.min(48, Math.round(Number(merged.padding) || defaultNotes.padding))),
    radius: Math.max(0, Math.min(40, Math.round(Number(merged.radius) || defaultNotes.radius))),
    autosaveDelayMs: Math.max(120, Math.min(3000, Math.round(Number(merged.autosaveDelayMs) || defaultNotes.autosaveDelayMs))),
    wrap: merged.wrap !== false,
    showTitle: merged.showTitle !== false,
    showLineNumbers: Boolean((merged as any).showLineNumbers),
    lineNumberScope: (merged as any).lineNumberScope === 'current' ? 'current' : 'all',
    separatorLength: Math.max(4, Math.min(80, Math.round(Number(merged.separatorLength) || defaultNotes.separatorLength))),
    dashSeparatorChar: cleanChar(merged.dashSeparatorChar, defaultNotes.dashSeparatorChar),
    starSeparatorChar: cleanChar(merged.starSeparatorChar, defaultNotes.starSeparatorChar),
    phoneFlags: merged.phoneFlags !== false,
  };
}


function isHexColor(value: unknown): value is string {
  return /^#[0-9a-f]{6}$/i.test(String(value ?? ''));
}

function normalizeColorList(value: unknown, fallback: string[]): string[] {
  const list = Array.isArray(value) ? value.filter(isHexColor) : [];
  return (list.length ? list : fallback).slice(0, 12);
}

export function normalizeRainbow(value?: unknown): RainbowSettings {
  const settings = asRecord(value) as Partial<RainbowSettings>;
  const merged = { ...defaultRainbow, ...settings } as RainbowSettings;
  const finiteOr = (value: unknown, fallback: number) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  return {
    ...merged,
    enabled: merged.enabled !== false,
    cursorEnabled: merged.cursorEnabled !== false,
    cursorStyle: (['dot-ring', 'windows-outline', 'windows-full', 'windows-inside', 'mac-ring'] as const).includes(merged.cursorStyle as any) ? merged.cursorStyle : defaultRainbow.cursorStyle,
    cursorSize: Math.max(8, Math.min(72, Math.round(finiteOr(merged.cursorSize, defaultRainbow.cursorSize)))),
    trailEnabled: merged.trailEnabled !== false,
    trailCount: Math.max(0, Math.min(80, Math.round(finiteOr(merged.trailCount, defaultRainbow.trailCount)))),
    trailDurationMs: Math.max(120, Math.min(2500, Math.round(finiteOr(merged.trailDurationMs, defaultRainbow.trailDurationMs)))),
    trailSize: Math.max(2, Math.min(40, Math.round(finiteOr(merged.trailSize, defaultRainbow.trailSize)))),
    trailBrightness: Math.max(0, Math.min(1.4, finiteOr(merged.trailBrightness, defaultRainbow.trailBrightness))),
    borderEnabled: merged.borderEnabled !== false,
    borderMode: (['rotate', 'static', 'fixed-flow'] as const).includes(merged.borderMode as any) ? merged.borderMode : defaultRainbow.borderMode,
    borderSpeedSeconds: Math.max(3, Math.min(120, Math.round(finiteOr(merged.borderSpeedSeconds, defaultRainbow.borderSpeedSeconds)))),
    borderWidth: Math.max(0, Math.min(8, Math.round(finiteOr(merged.borderWidth, defaultRainbow.borderWidth)))),
    borderBrightness: Math.max(0, Math.min(1.5, finiteOr(merged.borderBrightness, defaultRainbow.borderBrightness))),
    textEnabled: merged.textEnabled !== false,
    textOnGroups: merged.textOnGroups !== false,
    textOnDirectories: Boolean(merged.textOnDirectories),
    textOnSettings: Boolean(merged.textOnSettings),
    textSpeedSeconds: Math.max(8, Math.min(180, Math.round(finiteOr(merged.textSpeedSeconds, defaultRainbow.textSpeedSeconds)))),
    cursorColors: normalizeColorList(merged.cursorColors, defaultRainbow.cursorColors),
    borderColors: normalizeColorList(merged.borderColors, defaultRainbow.borderColors),
    textColors: normalizeColorList(merged.textColors, defaultRainbow.textColors)
  };
}

export function normalizeImageBrowserSettings(value?: unknown): ImageBrowserSettings {
  const settings = asRecord(value) as Partial<ImageBrowserSettings>;
  const merged = { ...DEFAULT_IMAGE_BROWSER_SETTINGS, ...settings } as ImageBrowserSettings;
  const rawGroups = Array.isArray((merged as any).groups) && (merged as any).groups.length
    ? (merged as any).groups
    : DEFAULT_IMAGE_BROWSER_SETTINGS.groups;
  const groups: ImageBrowserGroup[] = rawGroups
    .map((group: any, index: number) => ({
      id: String(group?.id || (index === 0 ? 'default' : makeId('imggrp'))),
      name: String(group?.name || (index === 0 ? '默认' : `分组 ${index + 1}`)),
      order: Number.isFinite(Number(group?.order)) ? Number(group.order) : index,
    }))
    .sort(byOrder)
    .map((group: any, index: number) => ({ ...group, order: index }));
  const activeGroupId = groups.some((group) => group.id === merged.activeGroupId) ? merged.activeGroupId : groups[0].id;
  return {
    ...merged,
    panelWidth: Math.max(180, Math.min(10000, Math.round(Number(merged.panelWidth) || DEFAULT_IMAGE_BROWSER_SETTINGS.panelWidth))),
    thumbnailPaneWidth: Math.max(48, Math.min(10000, Math.round(Number(merged.thumbnailPaneWidth) || DEFAULT_IMAGE_BROWSER_SETTINGS.thumbnailPaneWidth))),
    thumbnailWidth: Math.max(32, Math.min(10000, Math.round(Number(merged.thumbnailWidth) || DEFAULT_IMAGE_BROWSER_SETTINGS.thumbnailWidth))),
    previewPadding: Math.max(0, Math.min(240, Math.round(Number(merged.previewPadding) || 0))),
    previewRadius: Math.max(0, Math.min(240, Math.round(Number(merged.previewRadius) || 0))),
    panelOpacity: Math.max(0.2, Math.min(1, Number(merged.panelOpacity) || DEFAULT_IMAGE_BROWSER_SETTINGS.panelOpacity)),
    previewFit: (['contain', 'cover', 'actual'] as const).includes(merged.previewFit as any) ? merged.previewFit : DEFAULT_IMAGE_BROWSER_SETTINGS.previewFit,
    dragExportAction: (['copy', 'move'] as const).includes(merged.dragExportAction as any) ? merged.dragExportAction : DEFAULT_IMAGE_BROWSER_SETTINGS.dragExportAction,
    imageNamePosition: (['inside', 'top', 'bottom', 'hidden'] as const).includes(merged.imageNamePosition as any) ? merged.imageNamePosition : DEFAULT_IMAGE_BROWSER_SETTINGS.imageNamePosition,
    groups,
    activeGroupId,
    showAddButton: merged.showAddButton !== false,
    showCopyAllButton: merged.showCopyAllButton !== false,
    showClearButton: merged.showClearButton !== false,
    showActiveActions: merged.showActiveActions !== false,
    // v249：添加图片的默认目录。'' 就是「不指定」，让系统对话框自己决定；非字符串按默认目录处理。
    addImageDir: typeof merged.addImageDir === 'string' ? merged.addImageDir.trim() : DEFAULT_IMAGE_BROWSER_SETTINGS.addImageDir,
    autoSaveImageCopy: merged.autoSaveImageCopy !== false,
    // v232：取字引擎。老配置里没有这两个字段，默认还是本地 PP-OCR。
    ocrEngine: merged.ocrEngine === 'quicker' ? 'quicker' : 'local',
    quickerOcr: normalizeQuickerOcr(merged.quickerOcr),
  };
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : {};
}

function cleanText(value: unknown, fallback = '', maxLength = 4096): string {
  const text = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const cleaned = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  return (cleaned || fallback).slice(0, maxLength);
}

function finiteNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Window opacity is applied to the whole transparent Tauri shell. Keep one
 * shared lower bound so the setting remains usable and invalid imported data
 * cannot turn the shell invisible or make CSS ignore the value.
 */
export function normalizeWindowOpacity(value: unknown, fallback = 0.96) {
  const safeFallback = Number.isFinite(fallback) ? Math.max(0.68, Math.min(1, fallback)) : 0.96;
  const raw = typeof value === 'string' ? value.trim() : value;
  if (raw === '' || raw === null || typeof raw === 'boolean' || (typeof raw !== 'number' && typeof raw !== 'string')) {
    return safeFallback;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return safeFallback;
  return Math.round(Math.max(0.68, Math.min(1, parsed)) * 100) / 100;
}

function normalizedId(value: unknown, prefix: string, usedIds?: Set<string>): string {
  let id = cleanText(value, '', 240);
  if (!id || usedIds?.has(id)) {
    do id = makeId(prefix); while (usedIds?.has(id));
  }
  usedIds?.add(id);
  return id;
}

function normalizeGroupColor(value: unknown): string | undefined {
  const color = cleanText(value, '', 32);
  if (!color) return undefined;
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(color) ? color : undefined;
}

/** v147: 子目录 / 项目与父目录共用同一套颜色校验规则。 */
const normalizeAccentColor = normalizeGroupColor;

function inferShortcutType(value: unknown, path: string): ShortcutType {
  if (value === 'file' || value === 'folder' || value === 'url' || value === 'command' || value === 'text') return value;
  if (/^(https?:\/\/|mailto:|ftp:\/\/)/i.test(path)) return 'url';
  return 'file';
}

/**
 * Convert any imported/persisted project-like value into a render-safe ShortcutItem.
 * This is intentionally the single normalization gateway for item fields used by UI code.
 */
export function normalizeShortcutItem(value: unknown, fallbackOrder = 0, usedIds?: Set<string>): ShortcutItem {
  const raw = asRecord(value);
  const path = cleanText(raw.path ?? raw.target ?? raw.url ?? raw.command, '', 8192);
  const icon = cleanText(raw.icon ?? raw.iconPath ?? raw.image, '', 8192);
  const rawName = cleanText(raw.name ?? raw.title ?? raw.label, '', 240);
  const labelLinesRaw = Math.round(finiteNumber(raw.labelLines, 0));
  const launchCount = Math.max(0, Math.round(finiteNumber(raw.launchCount, 0)));
  const lastLaunchedAtRaw = finiteNumber(raw.lastLaunchedAt, 0);
  const browserRoute = normalizeBrowserRouteOverride(raw.browserRoute);
  const singleClickAction = normalizeItemClickAction(raw.singleClickAction);
  const doubleClickAction = normalizeItemClickAction(raw.doubleClickAction);
  const rawBatch = asRecord(raw.multiAccountBatch);
  const batchId = cleanText(rawBatch.batchId, '', 240);
  const color = normalizeAccentColor(raw.color);
  // v188: 图片卡片尺寸 —— 坏了就当作「不是图片卡片」，不要写进 NaN 把卡片撑塌。
  const rawImageSize = asRecord(raw.imageSize);
  const imageSize = rawImageSize && finiteNumber(rawImageSize.width, 0) > 0 && finiteNumber(rawImageSize.height, 0) > 0
    ? clampImageCardSize({ width: finiteNumber(rawImageSize.width, 0), height: finiteNumber(rawImageSize.height, 0) })
    : undefined;
  const imageFit = raw.imageFit === 'contain' || raw.imageFit === 'cover' ? raw.imageFit : undefined;
  // v198: 图片缩放 —— 只在真的是图片卡片、且确实放大过（> 1）时才落盘，1 就是不写。
  const rawImageZoom = finiteNumber(raw.imageZoom, 1);
  const imageZoom = imageSize && rawImageZoom > 1 ? clampImageCardZoom(rawImageZoom) : undefined;
  // v229: 缩略图框选 —— 只有真的图片卡片才认；坏值丢掉，回到整张图。
  const imageCrop = imageSize ? clampImageCropRect(raw.imageCrop) ?? undefined : undefined;
  // v272: 文件夹框 —— 只有真的文件夹项目才认；尺寸坏掉就走默认值，别把卡片撑成 0。
  const rawFolderFrame = asRecord(raw.folderFrame);
  const folderFrame = inferShortcutType(raw.type, path) === 'folder' && Object.keys(rawFolderFrame).length
    ? clampFolderFrameSize(rawFolderFrame)
    : undefined;
  // v193: 文本框 —— type 为 text，或者带了 textBox 字段，都按文本框处理。
  const rawTextBox = asRecord(raw.textBox);
  const isTextItem = raw.type === 'text' || typeof rawTextBox.text === 'string';
  const textBox = isTextItem
    ? normalizeTextBoxCard(Object.keys(rawTextBox).length ? rawTextBox : defaultTextBoxCard())
    : undefined;
  // v245：旧占位字被清掉之后，名字也别继续停在那句上。
  const effectiveName = textBox && !textBox.text && rawName.trim() === LEGACY_TEXT_BOX_PLACEHOLDER ? '' : rawName;
  const name = effectiveName || (textBox ? textBoxDisplayName(textBox.text) : '未命名项目');
  const multiAccountBatch = batchId ? {
    batchId,
    batchName: cleanText(rawBatch.batchName, '多账号批次', 240),
    createdAt: Math.max(0, finiteNumber(rawBatch.createdAt, 0)),
    sourceUrl: cleanText(rawBatch.sourceUrl, path, 8192),
    ...(cleanText(rawBatch.sourceLabel, '', 240) ? { sourceLabel: cleanText(rawBatch.sourceLabel, '', 240) } : {}),
    targetKey: cleanText(rawBatch.targetKey, '', 512),
  } : undefined;
  return {
    id: normalizedId(raw.id, 'item', usedIds),
    name,
    path,
    ...(icon ? { icon } : {}),
    type: textBox ? 'text' : inferShortcutType(raw.type, path),
    order: finiteNumber(raw.order, fallbackOrder),
    ...(labelLinesRaw >= 1 && labelLinesRaw <= 5 ? { labelLines: labelLinesRaw } : {}),
    pinned: raw.pinned === true,
    launchCount,
    ...(lastLaunchedAtRaw > 0 ? { lastLaunchedAt: lastLaunchedAtRaw } : {}),
    ...(browserRoute ? { browserRoute } : {}),
    ...(singleClickAction ? { singleClickAction } : {}),
    ...(doubleClickAction ? { doubleClickAction } : {}),
    ...(multiAccountBatch ? { multiAccountBatch } : {}),
    ...(color ? { color } : {}),
    ...(imageSize ? { imageSize } : {}),
    ...(imageFit ? { imageFit } : {}),
    ...(imageZoom ? { imageZoom } : {}),
    ...(imageCrop ? { imageCrop } : {}),
    ...(textBox ? { textBox } : {}),
    ...(folderFrame ? { folderFrame } : {}),
  };
}

function normalizeDirectoryDisplay(value: unknown): DirectoryDisplaySettings | undefined {
  const raw = asRecord(value);
  const keys = Object.keys(raw).filter((key) => Object.prototype.hasOwnProperty.call(defaultDisplay, key));
  if (!keys.length) return undefined;
  const normalized = normalizeDisplay(raw as Partial<DisplaySettings>);
  const patch = Object.fromEntries(keys.map((key) => [key, normalized[key as keyof DisplaySettings]])) as DirectoryDisplaySettings;
  return Object.keys(patch).length ? patch : undefined;
}

function getImportedDirectoryNote(value: unknown): string {
  const raw = asRecord(value);
  for (const candidate of [raw.note, raw.noteContent, raw.content, raw.Content, raw.memo, raw.remark, raw.text]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate;
  }
  return '';
}

function isImportedNotesDirectory(value: unknown, note: string, itemCount: number): boolean {
  const raw = asRecord(value);
  const kindText = cleanText(raw.kind ?? raw.type ?? raw.groupType ?? raw.categoryType ?? raw.mode, '', 80).toLowerCase();
  if (['notes', 'note', 'sticky', 'memo', 'markdown', '便签', '笔记', '备忘'].includes(kindText)) return true;
  if (raw.isNote === true || raw.noteMode === true) return true;
  return Boolean(note.trim()) && itemCount === 0;
}

/** v173: 单个页面卡片的尺寸上限，和 `lib/htmlFolder` 的常量保持一致。 */
const HTML_CARD_LIMITS = { minWidth: 160, minHeight: 120, maxWidth: 1600, maxHeight: 1200 };
/** v173: 一个 HTML 目录最多记住多少张卡的尺寸，防止配置被拖到几十兆。 */
const HTML_MAX_CARD_ENTRIES = 4000;

/**
 * v173: 规范化 `Directory.htmlCards`（key = 页面绝对路径）。
 *
 * 这是用户拖拽出来的尺寸，坏了就退回「用目录默认值」，所以宁可丢掉可疑项，
 * 也不要把 NaN 写进样式里（`width: NaNpx` 会让整张卡片塌掉）。
 */
function normalizeHtmlCards(value: unknown): Record<string, HtmlCardSize> | undefined {
  const raw = asRecord(value);
  const result: Record<string, HtmlCardSize> = {};
  let count = 0;
  for (const [rawKey, rawSize] of Object.entries(raw)) {
    const key = rawKey.trim();
    if (!key) continue;
    const size = asRecord(rawSize);
    const width = Number(size.width ?? size.w);
    const height = Number(size.height ?? size.h);
    if (!Number.isFinite(width) || !Number.isFinite(height)) continue;
    if (width <= 0 || height <= 0) continue;
    result[key] = clampCardSize({ width, height });
    count += 1;
    if (count >= HTML_MAX_CARD_ENTRIES) break;
  }
  return count > 0 ? result : undefined;
}

/**
 * v175: 规范化 `Directory.htmlNames`（key = 页面绝对路径，value = 卡片显示名）。
 *
 * 只用来改卡片标题，绝不参与文件操作；空白名直接丢掉，等于「跟随文件名」。
 */
function normalizeHtmlNames(value: unknown): Record<string, string> | undefined {
  const raw = asRecord(value);
  const result: Record<string, string> = {};
  let count = 0;
  for (const [rawKey, rawName] of Object.entries(raw)) {
    const key = rawKey.trim();
    if (!key) continue;
    const name = cleanText(rawName, '', 240).trim();
    if (!name) continue;
    result[key] = name;
    count += 1;
    if (count >= HTML_MAX_CARD_ENTRIES) break;
  }
  return count > 0 ? result : undefined;
}

/**
 * v175: 规范化 `Directory.htmlColors`（key = 页面绝对路径，value = 十六进制颜色）。
 *
 * 颜色非法就丢掉这一项 —— 宁可卡片回到跟随主题，也不要把 `undefined` 拼进 CSS 变量。
 */
function normalizeHtmlColors(value: unknown): Record<string, string> | undefined {
  const raw = asRecord(value);
  const result: Record<string, string> = {};
  let count = 0;
  for (const [rawKey, rawColor] of Object.entries(raw)) {
    const key = rawKey.trim();
    if (!key) continue;
    const color = normalizeAccentColor(rawColor);
    if (!color) continue;
    result[key] = color;
    count += 1;
    if (count >= HTML_MAX_CARD_ENTRIES) break;
  }
  return count > 0 ? result : undefined;
}

/**
 * v196: 规范化 `Directory.htmlHidden`（key = 页面绝对路径，value 恒为 true）。
 *
 * 只记「哪些卡片被藏起来了」。写成 false / 空值的一律当成没隐藏，
 * 免得配置里留下意义不明的条目。
 */
function normalizeHtmlHidden(value: unknown): Record<string, true> | undefined {
  const raw = asRecord(value);
  const result: Record<string, true> = {};
  let count = 0;
  for (const [rawKey, rawFlag] of Object.entries(raw)) {
    const key = rawKey.trim();
    if (!key) continue;
    if (rawFlag !== true && rawFlag !== 1 && rawFlag !== 'true') continue;
    result[key] = true;
    count += 1;
    if (count >= HTML_MAX_CARD_ENTRIES) break;
  }
  return count > 0 ? result : undefined;
}

/**
 * v182: 规范化「链接父目录里镜像子目录的显示名覆盖」（key = 源子目录 id）。
 *
 * 只影响显示：空白名字直接丢掉（等于跟随源名称），源子目录不会被改名。
 */
function normalizeLinkDirectoryNames(value: unknown): Record<string, string> | undefined {
  const raw = asRecord(value);
  const result: Record<string, string> = {};
  let count = 0;
  for (const [rawKey, rawName] of Object.entries(raw)) {
    const key = rawKey.trim();
    if (!key) continue;
    const name = cleanText(rawName, '', 240).trim();
    if (!name) continue;
    result[key] = name;
    count += 1;
    if (count >= HTML_MAX_CARD_ENTRIES) break;
  }
  return count > 0 ? result : undefined;
}

/** v173: 规范化 `Directory.htmlView`；没设置过的字段不写进去（保持「跟随默认」）。 */
function normalizeHtmlView(value: unknown): HtmlViewSettings | undefined {
  const raw = asRecord(value);
  const result: HtmlViewSettings = {};
  const width = Number(raw.cardWidth ?? raw.width);
  const height = Number(raw.cardHeight ?? raw.height);
  if (Number.isFinite(width) && width > 0) {
    result.cardWidth = Math.min(HTML_CARD_LIMITS.maxWidth, Math.max(HTML_CARD_LIMITS.minWidth, Math.round(width)));
  }
  if (Number.isFinite(height) && height > 0) {
    result.cardHeight = Math.min(HTML_CARD_LIMITS.maxHeight, Math.max(HTML_CARD_LIMITS.minHeight, Math.round(height)));
  }
  if (typeof raw.preview === 'boolean') result.preview = raw.preview;
  const scale = cleanText(raw.previewScale ?? raw.scale, '', 20).toLowerCase();
  if (scale === 'fit' || scale === 'actual') result.previewScale = scale;
  if (typeof raw.recursive === 'boolean') result.recursive = raw.recursive;
  if (typeof raw.showHidden === 'boolean') result.showHidden = raw.showHidden;
  return Object.keys(result).length > 0 ? result : undefined;
}

export function normalizeDirectory(
  value: unknown,
  fallbackOrder = 0,
  usedDirectoryIds?: Set<string>,
  usedItemIds?: Set<string>,
): Directory {
  const raw = asRecord(value);
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items = reindex(
    rawItems
      .map((item, index) => normalizeShortcutItem(item, index, usedItemIds))
      .sort(byOrder),
  );
  const note = getImportedDirectoryNote(raw);
  const rawKind = cleanText(raw.kind, 'normal', 40) as DirectoryKind;
  // 镜像类子目录（开始菜单 / 映射文件夹）的内容是实时扫描出来的，不落盘；这里只保留类型标记。
  // 链接子目录（v169）的内容则**要**落盘 —— 它是另一个配置的镜像副本，源配置可能读不到。
  const kind: DirectoryKind = rawKind === 'all'
    ? 'all'
    : rawKind === 'startMenu'
      ? 'startMenu'
      : rawKind === 'mapped'
        ? 'mapped'
        : rawKind === 'html'
          ? 'html'
          : rawKind === 'link'
          ? (normalizeDirectoryLinkRef(raw.link) ? 'link' : 'normal')
          : isImportedNotesDirectory(raw, note, items.length)
            ? 'notes'
            : 'normal';
  // 映射目录必须记住被镜像的文件夹，否则重启后不知道要扫哪里。
  const linkKind = kind === 'link' && ['normal', 'all', 'notes', 'startMenu', 'mapped', 'html'].includes(String(raw.linkKind))
    ? raw.linkKind as Exclude<DirectoryKind, 'link'>
    : undefined;
  const contentKind = linkKind ?? kind;
  const mappedPath = contentKind === 'mapped'
    ? cleanText(raw.mappedPath ?? raw.mirrorPath ?? raw.folderPath, '', 4096).trim()
    : '';
  // v173: HTML 目录同理，必须记住被扫描的文件夹；卡片尺寸/显示设置也只在 html 下有意义。
  const htmlPath = contentKind === 'html'
    ? cleanText(raw.htmlPath ?? raw.htmlRoot ?? raw.htmlFolder, '', 4096).trim()
    : '';
  const htmlOrder = contentKind === 'html' ? normalizeHtmlOrder(raw.htmlOrder) : undefined;
  const htmlCards = contentKind === 'html' ? normalizeHtmlCards(raw.htmlCards) : undefined;
  const htmlNames = contentKind === 'html' ? normalizeHtmlNames(raw.htmlNames) : undefined;
  const htmlColors = contentKind === 'html' ? normalizeHtmlColors(raw.htmlColors) : undefined;
  const htmlHidden = contentKind === 'html' ? normalizeHtmlHidden(raw.htmlHidden) : undefined;
  const htmlView = contentKind === 'html' ? normalizeHtmlView(raw.htmlView) : undefined;
  const link = kind === 'link' ? normalizeDirectoryLinkRef(raw.link) : undefined;
  // v182: 链接子目录的显示名覆盖 —— 只有真链接才留，源子目录的名字不受影响。
  const linkNameOverride = kind === 'link' ? cleanText(raw.linkNameOverride, '', 240).trim() : '';
  const display = normalizeDirectoryDisplay(raw.display);
  const color = normalizeAccentColor(raw.color);
  return {
    id: normalizedId(raw.id, 'dir', usedDirectoryIds),
    name: cleanText(raw.name ?? raw.title ?? raw.label, '常用', 240),
    order: finiteNumber(raw.order, fallbackOrder),
    kind,
    ...(linkKind ? { linkKind } : {}),
    ...(mappedPath ? { mappedPath } : {}),
    ...(htmlPath ? { htmlPath } : {}),
    ...(htmlCards ? { htmlCards } : {}),
    ...(htmlOrder ? { htmlOrder } : {}),
    ...(htmlNames ? { htmlNames } : {}),
    ...(htmlColors ? { htmlColors } : {}),
    ...(htmlHidden ? { htmlHidden } : {}),
    ...(htmlView ? { htmlView } : {}),
    ...(link ? { link } : {}),
    ...(linkNameOverride ? { linkNameOverride } : {}),
    ...(display ? { display } : {}),
    note,
    ...(typeof raw.noteShowLineNumbers === 'boolean' ? { noteShowLineNumbers: raw.noteShowLineNumbers } : {}),
    ...(color ? { color } : {}),
    items: kind === 'notes' || kind === 'startMenu' || kind === 'mapped' || kind === 'html' ? [] : items,
  };
}

/**
 * v169: 链接源规范化。
 *
 * 父目录链接没有 `directoryId`，子目录链接必须有 —— 缺 groupId 或（子目录链接时）缺
 * directoryId 的一律视为无效链接，调用方会把 kind 退回 'normal'，不让半截数据上线。
 */
export function normalizeDirectoryLinkRef(value: unknown, requireDirectory = true): DirectoryLinkRef | undefined {
  const raw = asRecord(value);
  const groupId = cleanText(raw.groupId, '', 240).trim();
  const directoryId = cleanText(raw.directoryId, '', 240).trim();
  if (!groupId) return undefined;
  if (requireDirectory && !directoryId) return undefined;
  const profileId = cleanText(raw.profileId, '', 240).trim();
  const profileName = cleanText(raw.profileName, '', 120).trim();
  // v256: 源路径快照（跨配置链接显示用），没有就不写字段，别给老数据加噪声。
  const sourceLabel = cleanText(raw.sourceLabel, '', 240).trim();
  return {
    profileId,
    ...(profileName ? { profileName } : {}),
    ...(sourceLabel ? { sourceLabel } : {}),
    groupId,
    ...(directoryId ? { directoryId } : {}),
  };
}

const EMPTY_DIRECTORY = { name: '常用', order: 0, kind: 'normal', items: [] };
const EMPTY_GROUP = { name: '我的快捷方式', order: 0, directories: [EMPTY_DIRECTORY] };

/**
 * Normalize arbitrary persisted/imported group data. Invalid roots, arrays and nested values
 * are replaced with a safe fallback while preserving valid user content whenever possible.
 */
export function normalizeGroups(groups: unknown, fallbackGroups?: unknown): Group[] {
  const input = Array.isArray(groups) && groups.length
    ? groups
    : Array.isArray(fallbackGroups) && fallbackGroups.length
      ? fallbackGroups
      : [EMPTY_GROUP];
  const usedGroupIds = new Set<string>();
  const usedDirectoryIds = new Set<string>();
  const usedItemIds = new Set<string>();
  const normalized = input.map((value, groupIndex) => {
    const raw = asRecord(value);
    const rawDirectories = Array.isArray(raw.directories) && raw.directories.length
      ? raw.directories
      : [EMPTY_DIRECTORY];
    const directories = reindex(
      rawDirectories
        .map((directory, directoryIndex) => normalizeDirectory(directory, directoryIndex, usedDirectoryIds, usedItemIds))
        .sort(byOrder),
    );
    const color = normalizeGroupColor(raw.color);
    const browserRoute = normalizeBrowserRouteOverride(raw.browserRoute);
    const sidebarColumnsRaw = Number(raw.sidebarColumns);
    const sidebarColumns = Number.isFinite(sidebarColumnsRaw)
      ? Math.max(1, Math.min(6, Math.round(sidebarColumnsRaw)))
      : undefined;
    // v169: 父目录链接（没有 directoryId 的 link 才是父目录链接）。
    const groupLink = normalizeDirectoryLinkRef(raw.link, false);
    // v182: 链接父目录的显示名覆盖与镜像子目录改名，只在真链接父目录上才有意义。
    const groupLinkNameOverride = groupLink ? cleanText(raw.linkNameOverride, '', 240).trim() : '';
    const linkDirectoryNames = groupLink ? normalizeLinkDirectoryNames(raw.linkDirectoryNames) : undefined;
    return {
      id: normalizedId(raw.id, 'group', usedGroupIds),
      name: cleanText(raw.name ?? raw.title ?? raw.label, `分组 ${groupIndex + 1}`, 240),
      order: finiteNumber(raw.order, groupIndex),
      ...(color ? { color } : {}),
      ...(browserRoute ? { browserRoute } : {}),
      ...(sidebarColumns ? { sidebarColumns } : {}),
      ...(groupLink ? { link: groupLink } : {}),
      ...(groupLinkNameOverride ? { linkNameOverride: groupLinkNameOverride } : {}),
      ...(linkDirectoryNames ? { linkDirectoryNames } : {}),
      directories,
    } satisfies Group;
  });
  return reindex(normalized.sort(byOrder));
}

/**
 * Read the first location of a group tree (first group → that group's first directory).
 *
 * By default the input is passed through `normalizeGroups`, so raw persisted or imported
 * data is safe to hand in. Callers that *already* hold `normalizeGroups` output should pass
 * `{ normalized: true }` — otherwise the whole tree gets normalized a second time just to
 * read two ids (measured ~3 ms on a 4000-item config, ~42% of the startup restore cost).
 *
 * The fast path is equivalent because `normalizeGroups` ends with `reindex(sort(byOrder))`:
 * its output is ordered and re-indexed from 0, so index 0 is the first group / directory.
 * If the shape is unexpected it falls back to the defensive path.
 */
export function getFirstDirectory(
  groups: unknown,
  options?: { normalized?: boolean },
): { groupId: string; directoryId: string } {
  if (options?.normalized) {
    const list = Array.isArray(groups) ? groups as Group[] : [];
    const group = list[0];
    const directory = group?.directories?.[0];
    if (group?.id && directory?.id) return { groupId: group.id, directoryId: directory.id };
  }
  const sortedGroups = normalizeGroups(groups);
  const group = sortedGroups[0];
  const dir = group.directories[0];
  return { groupId: group.id, directoryId: dir.id };
}

export function cleanDisplayPatch(patch: DirectoryDisplaySettings): DirectoryDisplaySettings | undefined {
  const next = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as DirectoryDisplaySettings;
  return Object.keys(next).length ? next : undefined;
}

function clampDisplayNumber(value: unknown, min: number, max: number, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
}

function legacyBackgroundPoint(position: unknown): { x: number; y: number } {
  switch (position) {
    case 'top': return { x: 50, y: 0 };
    case 'bottom': return { x: 50, y: 100 };
    case 'left': return { x: 0, y: 50 };
    case 'right': return { x: 100, y: 50 };
    default: return { x: 50, y: 50 };
  }
}

export function normalizeDisplay(value?: unknown): DisplaySettings {
  const display = asRecord(value) as Partial<DisplaySettings>;
  const legacyScale = display.uiScale;
  const mainUiScale = display?.mainUiScale ?? legacyScale ?? defaultDisplay.mainUiScale;
  const settingsUiScale = display?.settingsUiScale ?? legacyScale ?? defaultDisplay.settingsUiScale;
  const mainLegacyPoint = legacyBackgroundPoint(display?.backgroundPosition);
  const settingsLegacyPoint = legacyBackgroundPoint(display?.settingsBackgroundPosition);
  const backgroundImage = String(display?.backgroundImage ?? defaultDisplay.backgroundImage).replace(/[\r\n\t]/g, '').trim();
  const settingsBackgroundImage = String(display?.settingsBackgroundImage ?? defaultDisplay.settingsBackgroundImage).replace(/[\r\n\t]/g, '').trim();
  return {
    ...defaultDisplay,
    ...(display ?? {}),
    modernWinUI3Mode: display?.modernWinUI3Mode === true,
    colorfulTextEnabled: display?.colorfulTextEnabled !== false,
    fontFamily: normalizeFontFamily(display?.fontFamily),
    fontApplyAreas: normalizeFontApplyAreas(display?.fontApplyAreas),
    fontScale: normalizeFontScale(display?.fontScale),
    settingsFontSize: Math.round(clampDisplayNumber(display?.settingsFontSize, 9, 20, defaultDisplay.settingsFontSize)),
    showFullItemName: display?.showFullItemName === true,
    presentationMode: display?.presentationMode === true,
    // 旧配置没有记录关闭的原因，已有布尔值一律保留；缺省时使用新版默认值。
    autoFillGrid: typeof display.autoFillGrid === 'boolean' ? display.autoFillGrid : defaultDisplay.autoFillGrid,
    uiScale: normalizeUiScale(legacyScale ?? mainUiScale),
    mainUiScale: normalizeUiScale(mainUiScale),
    settingsUiScale: normalizeUiScale(settingsUiScale),
    itemIconResolveMode: (['auto', 'read_icon_as_data_url', 'get_file_icon'] as const).includes((display?.itemIconResolveMode ?? defaultDisplay.itemIconResolveMode) as any) ? (display?.itemIconResolveMode ?? defaultDisplay.itemIconResolveMode) : defaultDisplay.itemIconResolveMode,
    iconParallelTasks: Math.max(1, Math.min(8, Math.round(Number(display?.iconParallelTasks ?? defaultDisplay.iconParallelTasks) || defaultDisplay.iconParallelTasks))),
    autoSaveWebsiteIcon: display?.autoSaveWebsiteIcon !== false,
    faviconProvider: (['auto', 'page', 'quicker', 'faviconIm', 'iowen', 'google', 'duckduckgo', 'clearbit', 'iconHorse', 'faviconKit', 'yandex', 'direct'] as const).includes((display?.faviconProvider ?? defaultDisplay.faviconProvider) as FaviconProviderId) ? (display?.faviconProvider ?? defaultDisplay.faviconProvider) : defaultDisplay.faviconProvider,
    faviconProviderFallback: display?.faviconProviderFallback !== false,
    toastDurationMs: Math.max(500, Math.min(10000, Math.round(Number(display?.toastDurationMs ?? defaultDisplay.toastDurationMs) || defaultDisplay.toastDurationMs))),
    sortMode: (['custom', 'name', 'type', 'recent', 'frequent'] as const).includes((display?.sortMode ?? defaultDisplay.sortMode) as any) ? (display?.sortMode ?? defaultDisplay.sortMode) : defaultDisplay.sortMode,
    topTabWidth: clampDisplayNumber(display?.topTabWidth, 64, 280, defaultDisplay.topTabWidth),
    topTabHeight: clampDisplayNumber(display?.topTabHeight, 26, 58, defaultDisplay.topTabHeight),
    topTabGap: clampDisplayNumber(display?.topTabGap, 0, 24, defaultDisplay.topTabGap),
    topTabFontSize: clampDisplayNumber(display?.topTabFontSize, 10, 22, defaultDisplay.topTabFontSize),
    topTabBorderWidth: clampDisplayNumber(display?.topTabBorderWidth, 0, 4, defaultDisplay.topTabBorderWidth),
    topTabColorStrength: clampDisplayNumber(display?.topTabColorStrength, 0.04, 0.55, defaultDisplay.topTabColorStrength),
    topTabShape: display?.topTabShape === 'square' ? 'square' : 'round',
    colorFrameBorderWidth: clampDisplayNumber(display?.colorFrameBorderWidth, 0, 4, defaultDisplay.colorFrameBorderWidth),
    colorFrameColorStrength: clampDisplayNumber(display?.colorFrameColorStrength, 0.04, 0.55, defaultDisplay.colorFrameColorStrength),
    colorFrameShape: display?.colorFrameShape === 'square' ? 'square' : 'round',
    colorFrameBlend: display?.colorFrameBlend === 'adjacent' ? 'adjacent' : 'independent',
    colorFrameGroupSize: Math.round(clampDisplayNumber(display?.colorFrameGroupSize, 2, 6, defaultDisplay.colorFrameGroupSize)),
    colorFrameGroupTint: clampDisplayNumber(display?.colorFrameGroupTint, 0, 0.6, defaultDisplay.colorFrameGroupTint),
    colorFrameClusterFrame: display?.colorFrameClusterFrame !== false,
    sidebarColumns: Math.round(clampDisplayNumber(display?.sidebarColumns, 1, 6, defaultDisplay.sidebarColumns)),
    sidebarItemLines: Math.round(clampDisplayNumber(display?.sidebarItemLines, 1, 4, defaultDisplay.sidebarItemLines)),
    sidebarShowFullNames: display?.sidebarShowFullNames === true,
    windowControlStyle: (['round', 'square', 'bar', 'pad'] as const).includes((display?.windowControlStyle ?? defaultDisplay.windowControlStyle) as any) ? (display?.windowControlStyle ?? defaultDisplay.windowControlStyle) : defaultDisplay.windowControlStyle,
    windowControlOrder: normalizeWindowControlOrder(display?.windowControlOrder),
    windowControlHidden: normalizeWindowControlHidden((display as any)?.windowControlHidden),
    sortGroupsSavedOrder: normalizeSortGroupsSavedOrder((display as any)?.sortGroupsSavedOrder),
    sortItemsSavedOrder: normalizeSortGroupsSavedOrder((display as any)?.sortItemsSavedOrder),
    backgroundEnabled: display?.backgroundEnabled === true && Boolean(backgroundImage),
    backgroundImage,
    backgroundMediaKind: (['auto', 'image', 'video'] as const).includes((display?.backgroundMediaKind ?? defaultDisplay.backgroundMediaKind) as any) ? (display?.backgroundMediaKind ?? defaultDisplay.backgroundMediaKind) : defaultDisplay.backgroundMediaKind,
    backgroundOpacity: clampDisplayNumber(display?.backgroundOpacity, 0, 1, defaultDisplay.backgroundOpacity),
    backgroundDim: clampDisplayNumber(display?.backgroundDim, 0, 0.9, defaultDisplay.backgroundDim),
    backgroundBlur: clampDisplayNumber(display?.backgroundBlur, 0, 32, defaultDisplay.backgroundBlur),
    backgroundFit: (['cover', 'contain', 'stretch', 'tile'] as const).includes((display?.backgroundFit ?? defaultDisplay.backgroundFit) as any) ? (display?.backgroundFit ?? defaultDisplay.backgroundFit) : defaultDisplay.backgroundFit,
    backgroundPosition: (['center', 'top', 'bottom', 'left', 'right'] as const).includes((display?.backgroundPosition ?? defaultDisplay.backgroundPosition) as any) ? (display?.backgroundPosition ?? defaultDisplay.backgroundPosition) : defaultDisplay.backgroundPosition,
    backgroundPositionX: clampDisplayNumber((display as any)?.backgroundPositionX, 0, 100, mainLegacyPoint.x),
    backgroundPositionY: clampDisplayNumber((display as any)?.backgroundPositionY, 0, 100, mainLegacyPoint.y),
    backgroundMotionEnabled: display?.backgroundMotionEnabled !== false,
    backgroundPlaybackRate: clampDisplayNumber(display?.backgroundPlaybackRate, 0.25, 2, defaultDisplay.backgroundPlaybackRate),
    backgroundPauseWhenHidden: display?.backgroundPauseWhenHidden !== false,
    backgroundContainAmbient: display?.backgroundContainAmbient !== false,
    backgroundPanelOpacity: clampDisplayNumber(display?.backgroundPanelOpacity, 0.2, 1, defaultDisplay.backgroundPanelOpacity),
    settingsBackgroundEnabled: display?.settingsBackgroundEnabled === true && Boolean(settingsBackgroundImage),
    settingsBackgroundImage,
    settingsBackgroundMediaKind: (['auto', 'image', 'video'] as const).includes((display?.settingsBackgroundMediaKind ?? defaultDisplay.settingsBackgroundMediaKind) as any) ? (display?.settingsBackgroundMediaKind ?? defaultDisplay.settingsBackgroundMediaKind) : defaultDisplay.settingsBackgroundMediaKind,
    settingsBackgroundOpacity: clampDisplayNumber(display?.settingsBackgroundOpacity, 0, 1, defaultDisplay.settingsBackgroundOpacity),
    settingsBackgroundDim: clampDisplayNumber(display?.settingsBackgroundDim, 0, 0.9, defaultDisplay.settingsBackgroundDim),
    settingsBackgroundBlur: clampDisplayNumber(display?.settingsBackgroundBlur, 0, 32, defaultDisplay.settingsBackgroundBlur),
    settingsBackgroundFit: (['cover', 'contain', 'stretch', 'tile'] as const).includes((display?.settingsBackgroundFit ?? defaultDisplay.settingsBackgroundFit) as any) ? (display?.settingsBackgroundFit ?? defaultDisplay.settingsBackgroundFit) : defaultDisplay.settingsBackgroundFit,
    settingsBackgroundPosition: (['center', 'top', 'bottom', 'left', 'right'] as const).includes((display?.settingsBackgroundPosition ?? defaultDisplay.settingsBackgroundPosition) as any) ? (display?.settingsBackgroundPosition ?? defaultDisplay.settingsBackgroundPosition) : defaultDisplay.settingsBackgroundPosition,
    settingsBackgroundPositionX: clampDisplayNumber((display as any)?.settingsBackgroundPositionX, 0, 100, settingsLegacyPoint.x),
    settingsBackgroundPositionY: clampDisplayNumber((display as any)?.settingsBackgroundPositionY, 0, 100, settingsLegacyPoint.y),
    settingsBackgroundMotionEnabled: display?.settingsBackgroundMotionEnabled !== false,
    settingsBackgroundPlaybackRate: clampDisplayNumber(display?.settingsBackgroundPlaybackRate, 0.25, 2, defaultDisplay.settingsBackgroundPlaybackRate),
    settingsBackgroundPauseWhenHidden: display?.settingsBackgroundPauseWhenHidden !== false,
    settingsBackgroundContainAmbient: display?.settingsBackgroundContainAmbient !== false,
    settingsBackgroundPanelOpacity: clampDisplayNumber(display?.settingsBackgroundPanelOpacity, 0.2, 1, defaultDisplay.settingsBackgroundPanelOpacity),
    settingsBackgroundGlassEffect: display?.settingsBackgroundGlassEffect === true,
    settingsBackgroundGlassBlur: clampDisplayNumber(display?.settingsBackgroundGlassBlur, 0, 40, defaultDisplay.settingsBackgroundGlassBlur),
    settingsBackgroundGlassSaturation: clampDisplayNumber(display?.settingsBackgroundGlassSaturation, 1, 1.8, defaultDisplay.settingsBackgroundGlassSaturation),
    settingsBackgroundGlassHighlight: clampDisplayNumber(display?.settingsBackgroundGlassHighlight, 0, 1, defaultDisplay.settingsBackgroundGlassHighlight)
  };
}

