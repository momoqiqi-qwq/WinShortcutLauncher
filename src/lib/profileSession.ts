import { useAppStore } from '../stores/appStore';
import { restorePersistedState, workingSnapshot } from '../stores/appStore/persistence';
import {
  commitProfileSwitch, getWorkspaceOwner, openProfileWorkspace, saveWorkingConfig,
  type ProfileTarget, type WorkingConfig,
} from './configProfiles';
import { showLauncherNotice } from './notify';
import { limitLegacyIcons } from './iconCache';
import { touchesPersistedConfig } from './persistedConfigFields';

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

export async function startProfileSession() {
  const store = useAppStore;
  const initial = await openProfileWorkspace(store.getState().exportConfig());
  store.setState(restorePersistedState(initial.state, store.getState()));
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
