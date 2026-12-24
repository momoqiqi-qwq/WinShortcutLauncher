import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useDragDrop } from './useDragDrop';
import { useAppStore } from '../stores/appStore';
import { uiWebsiteNameChoice } from '../lib/uiDialog';
import { createFastShortcutItemsFromPaths, createUrlShortcut, hydrateShortcutItemsFromPaths } from '../lib/createShortcutItems';
import { resolveWebsiteTitle, shouldApplyDeferredWebsiteTitle, websiteMetadataPatch } from '../lib/websiteTitle';
import { buildOnlineFaviconUrl } from '../lib/faviconProviders';
import { showLauncherNotice } from '../lib/notify';
import {
  cleanDroppedTitle,
  extractDroppedFilePaths,
  extractDroppedPlainTextAsync,
  extractDroppedWebLinkAsync,
  getDropTypeSummary,
  getDroppedUrlShortcutFile,
  nameFromDroppedUrlFile,
  normalizeDroppedUrl,
  readDroppedUrlShortcutFile,
  shouldAcceptExternalDropCandidate,
  websiteAddressName,
} from '../lib/browserDrop';
import { flushActiveNoteDraft } from '../lib/noteDraftBridge';
import {
  NATIVE_EXTERNAL_DRAG_STATE_EVENT,
  NATIVE_EXTERNAL_DROP_EVENT,
  type NativeExternalDragStatePayload,
  type NativeExternalDropPayload,
} from '../lib/nativeExternalDrop';
import { consumeIconDrop, isIconDropZoneAt, isIconDropZoneElement, toCssPoint } from '../lib/iconDrop';
import { isStartMenuDirectory } from '../lib/startMenu';
import { isMappedDirectory } from '../lib/mappedFolder';
import { copyHtmlIntoFolder, getHtmlPath, isHtmlDirectory } from '../lib/htmlFolder';
import { imageCardPatch, isImageFilePath } from '../lib/imageCard';
import type { BrowserRouteOverride, Directory, Group, ItemClickAction } from '../types';

export type DropTargetSelection = { groupId: string; directoryId: string } | null;

type WebsiteDropControllerOptions = {
  disabled: boolean;
};

type DropTiming = {
  source: 'html' | 'native';
  startedAt: number;
  dropReceivedMs?: number;
  dialogShownMs?: number;
  titleMs?: number;
  faviconMs?: number;
  titleSource?: 'network/cache' | 'browser';
  titleExpected?: boolean;
  loggedFinal?: boolean;
};

async function resolveDroppedWebsiteIcon(url: string, saveLocal: boolean, providerId = 'auto', fallback = true) {
  if (saveLocal) {
    const localIcon = await invoke<string>('fetch_website_favicon', { url, providerId, fallback }).catch(() => '');
    if (localIcon) return localIcon;
  }
  return buildOnlineFaviconUrl(url, providerId as any);
}

function elapsedMs(timing: DropTiming) {
  return Math.max(0, Math.round(performance.now() - timing.startedAt));
}

function logDropTiming(timing: DropTiming) {
  if (timing.loggedFinal || timing.faviconMs == null || (timing.titleExpected && timing.titleMs == null)) return;
  const dialog = timing.dialogShownMs == null ? 'Dialog skipped' : `Dialog shown ${timing.dialogShownMs}ms`;
  const title = timing.titleMs == null
    ? 'Title skipped'
    : timing.titleSource === 'browser'
      ? `Title supplied ${timing.titleMs}ms`
      : `Title ${timing.titleMs}ms`;
  timing.loggedFinal = true;
  const received = timing.dropReceivedMs ?? 0;
  console.info(`[website-drop-timing:${timing.source}] Drop received ${received}ms → ${dialog} → ${title} → Favicon ${timing.faviconMs}ms`);
}

function findFirstNormalDirectory(group?: Group): DropTargetSelection {
  if (!group) return null;
  const directory = group.directories.find((entry) => (entry.kind ?? 'normal') === 'normal');
  return directory ? { groupId: group.id, directoryId: directory.id } : null;
}

