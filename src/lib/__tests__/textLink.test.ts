import { describe, expect, it } from 'vitest';
import { findOpenableTextLink, shouldOpenTextLink } from '../textLink';

function targetWithHref(href: string | null) {
  return {
    closest(selector: string) {
      if (selector !== 'a[href]' || href === null) return null;
      return { getAttribute: (name: string) => (name === 'href' ? href : null) };
    },
  };
}

describe('text box link Ctrl+click', () => {
  it('opens http/https links on Ctrl/Cmd + left click', () => {
    expect(shouldOpenTextLink({ target: targetWithHref('https://example.com/a?b=1'), button: 0, ctrlKey: true })).toBe('https://example.com/a?b=1');
    expect(shouldOpenTextLink({ target: targetWithHref('http://example.com'), button: 0, metaKey: true })).toBe('http://example.com/');
  });

  it('ignores clicks without Ctrl, non-left buttons, or extra modifiers', () => {
    const target = targetWithHref('https://example.com/');
    expect(shouldOpenTextLink({ target, button: 0 })).toBeNull();
    expect(shouldOpenTextLink({ target, button: 2, ctrlKey: true })).toBeNull();
    expect(shouldOpenTextLink({ target, button: 0, ctrlKey: true, altKey: true })).toBeNull();
    expect(shouldOpenTextLink({ target, button: 0, ctrlKey: true, shiftKey: true })).toBeNull();
  });

  it('only opens http/https anchors and ignores non-link targets or unsafe protocols', () => {
    expect(shouldOpenTextLink({ target: targetWithHref(null), button: 0, ctrlKey: true })).toBeNull();
    expect(shouldOpenTextLink({ target: targetWithHref('mailto:a@example.com'), button: 0, ctrlKey: true })).toBeNull();
    expect(shouldOpenTextLink({ target: targetWithHref('javascript:alert(1)'), button: 0, ctrlKey: true })).toBeNull();
    expect(shouldOpenTextLink({ target: targetWithHref('file:///C:/Windows/System32/calc.exe'), button: 0, ctrlKey: true })).toBeNull();
    expect(shouldOpenTextLink({ target: {}, button: 0, ctrlKey: true })).toBeNull();
    expect(shouldOpenTextLink({ target: null, button: 0, ctrlKey: true })).toBeNull();
  });

  it('finds links from nested targets', () => {
    const anchor = targetWithHref('https://example.com/docs');
    const nested = { closest: (selector: string) => (selector === 'a[href]' ? anchor.closest(selector) : null) };
    expect(findOpenableTextLink(nested)).toBe('https://example.com/docs');
  });
});
