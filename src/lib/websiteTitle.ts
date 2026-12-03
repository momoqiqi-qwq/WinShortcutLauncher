import { invoke } from '@tauri-apps/api/core';
import type { ShortcutItem } from '../types';
import { cleanDroppedTitle } from './browserDrop';
import type { WebsiteNameChoiceResult } from './uiDialog';

export function shouldApplyDeferredWebsiteTitle(choice?: Pick<WebsiteNameChoiceResult, 'source' | 'nameEdited'>) {
  return !choice || (choice.source === 'title' && !choice.nameEdited);
}

/** Browser-supplied titles use the same localization as titles fetched from HTML. */
export async function resolveWebsiteTitle(url: string, suppliedTitle?: string) {
  const original = cleanDroppedTitle(suppliedTitle || '', url);
  try {
    const title = await invoke<string>('fetch_website_title', {
      url,
      suppliedTitle: original || null,
    });
    return cleanDroppedTitle(title || '', url) || original;
  } catch {
    return original;
  }
}

/** Metadata can arrive after the user renames, edits, or deletes the new item. */
export function websiteMetadataPatch(
  initial: ShortcutItem,
  current: ShortcutItem | undefined,
  icon: string,
  title: string,
): Partial<ShortcutItem> {
  if (!current || current.path !== initial.path || current.type !== 'url') return {};
  const patch: Partial<ShortcutItem> = {};
  if (icon && current.icon === initial.icon) patch.icon = icon;
  if (title && current.name === initial.name) patch.name = title;
  return patch;
}
