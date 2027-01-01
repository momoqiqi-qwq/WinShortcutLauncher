import type { AppConfig } from '../types';
import { isAbsoluteFilePath } from './iconDrop';
import { mapDirectories } from '../stores/appStore/mapDirectories';

type Copy = (source: string) => Promise<string>;

/** The workspace can be newer than its saved profile. Keep the two trees separate. */
export async function prepareImageMigration(configs: AppConfig[], copy: Copy) {
  const sources = new Set<string>();
  const consider = (path?: string) => {
    if (typeof path === 'string' && isAbsoluteFilePath(path.trim())) sources.add(path.trim());
  };
  for (const cfg of configs) {
    if (cfg.imageBrowser?.autoSaveImageCopy === false) continue;
    for (const group of cfg.groups) for (const dir of group.directories) {
      for (const item of dir.items) if (item.imageSize) consider(item.path);
    }
    for (const photo of cfg.imageBrowserItems ?? []) consider(photo.copyPath || photo.path);
  }

  // The native copier verifies existing files against their digest. This also
  // handles image-cards folders imported from another installation.
  const copies = new Map<string, string>();
  const attempted = new Set<string>();
  async function runBatch(paths: Set<string>) {
    const queue = paths.values();
    async function worker() {
      for (const path of queue) {
        if (attempted.has(path)) continue;
        attempted.add(path);
        try {
          copies.set(path, await copy(path));
        } catch {
          // Missing and unreadable originals keep their previous references.
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, paths.size) }, worker));
  }
  await runBatch(sources);
  sources.clear();
  for (const cfg of configs) {
    if (cfg.imageBrowser?.autoSaveImageCopy === false) continue;
    for (const photo of cfg.imageBrowserItems ?? []) {
      if (photo.copyPath && !copies.has(photo.copyPath.trim())) consider(photo.path);
    }
  }
  await runBatch(sources);

  return configs.map(config => {
    const counts = { updated: 0, existing: 0, unavailable: 0, browser: 0 };
    if (config.imageBrowser?.autoSaveImageCopy === false) return { config, counts };
    const groups = mapDirectories(config.groups, dir => {
      let changed = false;
      const items = dir.items.map(item => {
        if (!item.imageSize) return item;
        const path = copies.get(item.path?.trim());
        if (!path) { counts.unavailable++; return item; }
        if (path === item.path) { counts.existing++; return item; }
        counts.updated++;
        changed = true;
        return { ...item, path };
      });
      return changed ? { ...dir, items } : dir;
    });
    const photos = config.imageBrowserItems?.map(photo => {
      const copyPath = (photo.copyPath && copies.get(photo.copyPath.trim())) || copies.get(photo.path?.trim());
      if (!copyPath) { counts.unavailable++; return photo; }
      if (copyPath === photo.copyPath) { counts.existing++; return photo; }
      counts.browser++;
      return { ...photo, copyPath };
    });
    const next = groups === config.groups && !counts.browser ? config :
      { ...config, groups, ...(counts.browser ? { imageBrowserItems: photos } : {}) };
    return { config: next, counts };
  });
}
