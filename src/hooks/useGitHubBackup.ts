import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { useAppStore } from '../stores/appStore';
import { saveGitHubBackup } from '../lib/githubBackup';

export function useGitHubBackup() {
  const settings = useAppStore((state) => state.githubBackup);

  useEffect(() => {
    if (!settings.enabled || !settings.autoBackup || !settings.repository.trim()) return;
    const save = () => {
      saveGitHubBackup({
        repository: settings.repository,
        branch: settings.branch || 'main',
        deviceName: settings.deviceName || 'yue-launcher',
        config: useAppStore.getState().exportConfig(),
      }).catch((error) => console.error('GitHub 自动备份失败', error));
    };
    const timer = window.setInterval(save, Math.max(5, settings.intervalMinutes) * 60 * 1000);
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen('yue-exit-requested', save).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    }).catch(() => undefined);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      unlisten?.();
    };
  }, [settings.autoBackup, settings.branch, settings.deviceName, settings.enabled, settings.intervalMinutes, settings.repository]);
}
