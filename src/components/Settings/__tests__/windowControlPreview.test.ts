import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_WINDOW_CONTROL_ORDER } from '../../../stores/appStore/defaults';
import { WindowControlPreview } from '../WindowControlPreview';
import type { DisplaySettings, WindowControlId } from '../../../types';

function render(display: Partial<DisplaySettings>) {
  return renderToStaticMarkup(
    createElement(WindowControlPreview, { display: display as DisplaySettings })
  );
}

function idsOf(html: string): string[] {
  return Array.from(html.matchAll(/data-window-control-id="([^"]+)"/g)).map((match) => match[1]);
}

function visibleStateOf(html: string): Record<string, boolean> {
  const state: Record<string, boolean> = {};
  const pattern = /data-window-control-id="([^"]+)" data-visible="(true|false)"/g;
  for (const match of html.matchAll(pattern)) state[match[1]] = match[2] === 'true';
  return state;
}

describe('the live window control preview', () => {
  it('mirrors all thirteen top bar buttons', () => {
    const html = render({});
    expect(idsOf(html)).toEqual(DEFAULT_WINDOW_CONTROL_ORDER);
    expect(html).toContain('data-total-count="13"');
    expect(html).toContain('data-visible-count="13"');
  });

  it('marks the switched-off buttons instead of dropping them', () => {
    const hidden: WindowControlId[] = ['transfer', 'pin'];
    const html = render({ windowControlHidden: hidden });
    expect(idsOf(html)).toHaveLength(13);
    expect(html).toContain('data-visible-count="11"');

    const state = visibleStateOf(html);
    expect(state.transfer).toBe(false);
    expect(state.pin).toBe(false);
    expect(state.search).toBe(true);
    expect(state.close).toBe(true);
  });

  it('keeps the buttons mounted so the collapse can animate', () => {
    const html = render({ windowControlHidden: [...DEFAULT_WINDOW_CONTROL_ORDER] });
    expect(idsOf(html)).toHaveLength(13);
    expect(html).toContain('data-visible-count="0"');
    expect(html).not.toContain('data-visible="true"');
  });

  it('labels a switched-off button so the switch list still explains it', () => {
    const html = render({ windowControlHidden: ['close'] });
    expect(html).toContain('title="关闭（已关闭）"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('title="最小化"');
  });

  it('follows the stored order, so a dragged top bar shows up here too', () => {
    const html = render({ windowControlOrder: ['close', 'minimize'] });
    expect(idsOf(html).slice(0, 2)).toEqual(['close', 'minimize']);
  });

  it('applies the chosen shape, size and spacing', () => {
    const html = render({ windowControlStyle: 'pad', windowControlSize: 30, windowControlGap: 6 });
    expect(html).toContain('window-control-preview-pad');
    expect(html).toMatch(/--window-control-size: ?30px/);
    expect(html).toMatch(/--window-control-gap: ?6px/);
  });

  it('defaults to round buttons at 34px with an 8px gap', () => {
    const html = render({});
    expect(html).toContain('window-control-preview-round');
    expect(html).toMatch(/--window-control-size: ?34px/);
    expect(html).toMatch(/--window-control-gap: ?8px/);
  });
});
