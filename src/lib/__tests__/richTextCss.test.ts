import { describe, expect, it } from 'vitest';
import { ALLOWED_STYLE_PROPERTIES, decodeCssEscapes, parseStyleRules, safeStyleValue, stripAtBlocks, stripVerticalFontAliases } from '../richTextCss';

describe('pasted font preservation (v247)', () => {
  it('keeps east-asian font aliases that start with @', () => {
    expect(safeStyleValue('@宋体')).toBe('@宋体');
    expect(safeStyleValue('@微软雅黑, sans-serif')).toBe('@微软雅黑, sans-serif');
  });

  it('keeps quoted font families and pt sizes', () => {
    expect(safeStyleValue('"微软雅黑", sans-serif')).toBe('"微软雅黑", sans-serif');
    expect(safeStyleValue('10.5pt')).toBe('10.5pt');
    expect(safeStyleValue('700')).toBe('700');
  });

  it('decodes the css escapes Word emits for font names', () => {
    expect(decodeCssEscapes('\\5B8B\\4F53')).toBe('宋体');
    expect(safeStyleValue('\\5B8B\\4F53')).toBe('宋体');
    expect(safeStyleValue('"\\5FAE\\8F6F\\96C5\\9ED1"')).toBe('"微软雅黑"');
    expect(decodeCssEscapes('\\')).toBeNull();
    expect(safeStyleValue('\\0')).toBeNull();
  });

  it('rejects values that could fetch or execute', () => {
    for (const value of ['url(http://example/a.png)', 'expression(alert(1))', 'javascript:alert(1)', 'var(--brand)', '<b>x</b>', 'x'.repeat(500)]) {
      expect(safeStyleValue(value)).toBeNull();
    }
  });

  it('inlines word style sheets onto every selector', () => {
    const css = [
      'p.MsoNormal, li.MsoNormal',
      '{',
      '  mso-style-unhide:no;',
      '  font-size:10.5pt;',
      '  font-family:"微软雅黑",sans-serif;',
      '  color:#C00000;',
      '}',
    ].join('\n');
    const rules = parseStyleRules(css);
    expect(rules).toHaveLength(1);
    expect(rules[0].selectors).toEqual(['p.MsoNormal', 'li.MsoNormal']);
    expect(rules[0].declarations).toEqual([
      ['font-size', '10.5pt'],
      ['font-family', '"微软雅黑",sans-serif'],
      ['color', '#C00000'],
    ]);
  });

  it('drops media queries, font faces and comments before parsing', () => {
    const css = '@media print { .a { color: red } } @font-face { font-family: X; src: url(x) } .b { color: blue }';
    expect(stripAtBlocks(css)).not.toContain('@media');
    expect(stripAtBlocks(css)).not.toContain('@font-face');
    const rules = parseStyleRules(css);
    expect(rules).toHaveLength(1);
    expect(rules[0].selectors).toEqual(['.b']);
    expect(parseStyleRules('/* .x { color: red } */ .y { color: green }')).toEqual([
      { selectors: ['.y'], declarations: [['color', 'green']] },
    ]);
  });

  it('keeps the font shorthand and strips !important', () => {
    const rules = parseStyleRules('.xl65 { font: 10.5pt "宋体"; color: #000 !important }');
    expect(rules[0].declarations).toEqual([['font', '10.5pt "宋体"'], ['color', '#000']]);
  });

  it('ignores properties outside the allow list', () => {
    const rules = parseStyleRules('.a { position: absolute; background-image: url(example); font-weight: bold }');
    expect(rules).toEqual([{ selectors: ['.a'], declarations: [['font-weight', 'bold']] }]);
  });

  it('strips the vertical alias marker Excel writes before parsing', () => {
    expect(stripVerticalFontAliases('style="font-family:@宋体;font-size:10.5pt"')).toBe('style="font-family:宋体;font-size:10.5pt"');
    expect(stripVerticalFontAliases('font-family:@宋体,@黑体')).toBe('font-family:宋体,黑体');
    expect(stripVerticalFontAliases('<p>mail@example.com</p>')).toBe('<p>mail@example.com</p>');
  });

  it('exposes every font-related property the paste pipeline needs', () => {
    for (const property of ['font', 'font-family', 'font-size', 'font-variant', 'text-transform', 'text-shadow', 'word-spacing', 'text-indent', 'background', 'padding']) {
      expect(ALLOWED_STYLE_PROPERTIES.has(property)).toBe(true);
    }
  });
});