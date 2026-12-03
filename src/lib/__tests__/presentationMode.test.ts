import { describe, expect, it } from 'vitest';
import { PRESENTATION_VISIBLE_CHARS, maskPresentationText } from '../presentationMode';

describe('presentationMode · maskPresentationText', () => {
  it('只露出前 3 位，后面用省略号代替', () => {
    expect(PRESENTATION_VISIBLE_CHARS).toBe(3);
    expect(maskPresentationText('这是一段很长的便签正文')).toBe('这是一…');
    expect(maskPresentationText('abcdef')).toBe('abc…');
  });

  it('不超过 3 位时原样返回，不加省略号', () => {
    expect(maskPresentationText('abc')).toBe('abc');
    expect(maskPresentationText('ab')).toBe('ab');
  });

  it('空值返回空串', () => {
    expect(maskPresentationText('')).toBe('');
    expect(maskPresentationText(null)).toBe('');
    expect(maskPresentationText(undefined)).toBe('');
    expect(maskPresentationText('   \n\t  ')).toBe('');
  });

  it('先把空白压成一个空格，避免前 3 位全是空白', () => {
    expect(maskPresentationText('\n\n  今天要交报告')).toBe('今天要…');
    expect(maskPresentationText('第一行\n第二行')).toBe('第一行…');
    expect(maskPresentationText('ab   cd')).toBe('ab …');
  });

  it('按码点切，不切坏 emoji 代理对', () => {
    expect(maskPresentationText('🌊🌊🌊🌊')).toBe('🌊🌊🌊…');
    expect(Array.from(maskPresentationText('😀😀')).length).toBe(2);
  });
});