function findDirectoryById(directoryId: string): Directory | undefined {
  for (const group of useAppStore.getState().groups) {
    const directory = group.directories.find((entry) => entry.id === directoryId);
    if (directory) return directory;
  }
  return undefined;
}

/** 普通子目录、便签子目录、镜像子目录（开始菜单 / 映射文件夹）和 HTML 子目录都能接收拖入。 */
function isDropAcceptingDirectory(directory?: Directory) {
  const kind = directory?.kind ?? 'normal';
  return kind === 'normal' || kind === 'startMenu' || kind === 'mapped' || kind === 'notes' || kind === 'html';
}

function findDropDirectoryId(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  return target.closest<HTMLElement>('[data-directory-id]')?.dataset.directoryId ?? null;
}

function findDropGroupId(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  return target.closest<HTMLElement>('[data-group-id]')?.dataset.groupId ?? null;
}

function previewDropGroupId(target: EventTarget | null) {
  const groupId = findDropGroupId(target);
  if (groupId) return groupId;
  const directoryId = findDropDirectoryId(target);
  if (!directoryId) return null;
  return useAppStore.getState().groups.find((group) => group.directories.some((directory) => directory.id === directoryId))?.id ?? null;
}

function targetFromClientPoint(x?: number, y?: number) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const rawX = Number(x);
  const rawY = Number(y);
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  // Windows OLE / Tauri 提供物理坐标；elementFromPoint 使用 CSS 像素。
  return document.elementFromPoint(rawX / dpr, rawY / dpr);
}

function resolvePreferredTarget(target: EventTarget | null): DropTargetSelection {
  const state = useAppStore.getState();
  const directoryId = findDropDirectoryId(target);
  if (directoryId) {
    for (const group of state.groups) {
      const directory = group.directories.find((entry) => entry.id === directoryId);
      if (directory && isDropAcceptingDirectory(directory)) {
        return { groupId: group.id, directoryId: directory.id };
      }
    }
  }

  const groupId = findDropGroupId(target);
  if (!groupId) return null;
  const group = state.groups.find((entry) => entry.id === groupId);
  const existing = findFirstNormalDirectory(group);
  if (existing) return existing;
  if (!group) return null;
  const createdDirectoryId = state.addDirectory(group.id, '常用', 'normal');
  showLauncherNotice(`已为「${group.name}」新建普通子目录“常用”`);
  return { groupId: group.id, directoryId: createdDirectoryId };
}

/**
 * v175: 按落点坐标找目标子目录（原生拖拽用）。
 *
 * 刻意**不做**「父目录下没有普通子目录就自动建一个」那套兜底 ——
 * 原生拖拽只应该落到用户真正压着的那个子目录上，找不到就交给当前子目录。
 */
function resolvePointTarget(point: { x: number; y: number }): DropTargetSelection {
  const element = targetFromClientPoint(point.x, point.y);
  const directoryId = findDropDirectoryId(element);
  if (!directoryId) return null;
  const state = useAppStore.getState();
  for (const group of state.groups) {
    const directory = group.directories.find((entry) => entry.id === directoryId);
    if (directory && isDropAcceptingDirectory(directory)) {
      return { groupId: group.id, directoryId: directory.id };
    }
  }
  return null;
}

function activeFallbackTarget(): DropTargetSelection {
  const state = useAppStore.getState();
  const activeGroup = state.getActiveGroup();
  const activeDirectory = state.getActiveDirectory();
  if (activeGroup && activeDirectory && isDropAcceptingDirectory(activeDirectory)) {
    return { groupId: activeGroup.id, directoryId: activeDirectory.id };
  }
  return findFirstNormalDirectory(activeGroup);
}

function isNotesDirectory(entry?: Directory) {
  return (entry?.kind ?? 'normal') === 'notes';
}

/** v150: 这次拖入的目标是不是便签子目录；是就返回它，否则 null。 */
function resolveNoteTarget(preferredTarget?: DropTargetSelection): DropTargetSelection {
  const target = preferredTarget ?? activeFallbackTarget();
  if (!target) return null;
  return isNotesDirectory(findDirectoryById(target.directoryId)) ? target : null;
}

