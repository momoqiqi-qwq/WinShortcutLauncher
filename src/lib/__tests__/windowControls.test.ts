import { describe, expect, it } from 'vitest';
import { DEFAULT_WINDOW_CONTROL_ORDER } from '../../stores/appStore/defaults';
import { WINDOW_CONTROL_ENTRIES, resolveWindowControlOrder } from '../windowControls';
import type { WindowControlId } from '../../types';

describe('window control entries', () => {
  it('lists every button in the default order', () => {
    expect(WINDOW_CONTROL_ENTRIES.map((entry) => entry.id)).toEqual(DEFAULT_WINDOW_CONTROL_ORDER);
  });

  it('gives every button a non-empty label', () => {
    for (const entry of WINDOW_CONTROL_ENTRIES) {
      expect(entry.label.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('resolving the stored window control order', () => {
  it('falls back to the full default order when nothing is stored', () => {
    expect(resolveWindowControlOrder(undefined)).toEqual(DEFAULT_WINDOW_CONTROL_ORDER);
    expect(resolveWindowControlOrder(null)).toEqual(DEFAULT_WINDOW_CONTROL_ORDER);
  });

  it('fills in every missing button so the preview never loses one', () => {
    const resolved = resolveWindowControlOrder(['close', 'search']);
    expect(resolved).toHaveLength(DEFAULT_WINDOW_CONTROL_ORDER.length);
    expect([...resolved].sort()).toEqual([...DEFAULT_WINDOW_CONTROL_ORDER].sort());
  });

  it('keeps the stored order and appends the rest after their usual predecessor', () => {
    expect(resolveWindowControlOrder(['close', 'search'])).toEqual([
      'close',
      'search',
      'transfer',
      'linkDrop',
      'image',
      'profiles',
      'multiAccount',
      'sortGroups',
      'add',
      'settingsQuick',
      'settings',
      'pin',
      'minimize',
    ]);
  });

  it('honours a dragged order', () => {
    const resolved = resolveWindowControlOrder(['pin', 'close', 'minimize']);
    expect(resolved.slice(0, 3)).toEqual(['pin', 'close', 'minimize']);
    expect(resolved).toHaveLength(DEFAULT_WINDOW_CONTROL_ORDER.length);
  });

  it('drops unknown and duplicated ids', () => {
    const resolved = resolveWindowControlOrder([
      'search',
      'search',
      'not-a-control' as WindowControlId,
      'close',
    ]);
    expect(resolved).toHaveLength(DEFAULT_WINDOW_CONTROL_ORDER.length);
    expect(new Set(resolved).size).toBe(resolved.length);
    expect(resolved[0]).toBe('search');
  });

  it('returns everything even when the stored order holds only unknown ids', () => {
    expect(resolveWindowControlOrder(['nope' as WindowControlId])).toEqual(DEFAULT_WINDOW_CONTROL_ORDER);
  });

  it('does not mutate the stored array or the default order', () => {
    const stored: WindowControlId[] = ['close'];
    const snapshot = [...stored];
    resolveWindowControlOrder(stored);
    expect(stored).toEqual(snapshot);
    expect(DEFAULT_WINDOW_CONTROL_ORDER[0]).toBe('search');
  });

  it('returns a fresh array instead of the defaults themselves', () => {
    const resolved = resolveWindowControlOrder(undefined);
    expect(resolved).not.toBe(DEFAULT_WINDOW_CONTROL_ORDER);
    resolved.length = 0;
    expect(DEFAULT_WINDOW_CONTROL_ORDER).toHaveLength(13);
  });
});
