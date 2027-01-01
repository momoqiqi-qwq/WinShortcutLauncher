import { invoke, isTauri } from '@tauri-apps/api/core';
import { appLocalDataDir, join } from '@tauri-apps/api/path';
import { APP_PACKAGE_VERSION } from './appVersion';
import { encodeCheckpoint, decodeCheckpoint, type UpdateCheckpoint } from './updateCheckpoint';
import { captureUpdateCheckpoint } from './configProfiles';
import { useAppStore } from '../stores/appStore';
import { restorePersistedState, workingSnapshot } from '../stores/appStore/persistence';
import {
  commitProfileSwitch, getWorkspaceOwner, migrateProfileImages, openProfileWorkspace, saveWorkingConfig,
  type ProfileTarget, type WorkingConfig,
} from './configProfiles';
import { showLauncherNotice } from './notify';
import { limitLegacyIcons } from './iconCache';
import { touchesPersistedConfig } from './persistedConfigFields';
import { saveImageCopy } from './imageImport';

type Pending = { owner: NonNullable<ReturnType<typeof getWorkspaceOwner>>; state: WorkingConfig };
let pending: Pending | undefined;
let timer: number | undefined;
let switching = false;
let warned = false;

function flush() {
  window.clearTimeout(timer);
  const write = pending;
  if (!write || write.owner !== getWorkspaceOwner()) return;
  void saveWorkingConfig(write.owner, write.state).then(() => {
    if (pending === write) pending = undefined;
    warned = false;
  }).catch(error => {
    if (write.owner !== getWorkspaceOwner()) return;
    console.error('工作区保存失败', error);
    if (!warned) showLauncherNotice('工作区未能保存，请先导出配置再退出。', { durationMs: 12000 });
    warned = true;
  });
}

export async function prepareForUpdate(targetVersion: string) {
  const from = useAppStore.getState();
  const owner = getWorkspaceOwner();
  const target = targetVersion.replace(/^v/, '');
  const snapshot = await captureUpdateCheckpoint(APP_PACKAGE_VERSION, target, workingSnapshot(from));
  const json = await encodeCheckpoint(snapshot);
  await invoke('write_update_backup', { target, json });
  if (owner !== getWorkspaceOwner() || touchesPersistedConfig(useAppStore.getState() as never, from as never))
    throw new Error('备份时配置已改变，请重新运行更新。');
}

export async function startProfileSession() {
  const store = useAppStore;
  let checkpoint: UpdateCheckpoint | undefined, backupError: unknown;
  if (isTauri()) {
    try {
      const json = await invoke<string | null>('read_update_backup');
      if (json !== null) checkpoint = await decodeCheckpoint(json, APP_PACKAGE_VERSION);
    } catch (error) { backupError = error; }
  }
  const initial = await openProfileWorkspace(store.getState().exportConfig(), checkpoint, backupError,
    value => { restorePersistedState(value, store.getState()); });
  let working = initial.state;
  if (isTauri()) {
    try {
      const result = await migrateProfileImages(initial.owner, working, saveImageCopy);
      if (result) {
        working = result.state;
        const { workspace, profiles } = result.report;
        const counts = [workspace, ...profiles.filter(p => !p.active)];
        const copied = counts.reduce((n, c) => n + c.updated + c.browser, 0);
        const skipped = counts.reduce((n, c) => n + c.unavailable, 0);
        if (copied || skipped) {
          const message = `已为 ${copied} 个图片条目补存副本` + (skipped ? `，${skipped} 个无法读取，保留原路径` : '');
          window.setTimeout(() => showLauncherNotice(message, { durationMs: 9000 }), 1500);
          // Only counts, no profile names, source paths or image data.
          void appLocalDataDir().then(dir => join(dir, 'image-copies-v306.json'))
            .then(path => invoke('save_config', { path, config: JSON.stringify(result.report, null, 2) }))
            .catch(error => console.warn('图片补存统计未能写入', error));
        }
      }
    } catch (error) {
      console.error('图片副本迁移未提交', error);
      window.setTimeout(() => showLauncherNotice('图片副本迁移未提交，保留原配置，下次启动重试。'), 1500);
    }
  }
  store.setState(restorePersistedState(working, store.getState()));
  if (checkpoint) {
    // The transaction and hydration both succeeded; the disk backup is retained.
    await invoke('archive_update_backup').catch(() => undefined);
  }
  if (initial.repaired || backupError) window.setTimeout(() => showLauncherNotice(initial.repaired
    ? '更新后发现配置损坏，已从更新前备份恢复。可用的配置未被覆盖。'
    : '升级备份无法验证。现有配置可用，未执行恢复。', { durationMs: 12000 }), 800);
  limitLegacyIcons();
  let last = workingSnapshot(store.getState());
  store.subscribe(state => {
    const owner = getWorkspaceOwner();
    if (!owner) return;
    const next = workingSnapshot(state);
    if ((Object.keys(next) as (keyof typeof next)[]).every(k => Object.is(last[k], next[k]))) return;
    last = next;
    pending = { owner, state: next };
    window.clearTimeout(timer);
    timer = window.setTimeout(flush, 140);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', () => {
    if (!pending || pending.owner !== getWorkspaceOwner()) return;
    // A WebView can exit before the last asynchronous commit. Only the identical
    // owner + session may recover this emergency copy on the very next start.
    try { localStorage.setItem('yue-pending-exit', JSON.stringify(pending)); } catch { /* best effort */ }
    flush();
  });
  window.addEventListener('beforeunload', flush);
  if (initial.recovered) window.setTimeout(() => showLauncherNotice(
    '旧工作内容已单独保存为「' + initial.recovered + '」，可在多配置中查看。', { durationMs: 10000 },
  ), 800);
}

export async function switchWorkspace(target: ProfileTarget) {
  if (switching) throw new Error('正在切换配置，请稍后重试。');
  switching = true;
  try {
    const source = useAppStore.getState();
    const result = await commitProfileSwitch(target, source.exportConfig(),
      () => !touchesPersistedConfig(useAppStore.getState() as never, source as never));
    window.clearTimeout(timer);
    pending = undefined;
    useAppStore.getState().importConfig(result.config, { keepItemClipboard: true });
    return result.meta;
  } finally {
    switching = false;
  }
}
