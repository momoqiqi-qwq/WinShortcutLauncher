import { invoke } from '@tauri-apps/api/core';
import type { IconResolveMode } from '../utils/v16Types';

export type IconResolveCommand = 'get_file_icon' | 'read_icon_as_data_url';

const STORAGE_PREFIX = 'win-launcher-icon-cache-v3:';
const STORAGE_INDEX_KEY = 'win-launcher-icon-cache-v3:index';
const MAX_PERSISTED_ICONS = 180;
const DEFAULT_PARALLEL_ICON_TASKS = 6;
const MAX_ICON_UNITS = 512 * 1024; // UTF-16 units across the disposable cache
const iconSizes = new Map<string, number>();
const IMAGE_ICON_FILE_RE = /\.(png|apng|jpe?g|jfif|webp|gif|svg|ico|bmp|avif)$/i;

const memoryCache = new Map<string, string>();
const persistentMisses = new Set<string>();
const MAX_MEMORY_ICONS = 512;
const MAX_MEMORY_UNITS = 8 * 1024 * 1024;
let memoryUnits = 0;
let indexCache: string[] | null = null;
let indexFlushTimer: number | null = null;
const inflight = new Map<string, Promise<string>>();
let maxParallelIconTasks = DEFAULT_PARALLEL_ICON_TASKS;
let gridParallelTasks = DEFAULT_PARALLEL_ICON_TASKS;
let searchParallelTasks: number | undefined;
let activeTasks = 0;
const pendingTasks: Array<() => void> = [];

function safeLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function hashKey(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function isImageIconFilePath(value: string) {
  return IMAGE_ICON_FILE_RE.test(value.trim());
}

function drainPending() {
  while (activeTasks < maxParallelIconTasks && pendingTasks.length > 0) {
    const nextTask = pendingTasks.shift();
    if (!nextTask) break;
    nextTask();
  }
}

function applyParallelTasks() {
  const value = searchParallelTasks ?? gridParallelTasks;
  maxParallelIconTasks = Math.max(1, Math.min(8, Math.round(Number(value) || DEFAULT_PARALLEL_ICON_TASKS)));
  drainPending();
}

export function setIconParallelTasks(value: number) {
  gridParallelTasks = value;
  applyParallelTasks();
}

export function setSearchIconParallelTasks(value?: number) {
  searchParallelTasks = value;
  applyParallelTasks();
}

function rememberIcon(key: string, value: string) {
  if (value.length > MAX_MEMORY_UNITS) return;
  memoryUnits -= memoryCache.get(key)?.length ?? 0;
  memoryCache.delete(key);
  memoryCache.set(key, value);
  memoryUnits += value.length;
  while (memoryCache.size > MAX_MEMORY_ICONS || memoryUnits > MAX_MEMORY_UNITS) {
    const oldest = memoryCache.entries().next().value;
    if (!oldest) break;
    memoryUnits -= oldest[1].length;
    memoryCache.delete(oldest[0]);
  }
}

export function getIconParallelTasks() {
  return maxParallelIconTasks;
}

export function chooseIconResolveCommand(rawIcon: string, fromItemPath: boolean, mode: IconResolveMode = 'auto'): IconResolveCommand {
  if (mode === 'get_file_icon') return 'get_file_icon';
  if (mode === 'read_icon_as_data_url' && !fromItemPath) return 'read_icon_as_data_url';
  return !fromItemPath && isImageIconFilePath(rawIcon) ? 'read_icon_as_data_url' : 'get_file_icon';
}

function cacheKey(command: IconResolveCommand, path: string) {
  return `${command}:${path.trim()}`;
}

function storageKey(key: string) {
  return `${STORAGE_PREFIX}${hashKey(key)}`;
}

function readIndex(): string[] {
  if (indexCache) return indexCache;
  const storage = safeLocalStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_INDEX_KEY);
    if (!raw) return (indexCache = []);
    const parsed = JSON.parse(raw);
    indexCache = Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
    return indexCache;
  } catch {
    indexCache = [];
    return indexCache;
  }
}

function flushIndex() {
  indexFlushTimer = null;
  const storage = safeLocalStorage();
  if (!storage || !indexCache) return;
  try {
    storage.setItem(STORAGE_INDEX_KEY, JSON.stringify(indexCache));
  } catch {
    // Runtime cache still works when persistent storage is unavailable.
  }
}

function scheduleIndexFlush() {
  if (typeof window === 'undefined') {
    flushIndex();
    return;
  }
  if (indexFlushTimer !== null) return;
  indexFlushTimer = window.setTimeout(flushIndex, 180);
}

function writeIndex(index: string[]) {
  indexCache = index;
  scheduleIndexFlush();
}

function touchIndex(storageKeyValue: string) {
  const storage = safeLocalStorage();
  if (!storage) return;
  const current = readIndex();
  const next = current[0] === storageKeyValue
    ? current
    : [storageKeyValue, ...current.filter((item) => item !== storageKeyValue)];
  while (next.length > MAX_PERSISTED_ICONS) {
    const removed = next.pop();
    if (removed) {
      iconSizes.delete(removed);
      try {
        storage.removeItem(removed);
      } catch {
        // ignore
      }
    }
  }
  if (next !== current) writeIndex(next);
}