/**
 * v150: 把拖入的文字 / 网址追加到便签。
 * 写 store 前先把打开中的便签草稿落盘，否则 450ms 后的自动保存会把追加内容覆盖掉。
 */
function appendDroppedTextToNote(directoryId: string, rawText: string) {
  const text = (rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!text) return false;
  flushActiveNoteDraft();
  useAppStore.getState().appendDirectoryNote(directoryId, text);
  return true;
}

/**
 * v175: 拖到 HTML 子目录 —— 把页面**复制**进那个文件夹，然后立刻重扫。
 *
 * 只复制不移动：原件留在用户拖出来的地方。
 * 文件夹也可以拖（整页连同 css/js/图片一起过去），重名不会覆盖，会自动加序号。
 */
export async function copyDroppedHtml(directoryId: string, paths: string[]) {
  const clean = paths.map((path) => path.trim()).filter(Boolean);
  if (!clean.length) return;
  const directory = findDirectoryById(directoryId);
  const root = getHtmlPath(directory);
  if (!root) {
    showLauncherNotice('这个 HTML 子目录还没有选择文件夹');
    return;
  }
  const label = directory?.name ?? 'HTML 子目录';
  try {
    const result = await copyHtmlIntoFolder(root, clean);
    const parts: string[] = [];
    if (result.copied.length) {
      const state = useAppStore.getState();
      const group = state.groups.find((entry) => entry.directories.some((item) => item.id === directoryId && isHtmlDirectory(item) && getHtmlPath(item) === root));
      if (group) {
        if (result.containsFolders) state.updateHtmlView(directoryId, { recursive: true });
        await state.refreshHtmlFolder(directoryId, true);
        if (useAppStore.getState().htmlError[directoryId]) {
          parts.push(`已复制到「${label}」，但刷新失败：${useAppStore.getState().htmlError[directoryId]}`);
        } else {
          parts.push(`已复制 ${result.copied.length} 个文件或文件夹到「${label}」`);
        }
        // 复制完成后进入实际接收的子目录，立即展示新卡片。
        state.setActiveGroup(group.id);
        state.setActiveDirectory(directoryId);
      } else {
        parts.push(`已复制到「${label}」原绑定的文件夹，目录配置已变更`);
      }
    }
    if (result.skipped.length) parts.push(`${result.skipped.length} 个跳过：${result.skipped[0]}`);
    showLauncherNotice(parts.length ? parts.join('；') : '没有复制任何页面');
  } catch (error) {
    showLauncherNotice(`复制到「${label}」失败：${String(error)}`);
  }
}

/** 拖到镜像子目录：直接在该文件夹里生成快捷方式，不进「添加快捷项目」对话框。 */
async function addPathsToMirror(directoryId: string, paths: string[]) {
  const clean = paths.map((path) => path.trim()).filter(Boolean);
  if (!clean.length) return;
  const isMapped = isMappedDirectory(findDirectoryById(directoryId));
  const label = isMapped ? '映射文件夹' : '开始菜单';
  try {
    const result = isMapped
      ? await useAppStore.getState().addToMappedFolder(directoryId, clean)
      : await useAppStore.getState().addToStartMenu(clean);
    const parts: string[] = [];
    if (result.created.length) parts.push(`已在${label}创建 ${result.created.length} 个快捷方式`);
    if (result.skipped.length) parts.push(`${result.skipped.length} 个已在${label}中，已跳过`);
    if (result.errors.length) parts.push(`失败 ${result.errors.length} 个：${result.errors[0]}`);
    showLauncherNotice(parts.length ? parts.join('；') : '没有写入任何快捷方式');
  } catch (error) {
    showLauncherNotice(`写入${label}失败：${String(error)}`);
  }
}

