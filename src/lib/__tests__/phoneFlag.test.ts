import { describe, expect, it } from 'vitest';
import {
  annotateDialCodeFlags,
  applyDialCodeFlagOnInput,
  dialCodeCount,
  flagEmoji,
  flagForDialCode,
  isAmbiguousDialPrefix,
  isDialCode,
  longestDialCode,
} from '../phoneFlag';

const CN = '\u{1F1E8}\u{1F1F3}'; // 🇨🇳
const HK = '\u{1F1ED}\u{1F1F0}'; // 🇭🇰
const US = '\u{1F1FA}\u{1F1F8}'; // 🇺🇸
const TT = '\u{1F1F9}\u{1F1F9}'; // 🇹🇹

describe('phone flag helpers', () => {
  it('maps ISO2 to flag emoji and rejects junk', () => {
    expect(flagEmoji('CN')).toBe(CN);
    expect(flagEmoji('hk')).toBe(HK);
    expect(flagEmoji('c')).toBeNull();
    expect(flagEmoji('CNX')).toBeNull();
    expect(flagEmoji('')).toBeNull();
  });

  it('resolves dial codes with or without a plus', () => {
    expect(flagForDialCode('86')).toBe(CN);
    expect(flagForDialCode('+86')).toBe(CN);
    expect(flagForDialCode('852')).toBe(HK);
    expect(flagForDialCode('9999')).toBeNull();
    expect(isDialCode('86')).toBe(true);
    expect(isDialCode('086')).toBe(false);
  });

  it('knows which dial codes are prefixes of longer ones', () => {
    expect(isAmbiguousDialPrefix('1')).toBe(true);
    expect(isAmbiguousDialPrefix('1868')).toBe(false);
    expect(isAmbiguousDialPrefix('86')).toBe(false);
  });

  it('prefers the longest known dial code', () => {
    expect(longestDialCode('18685376')).toBe('1868');
    expect(longestDialCode('8613800138000')).toBe('86');
    expect(longestDialCode('9999')).toBeNull();
  });

  it('ships a wide dial code table', () => {
    expect(dialCodeCount()).toBeGreaterThan(200);
  });

  it('adds a flag the moment the code is complete', () => {
    const edit = applyDialCodeFlagOnInput('+8', '+86', 3);
    expect(edit).toEqual({ text: `${CN}+86`, caret: 3 + CN.length });
  });

  it('waits while the typed code could still grow into another country', () => {
    expect(applyDialCodeFlagOnInput('', '+1', 2)).toBeNull();
    expect(applyDialCodeFlagOnInput('+1', '+18', 3)).toBeNull();
    const edit = applyDialCodeFlagOnInput('+186', '+1868', 5);
    expect(edit).toEqual({ text: `${TT}+1868`, caret: 5 + TT.length });
  });

  it('also fires when a boundary character closes an ambiguous code', () => {
    const withSpace = applyDialCodeFlagOnInput('+1', '+1 ', 3);
    expect(withSpace).toEqual({ text: `${US}+1 `, caret: 3 + US.length });
    const withComma = applyDialCodeFlagOnInput('+852', `${HK}+852,`, 9);
    // 已经有旗 → 不再重复
    expect(withComma).toBeNull();
  });

  it('does not touch anything that is not a dial code', () => {
    expect(applyDialCodeFlagOnInput('13800138000', '138001380001', 12)).toBeNull();
    expect(applyDialCodeFlagOnInput('+86x', '+86xy', 5)).toBeNull();
    expect(applyDialCodeFlagOnInput('abc', 'abcd', 4)).toBeNull();
    expect(applyDialCodeFlagOnInput('+', '+8', 2)).toBeNull();
  });

  it('ignores multi-character changes (paste / replace)', () => {
    expect(applyDialCodeFlagOnInput('', '+86 138', 7)).toBeNull();
    expect(applyDialCodeFlagOnInput('+86', '+86 138', 7)).toBeNull();
  });

  it('annotates a whole note once and never doubles flags', () => {
    const note = ['+86 13800138000', '香港 +852 5376 2517', '美国 +1 2025550143', '+1868 555 0100'].join('\n');
    const first = annotateDialCodeFlags(note);
    expect(first.changed).toBe(4);
    expect(first.text).toBe([
      `${CN}+86 13800138000`,
      `香港 ${HK}+852 5376 2517`,
      `美国 ${US}+1 2025550143`,
      `${TT}+1868 555 0100`,
    ].join('\n'));
    const second = annotateDialCodeFlags(first.text);
    expect(second.changed).toBe(0);
    expect(second.text).toBe(first.text);
  });

  it('leaves unknown codes, bare numbers and stray plus signs alone', () => {
    const note = '订单 2027.4.17\n+9999 不是区号\n1+1=2\n++86';
    const result = annotateDialCodeFlags(note);
    expect(result.text).toBe(note);
    expect(result.changed).toBe(0);
  });
});
