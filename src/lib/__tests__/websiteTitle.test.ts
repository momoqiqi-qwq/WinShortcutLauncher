import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShortcutItem } from '../../types';

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke: invokeMock }));

import { resolveWebsiteTitle, shouldApplyDeferredWebsiteTitle, websiteMetadataPatch } from '../websiteTitle';

const url = 'https://example.com/docs';
const initial: ShortcutItem = { id: 'website', path: url, name: 'Developer Guide', type: 'url', order: 0 };

describe('website title localization', () => {
  beforeEach(() => {
    invokeMock.mockReset();
  });

  it('localizes an existing browser title instead of bypassing the backend', async () => {
    invokeMock.mockResolvedValue('开发者指南');
    await expect(resolveWebsiteTitle(url, ' Developer Guide ')).resolves.toBe('开发者指南');
    expect(invokeMock).toHaveBeenCalledWith('fetch_website_title', { url, suppliedTitle: 'Developer Guide' });
  });

  it('requests a title from the URL when the drag has no usable title', async () => {
    invokeMock.mockResolvedValue('示例文档');
    await expect(resolveWebsiteTitle(url, url)).resolves.toBe('示例文档');
    expect(invokeMock).toHaveBeenCalledWith('fetch_website_title', { url, suppliedTitle: null });
  });

  it('retains the browser title on translation failure or empty output', async () => {
    invokeMock.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('  ');
    await expect(resolveWebsiteTitle(url, 'Developer Guide')).resolves.toBe('Developer Guide');
    await expect(resolveWebsiteTitle(url, 'Developer Guide')).resolves.toBe('Developer Guide');
  });

  it('leaves URL fallback naming to the caller when no title can be fetched', async () => {
    invokeMock.mockRejectedValue(new Error('offline'));
    await expect(resolveWebsiteTitle(url)).resolves.toBe('');
  });
});

describe('late website metadata', () => {
  it('finishes translation after early confirmation when the title was not edited', () => {
    expect(shouldApplyDeferredWebsiteTitle({ source: 'title', nameEdited: false })).toBe(true);
    expect(shouldApplyDeferredWebsiteTitle()).toBe(true);
    expect(websiteMetadataPatch(initial, { ...initial }, '', '开发者指南')).toEqual({ name: '开发者指南' });
  });

  it('keeps an explicit custom name or address selection after early confirmation', () => {
    expect(shouldApplyDeferredWebsiteTitle({ source: 'title', nameEdited: true })).toBe(false);
    expect(shouldApplyDeferredWebsiteTitle({ source: 'address', nameEdited: false })).toBe(false);
    expect(shouldApplyDeferredWebsiteTitle({ source: 'address', nameEdited: true })).toBe(false);
  });

  it('applies the translated name and icon to an untouched new item', () => {
    expect(websiteMetadataPatch(initial, { ...initial }, 'icon', '开发者指南'))
      .toEqual({ icon: 'icon', name: '开发者指南' });
  });

  it('preserves a manual rename while still filling the icon', () => {
    expect(websiteMetadataPatch(initial, { ...initial, name: '我的文档' }, 'icon', '开发者指南'))
      .toEqual({ icon: 'icon' });
  });

  it('preserves a manually changed icon while applying the title', () => {
    expect(websiteMetadataPatch(initial, { ...initial, icon: 'custom' }, 'icon', '开发者指南'))
      .toEqual({ name: '开发者指南' });
  });

  it('ignores results after deletion, URL edits, or item type changes', () => {
    expect(websiteMetadataPatch(initial, undefined, 'icon', '开发者指南')).toEqual({});
    expect(websiteMetadataPatch(initial, { ...initial, path: 'https://other.example/' }, 'icon', '开发者指南')).toEqual({});
    expect(websiteMetadataPatch(initial, { ...initial, type: 'file' }, 'icon', '开发者指南')).toEqual({});
  });

  it('does not replace a working fallback with empty metadata', () => {
    expect(websiteMetadataPatch(initial, { ...initial }, '', '')).toEqual({});
  });
});
