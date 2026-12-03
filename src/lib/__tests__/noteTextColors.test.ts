import { describe, expect, it } from 'vitest';
import {
  adjustNoteColorRunsForEdit,
  applyNoteColor,
  clearNoteColor,
  diffNoteEdits,
  normalizeNoteColorRuns,
  runsOverlapRange,
  splitNoteColorSegments,
  type NoteColorRun,
} from '../noteTextColors';
import { computeSubmenuPlacement } from '../noteSubmenuPlacement';

const RED = '#ff6b6b';
const BLUE = '#5aa9ff';

describe('noteTextColors', () => {
  it('normalizes runs: drops empty / invalid, clamps offsets, merges neighbours with same color', () => {
    const input = [
      { start: 0, end: 3, color: RED },
      { start: 3, end: 5, color: RED },
      { start: 6, end: 6, color: BLUE },
      { start: 2, end: 4, color: 'not-a-color' },
      { start: 7, end: 99, color: BLUE.toUpperCase() },
    ];
    const runs = normalizeNoteColorRuns(input, 10);
    expect(runs).toEqual([
      { start: 0, end: 5, color: RED },
      { start: 7, end: 10, color: BLUE },
    ]);
  });

  it('ignores garbage input', () => {
    expect(normalizeNoteColorRuns(null, 10)).toEqual([]);
    expect(normalizeNoteColorRuns([{ start: 0, end: 5, color: RED }], 0)).toEqual([]);
  });

  it('applies a color over an existing one and keeps the untouched tail', () => {
    const base: NoteColorRun[] = [
      { start: 0, end: 6, color: RED },
      { start: 10, end: 14, color: BLUE },
    ];
    const next = applyNoteColor(base, 3, 11, '#ffd93d', 20);
    expect(next).toEqual([
      { start: 0, end: 3, color: RED },
      { start: 3, end: 11, color: '#ffd93d' },
      { start: 11, end: 14, color: BLUE },
    ]);
  });

  it('clears only the requested range', () => {
    const base: NoteColorRun[] = [{ start: 0, end: 10, color: RED }];
    const next = clearNoteColor(base, 4, 6, 10);
    expect(next).toEqual([
      { start: 0, end: 4, color: RED },
      { start: 6, end: 10, color: RED },
    ]);
  });

  it('diffs edits by shared prefix and suffix', () => {
    expect(diffNoteEdits('abc', 'abc')).toBeNull();
    expect(diffNoteEdits('abcd', 'abXYd')).toEqual({ position: 2, removed: 1, inserted: 2 });
    expect(diffNoteEdits('hello world', 'hello world!')).toEqual({ position: 11, removed: 0, inserted: 1 });
    expect(diffNoteEdits('hello world', 'hello')).toEqual({ position: 5, removed: 6, inserted: 0 });
  });

  it('moves runs after the caret when typing', () => {
    const runs: NoteColorRun[] = [{ start: 4, end: 6, color: RED }];
    const next = adjustNoteColorRunsForEdit(runs, { position: 2, removed: 0, inserted: 1 }, 8);
    expect(next).toEqual([{ start: 5, end: 7, color: RED }]);
  });

  it('grows a run when typing inside it', () => {
    const runs: NoteColorRun[] = [{ start: 2, end: 5, color: RED }];
    const next = adjustNoteColorRunsForEdit(runs, { position: 4, removed: 0, inserted: 2 }, 9);
    expect(next).toEqual([{ start: 2, end: 7, color: RED }]);
  });

  it('shortens and drops runs when deleting', () => {
    const runs: NoteColorRun[] = [{ start: 0, end: 4, color: RED }, { start: 6, end: 9, color: BLUE }];
    const trimmed = adjustNoteColorRunsForEdit(runs, { position: 3, removed: 2, inserted: 0 }, 9);
    expect(trimmed).toEqual([{ start: 0, end: 3, color: RED }, { start: 4, end: 7, color: BLUE }]);

    const removed = adjustNoteColorRunsForEdit(runs, { position: 6, removed: 3, inserted: 0 }, 7);
    expect(removed).toEqual([{ start: 0, end: 4, color: RED }]);
  });

  it('splits text into colored segments', () => {
    const segments = splitNoteColorSegments('hello world', [{ start: 6, end: 11, color: BLUE }]);
    expect(segments).toEqual([
      { text: 'hello ' },
      { text: 'world', color: BLUE },
    ]);
    expect(splitNoteColorSegments('', [])).toEqual([]);
    expect(splitNoteColorSegments('plain', [])).toEqual([{ text: 'plain' }]);
  });

  it('detects overlap with a range', () => {
    const runs: NoteColorRun[] = [{ start: 2, end: 5, color: RED }];
    expect(runsOverlapRange(runs, 4, 9)).toBe(true);
    expect(runsOverlapRange(runs, 5, 9)).toBe(false);
    expect(runsOverlapRange(runs, 0, 2)).toBe(false);
  });
});

describe('computeSubmenuPlacement', () => {
  const viewport = { width: 900, height: 700 };
  const anchor = { left: 240, top: 120, right: 440, bottom: 157 };

  it('opens to the right when there is room', () => {
    const placement = computeSubmenuPlacement(anchor, { width: 270, height: 400 }, viewport);
    expect(placement.side).toBe('right');
    expect(placement.left).toBe(446);
    expect(placement.top).toBe(112);
    expect(placement.flippedUp).toBe(false);
  });

  it('flips to the left when the menu sits near the right edge', () => {
    const nearRight = { left: 620, top: 120, right: 820, bottom: 157 };
    const placement = computeSubmenuPlacement(nearRight, { width: 270, height: 400 }, viewport);
    expect(placement.side).toBe('left');
    expect(placement.left).toBe(620 - 6 - 270);
    expect(placement.left + 270).toBeLessThanOrEqual(viewport.width);
  });

  it('clamps inside the viewport when neither side fits', () => {
    const narrow = { width: 360, height: 700 };
    const placement = computeSubmenuPlacement({ left: 200, top: 120, right: 340, bottom: 157 }, { width: 300, height: 400 }, narrow);
    expect(placement.left).toBeGreaterThanOrEqual(8);
    expect(placement.left + 300).toBeLessThanOrEqual(narrow.width - 8);
  });

  it('flips up when the anchor is near the bottom', () => {
    const low = { left: 240, top: 640, right: 440, bottom: 677 };
    const placement = computeSubmenuPlacement(low, { width: 270, height: 400 }, viewport);
    expect(placement.flippedUp).toBe(true);
    expect(placement.top).toBe(677 + 8 - 400);
    expect(placement.top).toBeGreaterThanOrEqual(8);
  });

  it('never exceeds the viewport when the submenu is taller than the screen', () => {
    const placement = computeSubmenuPlacement(anchor, { width: 270, height: 4000 }, { width: 900, height: 500 });
    expect(placement.maxHeight).toBe(484);
    expect(placement.top).toBe(8);
    expect(placement.top + 4000).toBeGreaterThan(0);
  });
});
