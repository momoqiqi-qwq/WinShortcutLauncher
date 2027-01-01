import { useEffect } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useAppStore } from '../stores/appStore';
import { getWorkspaceOwner } from '../lib/configProfiles';
import { createConfigSaveQueue } from '../lib/configSaveQueue';
import { showLauncherNotice } from '../lib/notify';
import { touchesPersistedConfig } from '../lib/persistedConfigFields';
import type { AutoSaveSettings } from '../types';

function joinPath(directory: string, fileName: string) {
  const dir = directory.trim().replace(/[\\/]+$/, '');
  const safeFile = (fileName.trim() || 'win-launcher-config-autosave.json').replace(/[\\/]/g, '_');
  const sep = dir.includes('\\') ? '\\' : '/';
  return `${dir}${sep}${safeFile}`;
}

// 由 Rust 在磁盘上检查备份是否仍存在且内容相同，避免前端缓存挡住恢复。
const enqueueConfigSave = createConfigSaveQueue((path, config, skipIfUnchanged) =>
  invoke<boolean>('save_config', { config, path, skipIfUnchanged }));

export async function saveConfigToPath(path: string, options: { skipIfUnchanged?: boolean } = {}) {
  const config = useAppStore.getState().exportConfig();
  const serialized = JSON.stringify(config, null, 2);
  return enqueueConfigSave(path, serialized, options.skipIfUnchanged);
}

export function getAutoSaveTargetPath(directory: string, fileName: string) {
  if (!directory.trim()) return '';
  return joinPath(directory, fileName);
}

export async function resolveAutoSaveTargetPath(directory: string, fileName: string, owner = getWorkspaceOwner()) {
  const path = getAutoSaveTargetPath(directory, fileName);
  if (path) return path;
  if (!owner || !isTauri()) throw new Error('默认备份目录需要已就绪的桌面工作区。');
  return invoke<string>('local_autosave_path', { profileId: owner.profileId });
}

export function startAutoSaveSession(autoSave: AutoSaveSettings, owner: ReturnType<typeof getWorkspaceOwner>) {
  if (!owner || (!autoSave.enabled && autoSave.saveOnExit === false) || (!autoSave.directory.trim() && (!autoSave.enabled || !isTauri()))) return;
  const intervalMs = Math.max(1, autoSave.intervalMinutes) * 60 * 1000;
  let targetPath = getAutoSaveTargetPath(autoSave.directory, autoSave.fileName);
  let changeSaveTimer: number | null = null;
  let saveInFlight: Promise<void> | null = null;
  let saveQueued = false;
  let disposed = false;
  let warned = false;

  const saveOnce = () => {
    if (disposed || owner !== getWorkspaceOwner()) return;
    if (saveInFlight) {
      // Avoid concurrent fs.write calls: an older request finishing last must not overwrite a
      // newer snapshot. Queue one follow-up write so the latest store state wins.
      saveQueued = true;
      return saveInFlight;
    }
    const write = () => saveConfigToPath(targetPath, { skipIfUnchanged: true });
    const request = (targetPath ? write() : resolveAutoSaveTargetPath(autoSave.directory, autoSave.fileName, owner).then(path => {
      if (disposed || owner !== getWorkspaceOwner()) return;
      targetPath = path;
      return write();
    }))
      .then(() => { warned = false; })
      .catch((error) => {
        console.error('自动保存配置失败', error);
        if (!disposed && owner === getWorkspaceOwner() && !warned) {
          showLauncherNotice('自动保存配置失败，请检查保存路径与可用空间。', { durationMs: 10000 });
          warned = true;
        }
      });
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
      void saveOnce();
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
}

export function useAutoSave() {
  // importConfig always replaces the autoSave slice, even if its primitive fields
  // equal the previous profile: re-render also observes the new session owner.
  const autoSave = useAppStore((state) => state.autoSave);
  const owner = getWorkspaceOwner();
  useEffect(() => startAutoSaveSession(autoSave, owner), [owner, autoSave.enabled, autoSave.saveOnExit,
    autoSave.directory, autoSave.fileName, autoSave.intervalMinutes]);
}
