import { useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useAppStore } from '../stores/appStore';

function joinPath(directory: string, fileName: string) {
  const dir = directory.trim().replace(/[\\/]+$/, '');
  const safeFile = (fileName.trim() || 'win-launcher-config-autosave.json').replace(/[\\/]/g, '_');
  const sep = dir.includes('\\') ? '\\' : '/';
  return `${dir}${sep}${safeFile}`;
}

// v162: 记住每个路径上一次成功写入的内容。自动保存时内容没变就不再写盘，
// 避免每隔几分钟把同样的配置原样重写一遍（同步盘会因此反复上传）。
// 每次启动后的第一次自动保存仍会写，保证文件存在且是最新的。
const lastSavedByPath = new Map<string, string>();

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

function touchesPersistedConfig(
  next: Record<string, unknown>,
  prev: Record<string, unknown>,
) {
  if (!next || !prev) return true;
  for (const key of PERSISTED_CONFIG_KEYS) {
    if (next[key] !== prev[key]) return true;
  }
  return false;
}

export async function saveConfigToPath(path: string, options: { skipIfUnchanged?: boolean } = {}) {
  const config = useAppStore.getState().exportConfig();
  const serialized = JSON.stringify(config, null, 2);
  if (options.skipIfUnchanged && lastSavedByPath.get(path) === serialized) return false;
  await invoke('save_config', { config: serialized, path });
  lastSavedByPath.set(path, serialized);
  return true;
}

export function getAutoSaveTargetPath(directory: string, fileName: string) {
  if (!directory.trim()) return '';
  return joinPath(directory, fileName);
}

export function useAutoSave() {
  const autoSave = useAppStore((state) => state.autoSave);

  useEffect(() => {
    if ((!autoSave.enabled && autoSave.saveOnExit === false) || !autoSave.directory.trim()) return;
    const intervalMs = Math.max(1, autoSave.intervalMinutes) * 60 * 1000;
    const targetPath = getAutoSaveTargetPath(autoSave.directory, autoSave.fileName);
    let changeSaveTimer: number | null = null;
    let saveInFlight: Promise<void> | null = null;
    let saveQueued = false;

    const saveOnce = () => {
      if (saveInFlight) {
        // Avoid concurrent fs.write calls: an older request finishing last must not overwrite a
        // newer snapshot. Queue one follow-up write so the latest store state wins.
        saveQueued = true;
        return saveInFlight;
      }
      const request = saveConfigToPath(targetPath, { skipIfUnchanged: true })
        .catch((error) => {
          console.error('自动保存配置失败', error);
        })
        .then(() => undefined);
      saveInFlight = request;
      void request.then(() => {
        if (saveInFlight !== request) return;
        saveInFlight = null;
        if (saveQueued) {
          saveQueued = false;
          void saveOnce();
        }
      });
      return request;
    };

    // Keep the configured file current after edits when exit protection is enabled. Windows can
    // terminate the WebView immediately during shutdown, so a recent on-disk copy is safer than
    // relying on an asynchronous pagehide/beforeunload callback at the very end.
    const unsubscribe = (autoSave.enabled || autoSave.saveOnExit !== false) ? useAppStore.subscribe((state, prevState) => {
      // v266: 纯界面状态变化不排保存（退出前的 saveBeforePageExit 仍然无条件保存一次）。
      if (!touchesPersistedConfig(state as never, prevState as never)) return;
      if (changeSaveTimer !== null) window.clearTimeout(changeSaveTimer);
      changeSaveTimer = window.setTimeout(() => {
        changeSaveTimer = null;
        if (!saveInFlight) void saveOnce();
      }, 700);
    }) : () => undefined;

    const saveBeforePageExit = () => {
      if (autoSave.saveOnExit === false) return;
      if (changeSaveTimer !== null) {
        window.clearTimeout(changeSaveTimer);
        changeSaveTimer = null;
      }
      // Fire-and-forget is best effort; normal edits have already been synchronised above.
      void saveOnce();
    };

    let disposed = false;
    let unlistenExit: (() => void) | undefined;
    void listen('yue-exit-requested', saveBeforePageExit).then((unlisten) => {
      if (disposed) unlisten();
      else unlistenExit = unlisten;
    }).catch(() => undefined);

    if (autoSave.enabled) void saveOnce();
    const timer = autoSave.enabled ? window.setInterval(saveOnce, intervalMs) : null;
    window.addEventListener('pagehide', saveBeforePageExit, { capture: true });
    window.addEventListener('beforeunload', saveBeforePageExit, { capture: true });
    return () => {
      disposed = true;
      if (timer !== null) window.clearInterval(timer);
      if (changeSaveTimer !== null) window.clearTimeout(changeSaveTimer);
      window.removeEventListener('pagehide', saveBeforePageExit, { capture: true });
      window.removeEventListener('beforeunload', saveBeforePageExit, { capture: true });
      unlistenExit?.();
      unsubscribe();
    };
  }, [autoSave.enabled, autoSave.saveOnExit, autoSave.directory, autoSave.fileName, autoSave.intervalMinutes]);
}
