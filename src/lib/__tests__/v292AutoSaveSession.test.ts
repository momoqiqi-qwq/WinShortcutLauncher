import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  owner: { profileId: 'A', session: 'session-A' },
  invoke: vi.fn<(_command: string, _args: { path: string; config: string }) => Promise<unknown>>(),
  listen: vi.fn(async () => () => undefined),
  notice: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: mocks.listen }));
vi.mock('../configProfiles', async (importOriginal) => ({
  ...await importOriginal<typeof import('../configProfiles')>(),
  getWorkspaceOwner: () => mocks.owner,
}));
vi.mock('../notify', () => ({ showLauncherNotice: mocks.notice }));

import { startAutoSaveSession } from '../../hooks/useAutoSave';
import { useAppStore } from '../../stores/appStore';

const settings = (fileName: string) => ({
  ...useAppStore.getState().autoSave, enabled: true, saveOnExit: true,
  directory: 'C:/synthetic-backup-test', fileName, intervalMinutes: 1,
});
const tick = async () => { for (let i = 0; i < 18; ++i) await Promise.resolve(); };

describe('auto-save session', () => {
  let cleanups: Array<(() => void) | undefined>;
  let initialTheme: string;
  beforeEach(() => {
    initialTheme = useAppStore.getState().theme;
    mocks.owner = { profileId: 'A', session: 'session-A' };
    mocks.invoke.mockReset().mockResolvedValue(undefined);
    mocks.notice.mockClear();
    cleanups = [];
    vi.useFakeTimers();
    const target = new EventTarget();
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout,
      setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval,
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      localStorage: globalThis.localStorage,
    });
  });
  afterEach(() => {
    for (const cleanup of cleanups.reverse()) cleanup?.();
    useAppStore.setState({ theme: initialTheme });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('queues a later edit even if the earlier disk write is still in flight', async () => {
    let finish!: () => void;
    mocks.invoke.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    cleanups.push(startAutoSaveSession(settings('inflight.json'), mocks.owner));
    await tick();
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    useAppStore.setState({ theme: 'synthetic-theme-change' });
    await vi.advanceTimersByTimeAsync(700);
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    finish();
    await tick();
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
    expect(JSON.parse(mocks.invoke.mock.calls[1][1].config).theme).toBe('synthetic-theme-change');
  });

  it('switches to a new owner with identical save settings while an old save is pending', async () => {
    let finish!: () => void;
    mocks.invoke.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    const exactSettings = settings('switch.json');
    const oldCleanup = startAutoSaveSession(exactSettings, mocks.owner);
    await tick();
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    mocks.owner = { profileId: 'B', session: 'session-B' };
    oldCleanup?.();
    useAppStore.setState({ theme: 'synthetic-profile-B' });
    cleanups.push(startAutoSaveSession(exactSettings, mocks.owner));
    await tick();
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    finish();
    await tick();
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
    expect(JSON.parse(mocks.invoke.mock.calls[1][1].config).theme).toBe('synthetic-profile-B');
    useAppStore.setState({ theme: 'synthetic-B-later-edit' });
    await vi.advanceTimersByTimeAsync(700);
    await tick();
    expect(mocks.invoke).toHaveBeenCalledTimes(3);
    expect(JSON.parse(mocks.invoke.mock.calls[2][1].config).theme).toBe('synthetic-B-later-edit');
  });
});