export function useWebsiteDropController({ disabled }: WebsiteDropControllerOptions) {
  const [dropPaths, setDropPaths] = useState<string[]>([]);
  const [dropImportTarget, setDropImportTarget] = useState<DropTargetSelection>(null);
  const [webDragHover, setWebDragHover] = useState(false);
  const [externalDropTargetGroupId, setExternalDropTargetGroupId] = useState<string | null>(null);

  const handleDroppedWebLink = useCallback(async (
    link: { url: string; name?: string },
    preferredTarget?: DropTargetSelection,
    timingSource: DropTiming['source'] = 'html',
    startedAt = performance.now(),
  ) => {
    if (disabled) return;
    const timing: DropTiming = { source: timingSource, startedAt };
    timing.dropReceivedMs = elapsedMs(timing);
    const state = useAppStore.getState();
    const resolvedTarget = preferredTarget ?? activeFallbackTarget();
    if (!resolvedTarget) {
      showLauncherNotice('当前没有可添加网址的普通子目录');
      return;
    }

    // v150: 拖到便签子目录：网址原样作为文本落进便签，新内容自动隔一行。
    if (isNotesDirectory(findDirectoryById(resolvedTarget.directoryId))) {
      appendDroppedTextToNote(resolvedTarget.directoryId, link.url);
      showLauncherNotice('已追加到便签');
      return;
    }

    // 拖到镜像子目录：写成那个真实文件夹里的 .url 快捷方式。
    const mirrorDirectory = findDirectoryById(resolvedTarget.directoryId);
    // v175: HTML 子目录只收网页文件，网址没有「落盘」的意义，直接说明白。
    if (isHtmlDirectory(mirrorDirectory)) {
      showLauncherNotice('HTML 子目录只收 .html / .htm 文件：把网页文件拖进来，网址请拖到普通子目录');
      return;
    }
    if (isStartMenuDirectory(mirrorDirectory) || isMappedDirectory(mirrorDirectory)) {
      const isMapped = isMappedDirectory(mirrorDirectory);
      const label = isMapped ? '映射文件夹' : '开始菜单';
      const urlName = await resolveWebsiteTitle(link.url, link.name)
        || websiteAddressName(link.url)
        || createUrlShortcut(link.url).name;
      try {
        if (isMapped) {
          await useAppStore.getState().addUrlToMappedFolder(resolvedTarget.directoryId, link.url, urlName);
        } else {
          await useAppStore.getState().addUrlToStartMenu(link.url, urlName);
        }
        showLauncherNotice(`已在${label}创建网址快捷方式：${urlName}`);
      } catch (error) {
        showLauncherNotice(`写入${label}失败：${String(error)}`);
      }
      return;
    }

    const droppedName = cleanDroppedTitle(link.name || '', link.url);
    timing.titleExpected = true;
    const shouldPromptRename = state.behavior.promptRenameDroppedWebsite !== false;
    const addressName = websiteAddressName(link.url) || createUrlShortcut(link.url).name;
    let titlePromise: Promise<string> | null = null;
    let iconPromise: Promise<string> | null = null;

    const loadTitle = () => {
      if (!titlePromise) {
        titlePromise = resolveWebsiteTitle(link.url, droppedName).finally(() => {
          timing.titleMs = elapsedMs(timing);
          timing.titleSource = droppedName ? 'browser' : 'network/cache';
          logDropTiming(timing);
        });
      }
      return titlePromise;
    };
    const loadIcon = () => {
      if (!iconPromise) {
        iconPromise = resolveDroppedWebsiteIcon(
          link.url,
          state.display.autoSaveWebsiteIcon !== false,
          state.display.faviconProvider ?? 'auto',
          state.display.faviconProviderFallback !== false,
        ).finally(() => {
          timing.faviconMs = elapsedMs(timing);
          logDropTiming(timing);
        });
      }
      return iconPromise;
    };

    let finalName = droppedName || createUrlShortcut(link.url).name;
    let applyLateTitle = !shouldPromptRename;
    let selectedBrowserRoute: BrowserRouteOverride | undefined;
    let selectedSingleClickAction: ItemClickAction | undefined;
    let selectedDoubleClickAction: ItemClickAction | undefined;
    // v156: 标题请求立刻起跑，和对话框首帧并行。
    // 原实现要等对话框 rAF 回调才发请求，白白多等一帧到几帧；这里提前，
    // 上面 uiWebsiteNameChoice 传的仍是同一个 in-flight promise，不会重复请求。
    void loadTitle();
    if (shouldPromptRename) {
      const choice = await uiWebsiteNameChoice(
        finalName,
        addressName,
        loadTitle,
        () => {
          if (timing.dialogShownMs == null) timing.dialogShownMs = elapsedMs(timing);
          void loadIcon();
          logDropTiming(timing);
        },
        {
          url: link.url,
          browserRoute: { mode: 'inherit' },
          singleClickAction: 'inherit',
          doubleClickAction: 'inherit',
        },
      );
      if (!choice) return;
      finalName = choice.name.trim().slice(0, 120);
      applyLateTitle = shouldApplyDeferredWebsiteTitle(choice);
      selectedBrowserRoute = choice.browserRoute;
      selectedSingleClickAction = choice.singleClickAction;
      selectedDoubleClickAction = choice.doubleClickAction;
    } else {
      void loadIcon();
    }

    const item = createUrlShortcut(link.url, finalName);
    if (selectedBrowserRoute) item.browserRoute = selectedBrowserRoute;
    if (selectedSingleClickAction && selectedSingleClickAction !== 'inherit') item.singleClickAction = selectedSingleClickAction;
    if (selectedDoubleClickAction && selectedDoubleClickAction !== 'inherit') item.doubleClickAction = selectedDoubleClickAction;
    state.addItems(resolvedTarget.groupId, resolvedTarget.directoryId, [item]);
    showLauncherNotice(`已添加网站：${item.name}`);

    const applyMetadata = (icon: string, title: string) => {
      const currentState = useAppStore.getState();
      const patch = websiteMetadataPatch(item, currentState.getItemById(item.id), icon, title);
      if (Object.keys(patch).length) currentState.updateItem(item.id, patch);
    };
    // 中文标题就绪即可显示，不等待较慢的图标服务。
    await Promise.all([
      loadIcon().then((icon) => applyMetadata(icon, '')),
      applyLateTitle ? loadTitle().then((title) => applyMetadata('', title)) : Promise.resolve(),
    ]);
  }, [disabled]);

  const handleDropPaths = useCallback((paths: string[], preferredTarget?: DropTargetSelection, timingSource: DropTiming['source'] = 'html', startedAt = performance.now()) => {
    if (disabled || !paths.length) return;
    // v150: 拖到便签子目录：普通文件路径直接作为一行文字记进便签（.url 仍走下面的网址解析）。
    const noteTargetForPaths = resolveNoteTarget(preferredTarget);
    if (noteTargetForPaths && !paths.some((path) => /\.(url|website)$/i.test(path.trim()))) {
      const noteText = paths.map((path) => path.trim()).filter(Boolean).join('\n');
      if (appendDroppedTextToNote(noteTargetForPaths.directoryId, noteText)) {
        showLauncherNotice('已追加到便签');
        return;
      }
    }
    // v175: 落在 HTML 子目录上：把页面复制进去并立刻重扫，不进「添加快捷项目」对话框。
    const htmlTarget = preferredTarget ?? activeFallbackTarget();
    const htmlDirectory = htmlTarget ? findDirectoryById(htmlTarget.directoryId) : undefined;
    if (htmlTarget && isHtmlDirectory(htmlDirectory)) {
      void copyDroppedHtml(htmlTarget.directoryId, paths);
      return;
    }
    // 落在镜像子目录上：直接写进那个真实文件夹，不再弹「添加快捷项目」。
    const mirrorTarget = preferredTarget ?? activeFallbackTarget();
    const mirrorDirectory = mirrorTarget ? findDirectoryById(mirrorTarget.directoryId) : undefined;
    if (mirrorTarget && (isStartMenuDirectory(mirrorDirectory) || isMappedDirectory(mirrorDirectory))) {
      void addPathsToMirror(mirrorTarget.directoryId, paths);
      return;
    }
    // v283：图片文件拖进来直接建成「图片卡片」项目，不再进「添加快捷项目」对话框。
    const imageTarget = preferredTarget ?? activeFallbackTarget();
    const imagePaths = imageTarget ? paths.filter((path) => isImageFilePath(path.trim())) : [];
    const restPaths = imagePaths.length ? paths.filter((path) => !isImageFilePath(path.trim())) : paths;
    if (imageTarget && imagePaths.length) {
      const imageItems = createFastShortcutItemsFromPaths(imagePaths).map((item) => ({ ...item, ...imageCardPatch() }));
      useAppStore.getState().addItems(imageTarget.groupId, imageTarget.directoryId, imageItems);
      showLauncherNotice(imagePaths.length > 1 ? `已添加 ${imagePaths.length} 个图片项目` : '已添加图片项目');
      void hydrateShortcutItemsFromPaths(imagePaths, imageItems.map((item) => item.id), (itemId, patch) => {
        useAppStore.getState().updateItem(itemId, patch);
      }).catch(() => undefined);
      if (!restPaths.length) return;
    }
    void (async () => {
      const filePaths: string[] = [];
      for (const path of restPaths) {
        if (/\.(url|website)$/i.test(path.trim())) {
          const resolvedUrl = await invoke<string>('read_url_shortcut', { path }).catch(() => '');
          const normalizedUrl = normalizeDroppedUrl(resolvedUrl || '');
          if (normalizedUrl) {
            await handleDroppedWebLink({ url: normalizedUrl, name: nameFromDroppedUrlFile(path, normalizedUrl) }, preferredTarget, timingSource, startedAt);
            continue;
          }
        }
        filePaths.push(path);
      }
      if (filePaths.length) {
        setDropImportTarget(preferredTarget ?? null);
        setDropPaths(filePaths);
      }
    })();
  }, [disabled, handleDroppedWebLink]);

  useEffect(() => {
    let disposed = false;
    let unlistenDrop: (() => void) | undefined;
    let unlistenState: (() => void) | undefined;

    void listen<NativeExternalDropPayload>(NATIVE_EXTERNAL_DROP_EVENT, ({ payload }) => {
      setWebDragHover(false);
      setExternalDropTargetGroupId(null);
      if (disabled) return;
      // v215: 落在「编辑快捷项目 → 图标」框里的文件是图标来源，不是要新建的项目。
      if (consumeIconDrop({ paths: payload.paths || [], point: toCssPoint(payload.x, payload.y) })) return;
      const startedAt = performance.now();
      const pointTarget = targetFromClientPoint(payload.x, payload.y);
      const preferredTarget = resolvePreferredTarget(pointTarget);

      // 文件可能同时携带网页地址；HTML 子目录优先接收真实文件。
      const paths = (payload.paths || []).filter(Boolean);
      const fileTarget = preferredTarget ?? activeFallbackTarget();
      if (paths.length && fileTarget && isHtmlDirectory(findDirectoryById(fileTarget.directoryId))) {
        handleDropPaths(paths, fileTarget, 'native', startedAt);
        return;
      }

      // v150: 拖到便签子目录：原始文字优先（微信 / QQ 会话文本），没有文字才落网址。
      const noteTarget = resolveNoteTarget(preferredTarget);
      if (noteTarget) {
        const noteText = (payload.text || '').trim() ? payload.text : payload.url;
        if (appendDroppedTextToNote(noteTarget.directoryId, noteText || '')) {
          showLauncherNotice('已追加到便签');
          return;
        }
      }

      const url = normalizeDroppedUrl(payload.url || '');
      if (url) {
        void handleDroppedWebLink({ url, name: payload.title || undefined }, preferredTarget, 'native', startedAt);
        return;
      }

      if (paths.length) {
        handleDropPaths(paths, preferredTarget, 'native', startedAt);
        return;
      }

      const formatSummary = (payload.formats || []).join(', ');
      console.warn('[native-browser-drop] unrecognized external drop', payload);
      if (/x-moz-tabbrowser-tab/i.test(formatSummary)) {
        showLauncherNotice('检测到 Firefox/Floorp 标签页内部拖拽，但没有可读取的网址。请从地址栏左侧站点图标、地址栏网址或网页链接拖入。');
      } else {
        showLauncherNotice(formatSummary
          ? `Windows 已接受拖拽，但没有识别出网址或文件（${formatSummary}）`
          : 'Windows 已接受拖拽，但没有识别出网址或文件');
      }
    }).then((unlisten) => {
      if (disposed) unlisten();
      else unlistenDrop = unlisten;
    }).catch((error) => console.error('[native-browser-drop] drop listener failed', error));

    void listen<NativeExternalDragStatePayload>(NATIVE_EXTERNAL_DRAG_STATE_EVENT, ({ payload }) => {
      if (disabled) return;
      // v215: 光标压在图标框上时不要弹「拖到这里新建项目」的落点提示。
      if (payload.hovering && isIconDropZoneAt(payload.x, payload.y)) {
        setWebDragHover(false);
        setExternalDropTargetGroupId(null);
        return;
      }
      setWebDragHover(Boolean(payload.hovering));
      if (!payload.hovering) {
        setExternalDropTargetGroupId(null);
        return;
      }
      const target = targetFromClientPoint(payload.x, payload.y);
      setExternalDropTargetGroupId(previewDropGroupId(target));
    }).then((unlisten) => {
      if (disposed) unlisten();
      else unlistenState = unlisten;
    }).catch((error) => console.error('[native-browser-drop] state listener failed', error));

    return () => {
      disposed = true;
      unlistenDrop?.();
      unlistenState?.();
    };
  }, [disabled, handleDroppedWebLink, handleDropPaths]);

  // v175: 原生拖拽也带上落点坐标 —— 拖到左侧某个 HTML 子目录上时才复制到「那个」文件夹，
  // 而不是一律落到当前打开的子目录。
  const { dragHover } = useDragDrop((paths, point) => {
    // v215: 落在「编辑快捷项目 → 图标」框里的文件喂给图标字段，不再新建项目。
    if (consumeIconDrop({ paths, point: toCssPoint(point?.x, point?.y) })) return;
    const target = point ? resolvePointTarget(point) : undefined;
    handleDropPaths(paths, target, 'native');
  }, !disabled);

  useEffect(() => {
    function maybeAcceptExternalDrag(event: DragEvent) {
      if (disabled) return false;
      return shouldAcceptExternalDropCandidate(event.dataTransfer);
    }

    function handleExternalDragEnter(event: DragEvent) {
      if (!maybeAcceptExternalDrag(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      // v215: 压在图标框上时不显示「拖到这里新建项目」的落点提示。
      if (isIconDropZoneElement(event.target)) {
        setWebDragHover(false);
        setExternalDropTargetGroupId(null);
        return;
      }
      setWebDragHover(true);
      setExternalDropTargetGroupId(previewDropGroupId(event.target));
    }

    function handleExternalDragOver(event: DragEvent) {
      if (!maybeAcceptExternalDrag(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      if (isIconDropZoneElement(event.target)) {
        setWebDragHover(false);
        setExternalDropTargetGroupId(null);
        return;
      }
      setWebDragHover(true);
      setExternalDropTargetGroupId(previewDropGroupId(event.target));
    }

    function handleExternalDragLeave(event: DragEvent) {
      const related = event.relatedTarget as Node | null;
      if (related && document.documentElement.contains(related)) return;
      setWebDragHover(false);
      setExternalDropTargetGroupId(null);
    }

    async function handleExternalDrop(event: DragEvent) {
      const startedAt = performance.now();
      const dataTransfer = event.dataTransfer;
      if (!dataTransfer || !shouldAcceptExternalDropCandidate(dataTransfer)) {
        setWebDragHover(false);
        setExternalDropTargetGroupId(null);
        return;
      }
      event.preventDefault();
      event.stopPropagation();

      const typeSummary = getDropTypeSummary(dataTransfer);
      const urlShortcutFile = getDroppedUrlShortcutFile(dataTransfer);
      const files = extractDroppedFilePaths(dataTransfer);
      // v215: 落在「编辑快捷项目 → 图标」框里的文件是图标来源，不是要新建的项目。
      if (files.length && consumeIconDrop({ paths: files, point: { x: event.clientX, y: event.clientY } })) {
        setWebDragHover(false);
        setExternalDropTargetGroupId(null);
        return;
      }
      const preferredTarget = resolvePreferredTarget(event.target);

      const fileTarget = preferredTarget ?? activeFallbackTarget();
      if (files.length && fileTarget && isHtmlDirectory(findDirectoryById(fileTarget.directoryId))) {
        setWebDragHover(false);
        setExternalDropTargetGroupId(null);
        handleDropPaths(files, fileTarget, 'html', startedAt);
        return;
      }

      // v150: 拖到便签子目录：优先落原始文字（微信 / QQ 会话文本），没有文字再落网址。
      const noteTarget = resolveNoteTarget(preferredTarget);
      if (noteTarget && !files.length && !urlShortcutFile) {
        const plainText = await extractDroppedPlainTextAsync(dataTransfer);
        const noteLink = plainText ? null : await extractDroppedWebLinkAsync(dataTransfer);
        if (appendDroppedTextToNote(noteTarget.directoryId, plainText || noteLink?.url || '')) {
          setWebDragHover(false);
          setExternalDropTargetGroupId(null);
          showLauncherNotice('已追加到便签');
          return;
        }
      }

      const link = await extractDroppedWebLinkAsync(dataTransfer);

      setWebDragHover(false);
      setExternalDropTargetGroupId(null);

      if (!link && !urlShortcutFile && !files.length) {
        console.warn('[browser-drop] unrecognized external drop', { types: typeSummary });
        if (/x-moz-tabbrowser-tab/i.test(typeSummary)) {
          showLauncherNotice('检测到 Firefox/Floorp 标签页内部拖拽，但浏览器没有向外部应用提供网址。请从地址栏左侧站点图标、地址栏网址或网页链接拖入。');
        } else {
          showLauncherNotice(typeSummary
            ? `浏览器拖拽已到达应用，但没有可读取的网址数据（${typeSummary}）`
            : '浏览器拖拽已到达应用，但浏览器没有暴露可读取的网址数据');
        }
        return;
      }

      if (link) {
        void handleDroppedWebLink(link, preferredTarget, 'html', startedAt);
        return;
      }
      if (urlShortcutFile) {
        void readDroppedUrlShortcutFile(urlShortcutFile).then((fileLink) => {
          if (fileLink) {
            void handleDroppedWebLink(fileLink, preferredTarget, 'html', startedAt);
            return;
          }
          if (files.length) handleDropPaths(files, preferredTarget, 'html', startedAt);
        });
        return;
      }
      if (files.length) handleDropPaths(files, preferredTarget, 'html', startedAt);
    }

    window.addEventListener('dragenter', handleExternalDragEnter, { capture: true });
    window.addEventListener('dragover', handleExternalDragOver, { capture: true });
    window.addEventListener('dragleave', handleExternalDragLeave, { capture: true });
    window.addEventListener('drop', handleExternalDrop, { capture: true });
    document.addEventListener('dragenter', handleExternalDragEnter, { capture: true });
    document.addEventListener('dragover', handleExternalDragOver, { capture: true });
    document.addEventListener('dragleave', handleExternalDragLeave, { capture: true });
    document.addEventListener('drop', handleExternalDrop, { capture: true });
    return () => {
      window.removeEventListener('dragenter', handleExternalDragEnter, { capture: true });
      window.removeEventListener('dragover', handleExternalDragOver, { capture: true });
      window.removeEventListener('dragleave', handleExternalDragLeave, { capture: true });
      window.removeEventListener('drop', handleExternalDrop, { capture: true });
      document.removeEventListener('dragenter', handleExternalDragEnter, { capture: true });
      document.removeEventListener('dragover', handleExternalDragOver, { capture: true });
      document.removeEventListener('dragleave', handleExternalDragLeave, { capture: true });
      document.removeEventListener('drop', handleExternalDrop, { capture: true });
    };
  }, [disabled, handleDroppedWebLink, handleDropPaths]);

  return {
    dragHover,
    webDragHover,
    externalDropTargetGroupId,
    dropPaths,
    dropImportTarget,
    clearDropImport: () => {
      setDropPaths([]);
      setDropImportTarget(null);
    },
  };
}
