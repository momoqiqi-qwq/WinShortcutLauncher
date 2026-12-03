import { describe, expect, it } from 'vitest';
import { normalizeWindowOpacity } from '../../stores/appStore/normalizers';
import { restorePersistedState } from '../../stores/appStore/persistence';
import { useAppStore } from '../../stores/appStore';
import { readFileSync } from 'node:fs';

const indexCss = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');

describe('window opacity normalization', () => {
  it('clamps malformed and out-of-range values to the usable shell range', () => {
    expect(normalizeWindowOpacity(undefined)).toBe(0.96);
    expect(normalizeWindowOpacity('broken')).toBe(0.96);
    expect(normalizeWindowOpacity(null)).toBe(0.96);
    expect(normalizeWindowOpacity('')).toBe(0.96);
    expect(normalizeWindowOpacity(false)).toBe(0.96);
    expect(normalizeWindowOpacity(Number.NaN)).toBe(0.96);
    expect(normalizeWindowOpacity(0)).toBe(0.68);
    expect(normalizeWindowOpacity(0.735)).toBe(0.74);
    expect(normalizeWindowOpacity(2)).toBe(1);
  });

  it('normalizes persisted and imported window state', () => {
    expect(restorePersistedState({ windowState: { opacity: 'broken' } }).windowState.opacity).toBe(0.96);
    expect(restorePersistedState({ windowState: { opacity: 0.4 } }).windowState.opacity).toBe(0.68);
    useAppStore.getState().importConfig({ windowState: { opacity: 1.7 } });
    expect(useAppStore.getState().windowState.opacity).toBe(1);
  });

  it('normalizes live setting updates without changing the edge-hide compatibility field', () => {
    useAppStore.getState().updateWindowState({ opacity: -1, edgeAutoHide: false });
    expect(useAppStore.getState().windowState.opacity).toBe(0.68);
    expect(useAppStore.getState().windowState.edgeAutoHide).toBe(false);
    expect(useAppStore.getState().behavior.edgeAutoHide).toBe(false);
    useAppStore.getState().updateWindowState({ opacity: undefined });
    expect(useAppStore.getState().windowState.opacity).toBe(0.68);
  });

  it('does not replace the user opacity with a hardcoded value while edge-docked', () => {
    const edgeDockRules = indexCss.slice(indexCss.indexOf('.app-shell.edge-docked-left,'), indexCss.indexOf('.app-shell.edge-docked-left .app-main-layer'));
    expect(edgeDockRules).toContain('opacity: var(--window-opacity, 1)');
    expect(edgeDockRules).not.toContain('opacity: 0.96');
  });
});