function trimIcons(storage: Storage, incoming: string, size: number) {
  const keep: string[] = [];
  let used = size;
  for (const key of readIndex()) {
    if (!key.startsWith(STORAGE_PREFIX) || key === STORAGE_INDEX_KEY || key === incoming) continue;
    const length = iconSizes.get(key) ?? storage.getItem(key)?.length;
    if (!length) continue;
    if (used + length > MAX_ICON_UNITS) {
      storage.removeItem(key);
      iconSizes.delete(key);
    } else {
      used += length;
      keep.push(key);
      iconSizes.set(key, length);
    }
  }
  writeIndex(keep);
}

export function limitLegacyIcons() {
  const storage = safeLocalStorage();
  if (!storage) return;
  try {
    trimIcons(storage, '', 0);
    const keep = new Set(readIndex());
    for (const key of Object.keys(storage)) {
      if ((key.startsWith(STORAGE_PREFIX) && key !== STORAGE_INDEX_KEY && !keep.has(key))
        || /^win-launcher-icon-cache-v4(:|$)/.test(key)) storage.removeItem(key);
    }
  } catch { /* Icon caching is optional. */ }
}

function readPersistentIcon(key: string) {
  if (persistentMisses.has(key)) return undefined;
  const storage = safeLocalStorage();
  if (!storage) return undefined;
  const keyInStorage = storageKey(key);
  try {
    const value = storage.getItem(keyInStorage) ?? undefined;
    if (value) {
      touchIndex(keyInStorage);
      return value;
    }
    if (persistentMisses.size >= MAX_MEMORY_ICONS * 2) persistentMisses.clear();
    persistentMisses.add(key);
    return undefined;
  } catch {
    return undefined;
  }
}

function writePersistentIcon(key: string, value: string) {
  if (!value.startsWith('data:image/')) return;
  if (value.length > MAX_ICON_UNITS) return;
  const storage = safeLocalStorage();
  if (!storage) return;
  const keyInStorage = storageKey(key);
  try {
    trimIcons(storage, keyInStorage, value.length);
    storage.setItem(keyInStorage, value);
    iconSizes.set(keyInStorage, value.length);
    persistentMisses.delete(key);
    touchIndex(keyInStorage);
  } catch {
    // If the cache is full, evict older entries and retry once.
    const index = readIndex();
    const evictCount = Math.max(12, Math.ceil(index.length * 0.2));
    for (let i = 0; i < evictCount; i += 1) {
      const removed = index.pop();
      if (!removed) break;
      iconSizes.delete(removed);
      try {
        storage.removeItem(removed);
      } catch {
        // ignore
      }
    }
    writeIndex(index);
    try {
      storage.setItem(keyInStorage, value);
      persistentMisses.delete(key);
      touchIndex(keyInStorage);
    } catch {
      // Persistent cache unavailable. Runtime cache is still enough for this session.
    }
  }
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      activeTasks += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeTasks = Math.max(0, activeTasks - 1);
          drainPending();
        });
    };

    if (activeTasks < maxParallelIconTasks) run();
    else pendingTasks.push(run);
  });
}

export function getCachedIcon(command: IconResolveCommand, path: string) {
  const key = cacheKey(command, path);
  const memory = memoryCache.get(key);
  if (memory) {
    memoryCache.delete(key);
    memoryCache.set(key, memory);
    return memory;
  }
  const persisted = readPersistentIcon(key);
  if (persisted) {
    rememberIcon(key, persisted);
    return persisted;
  }
  return undefined;
}

export async function resolveIconDataUrl(command: IconResolveCommand, path: string) {
  const trimmedPath = path.trim();
  if (!trimmedPath) return '';
  const key = cacheKey(command, trimmedPath);
  const cached = getCachedIcon(command, trimmedPath);
  if (cached) return cached;
  const running = inflight.get(key);
  if (running) return running;

  const promise = enqueue(async () => {
    const dataUrl = await invoke<string>(command, { path: trimmedPath }).catch(() => '');
    if (dataUrl?.startsWith('data:image/')) {
      rememberIcon(key, dataUrl);
      writePersistentIcon(key, dataUrl);
    }
    return dataUrl || '';
  }).finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, promise);
  return promise;
}

export function preloadIconDataUrls(targets: Array<{ command: IconResolveCommand; path: string }>) {
  const unique = new Map<string, { command: IconResolveCommand; path: string }>();
  for (const target of targets) {
    const path = target.path.trim();
    if (!path) continue;
    unique.set(cacheKey(target.command, path), { ...target, path });
  }

  const queue = Array.from(unique.values());
  const start = () => {
    const chunk = queue.splice(0, 24);
    for (const target of chunk) {
      if (getCachedIcon(target.command, target.path)) continue;
      void resolveIconDataUrl(target.command, target.path);
    }
    if (queue.length > 0) window.setTimeout(start, 24);
  };

  const idleCallback = (window as unknown as { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number }).requestIdleCallback;
  if (typeof idleCallback === 'function') {
    idleCallback(start, { timeout: 900 });
  } else {
    window.setTimeout(start, 80);
  }
}

export function isDirectImageSource(value: string) {
  return value.startsWith('data:image/') || value.startsWith('http://') || value.startsWith('https://');
}
