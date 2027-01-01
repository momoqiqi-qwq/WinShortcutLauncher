import type { AppConfig } from '../types';
import { prepareImageMigration } from './imageCopyMigration';
import { validMeta, validUpdateConfig, validateCheckpoint, type UpdateCheckpoint } from './updateCheckpoint';

export interface ConfigProfileMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  sourceName?: string;
  /**
   * v187: 用户拖动排序后的显示序号（0 起）。旧记录没有这个字段时回落到 createdAt 顺序，
   * 所以升级后第一次打开列表看到的顺序和以前完全一样。
   */
  order?: number;
  /**
   * v189: 配置行颜色（`#RGB` / `#RRGGBB` / `#RRGGBBAA`）。
   *
   * 存的是完整色值而不是色板 key，所以「自定义颜色」和预设色板完全等价；
   * 相邻两行以上同色时列表里会自动圈成一个框（见 ConfigProfilesMenu）。
   * 没设置就是跟随主题。
   */
  color?: string;
}

interface ConfigProfileRecord {
  id: string;
  config: AppConfig;
}

const DB_NAME = 'yue-launcher-config-profiles';
const DB_VERSION = 2;
const META_STORE = 'profiles';
const CONFIG_STORE = 'profile-configs';
const WORKSPACE = 'workspace';
const HISTORY = 'profile-history';
const ACTIVE_PROFILE_KEY = 'yue-launcher-active-profile-id';
const DEFAULT_PROFILE_ID = 'default-release';

export type WorkingConfig = AppConfig & { activeGroupId?: string; activeDirectoryId?: string };
type Owner = { profileId: string; session: string };
type Workspace = Owner & { state: WorkingConfig };
export interface ProfileBackup {
  profileId: string;
  savedAt: number;
  config: AppConfig;
}
let currentOwner: Owner | null = null;

let dbPromise: Promise<IDBDatabase> | null = null;

function getLocalStorageSafe(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function requireIndexedDb() {
  if (typeof indexedDB === 'undefined') {
    throw new Error('当前环境不支持 IndexedDB，无法使用多配置。');
  }
  return indexedDB;
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = requireIndexedDb().open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(CONFIG_STORE)) db.createObjectStore(CONFIG_STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(WORKSPACE)) db.createObjectStore(WORKSPACE);
      if (!db.objectStoreNames.contains(HISTORY)) {
        db.createObjectStore(HISTORY, { autoIncrement: true }).createIndex('profileId', 'profileId');
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('打开配置数据库失败'));
    };
    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('配置数据库正在被另一个窗口占用，请稍后重试。'));
    };
  });
  return dbPromise;
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('配置数据库操作失败'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('配置数据库事务失败'));
    transaction.onabort = () => reject(transaction.error ?? new Error('配置数据库事务已取消'));
  });
}

function makeProfileId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return `profile-${crypto.randomUUID()}`;
  } catch {
    // Fall back to timestamp/random below.
  }
  return `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeProfileName(value: string, fallback = '未命名配置') {
  const clean = String(value ?? '').replace(/[\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return clean || fallback;
}

export function makeUniqueProfileName(baseName: string, existingNames: Iterable<string>) {
  const base = normalizeProfileName(baseName, '导入配置');
  const used = new Set(Array.from(existingNames, (name) => name.trim().toLocaleLowerCase('zh-CN')));
  if (!used.has(base.toLocaleLowerCase('zh-CN'))) return base;
  let suffix = 2;
  while (used.has(`${base} (${suffix})`.toLocaleLowerCase('zh-CN'))) suffix += 1;
  return `${base} (${suffix})`;
}

export function getActiveConfigProfileId() {
  return currentOwner?.profileId ?? null;
}

// Only IndexedDB requests are awaited inside this transaction. Abort on synchronous
// clone errors too: otherwise previously queued puts could still commit.
async function writeTransaction<T>(action: (tx: IDBTransaction) => Promise<T>): Promise<T> {
  const db = await openDb();
  const tx = db.transaction([META_STORE, CONFIG_STORE, WORKSPACE, HISTORY], 'readwrite');
  const done = transactionDone(tx);
  try {
    const result = await action(tx);
    await done;
    return result;
  } catch (error) {
    try { tx.abort(); } catch { /* already aborted */ }
    await done.catch(() => undefined);
    throw error;
  }
}

async function getConfigProfileMeta(id: string): Promise<ConfigProfileMeta | null> {
  const db = await openDb();
  const tx = db.transaction(META_STORE, 'readonly');
  const record = await requestValue(tx.objectStore(META_STORE).get(id)) as ConfigProfileMeta | undefined;
  return record ?? null;
}

/**
 * v187: 配置列表的显示顺序 —— 有 order 的按 order 排，没有 order 的（旧记录 / 刚新建的）
 * 统一排到末尾，再按创建时间、名称兜底。保证「新建的配置总在最后一行」。
 */
export function sortProfilesByOrder(profiles: ConfigProfileMeta[]): ConfigProfileMeta[] {
  const rank = (profile: ConfigProfileMeta) => {
    const value = Number(profile.order);
    return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
  };
  return profiles.slice().sort((a, b) =>
    rank(a) - rank(b)
    || (a.createdAt ?? 0) - (b.createdAt ?? 0)
    || String(a.name ?? '').localeCompare(String(b.name ?? ''), 'zh-CN'),
  );
}

/**
 * v187: 按拖动后的 id 顺序重排并重编号（0..n-1）。
 *
 * - orderedIds 里不存在 / 重复的 id 直接跳过；
 * - orderedIds 没提到的配置（并发新建、别处导入）接在末尾，保持原有相对顺序；
 * - order 本来就是期望值的记录原样返回，方便调用方判断有没有真正变化。
 */
export function applyProfileOrder(profiles: ConfigProfileMeta[], orderedIds: string[]): ConfigProfileMeta[] {
  const byId = new Map(profiles.map((profile) => [profile.id, profile]));
  const seen = new Set<string>();
  const ordered: ConfigProfileMeta[] = [];
  for (const id of orderedIds) {
    if (seen.has(id)) continue;
    const hit = byId.get(id);
    if (!hit) continue;
    seen.add(id);
    ordered.push(hit);
  }
  for (const profile of profiles) {
    if (!seen.has(profile.id)) ordered.push(profile);
  }
  return ordered.map((profile, index) => (profile.order === index ? profile : { ...profile, order: index }));
}

/** v187: 把拖动后的顺序写回 IndexedDB（只写 order，不动 updatedAt —— 排序不是内容变更）。 */
export async function reorderConfigProfiles(orderedIds: string[]): Promise<ConfigProfileMeta[]> {
  const rows = await listConfigProfiles();
  if (rows.length < 2) return rows;
  const next = applyProfileOrder(rows, orderedIds);
  const db = await openDb();
  const tx = db.transaction(META_STORE, 'readwrite');
  const done = transactionDone(tx);
  const store = tx.objectStore(META_STORE);
  const before = new Map(rows.map((row) => [row.id, row.order]));
  for (const row of next) {
    if (before.get(row.id) !== row.order) store.put(row);
  }
  await done;
  return next;
}

export async function listConfigProfiles(): Promise<ConfigProfileMeta[]> {
  const db = await openDb();
  const tx = db.transaction(META_STORE, 'readonly');
  const rows = await requestValue(tx.objectStore(META_STORE).getAll()) as ConfigProfileMeta[];
  return sortProfilesByOrder(rows);
}

export async function getConfigProfileConfig(id: string): Promise<AppConfig | null> {
  const db = await openDb();
  const tx = db.transaction(CONFIG_STORE, 'readonly');
  const record = await requestValue(tx.objectStore(CONFIG_STORE).get(id)) as ConfigProfileRecord | undefined;
  return record?.config ?? null;
}

export async function createConfigProfile(
  name: string,
  config: AppConfig,
  options: { id?: string; sourceName?: string } = {},
): Promise<ConfigProfileMeta> {
  const db = await openDb();
  const now = Date.now();
  const meta: ConfigProfileMeta = {
    id: options.id || makeProfileId(),
    name: normalizeProfileName(name),
    createdAt: now,
    updatedAt: now,
    sourceName: options.sourceName,
  };
  const tx = db.transaction([META_STORE, CONFIG_STORE], 'readwrite');
  const done = transactionDone(tx);
  tx.objectStore(META_STORE).put(meta);
  tx.objectStore(CONFIG_STORE).put({ id: meta.id, config } satisfies ConfigProfileRecord);
  await done;
  return meta;
}

function isConfig(value: unknown): value is AppConfig {
  const groups = (value as AppConfig | undefined)?.groups;
  return Array.isArray(groups) && groups.length > 0
    && groups.every(g => !!g?.id && Array.isArray(g.directories));
}

async function replaceProfile(tx: IDBTransaction, id: string, config: AppConfig) {
  const [existing, previous] = await Promise.all([
    requestValue<ConfigProfileMeta | undefined>(tx.objectStore(META_STORE).get(id)),
    requestValue<ConfigProfileRecord | undefined>(tx.objectStore(CONFIG_STORE).get(id)),
  ]);
  if (!existing || !previous || !isConfig(config)) throw new Error('配置不可用，已停止保存。');
  if (JSON.stringify(previous.config) === JSON.stringify(config)) return existing;
  const history = tx.objectStore(HISTORY);
  const keys = await requestValue(history.index('profileId').getAllKeys(id));
  for (const key of keys.slice(0, -4)) history.delete(key);
  history.add({ profileId: id, config: previous.config, savedAt: Date.now() } satisfies ProfileBackup);
  const nextMeta = { ...existing, updatedAt: Date.now() };
  tx.objectStore(META_STORE).put(nextMeta);
  tx.objectStore(CONFIG_STORE).put({ id, config } satisfies ConfigProfileRecord);
  return nextMeta;
}

export async function getProfileBackups(id: string): Promise<ProfileBackup[]> {
  const db = await openDb();
  const history = db.transaction(HISTORY).objectStore(HISTORY);
  return (await requestValue<ProfileBackup[]>(history.index('profileId').getAll(id))).reverse();
}

export async function saveConfigProfileConfig(id: string, config: AppConfig): Promise<ConfigProfileMeta> {
  const owner = currentOwner;
  if (!owner) throw new Error('工作区尚未就绪。');
  return writeTransaction(async tx => {
    await checkOwner(tx, owner);
    return replaceProfile(tx, id, config);
  });
}

export async function renameConfigProfile(id: string, name: string): Promise<ConfigProfileMeta> {
  const existing = await getConfigProfileMeta(id);
  if (!existing) throw new Error('配置不存在。');
  const db = await openDb();
  const tx = db.transaction(META_STORE, 'readwrite');
  const done = transactionDone(tx);
  const next = { ...existing, name: normalizeProfileName(name), updatedAt: Date.now() };
  tx.objectStore(META_STORE).put(next);
  await done;
  return next;
}

/**
 * v189: 给配置行上色 / 取消上色（`color` 传空就是恢复跟随主题）。
 *
 * 颜色只影响列表外观，不算内容变更，所以不动 `updatedAt` —— 否则光改个颜色就会被当成
 * 「这个配置刚编辑过」。写失败直接抛错，由调用方回滚界面。
 */
export async function setConfigProfileColor(id: string, color?: string): Promise<ConfigProfileMeta> {
  const existing = await getConfigProfileMeta(id);
  if (!existing) throw new Error('配置不存在。');
  const next: ConfigProfileMeta = { ...existing };
  const trimmed = String(color ?? '').trim();
  if (trimmed) next.color = trimmed;
  else delete next.color;
  const db = await openDb();
  const tx = db.transaction(META_STORE, 'readwrite');
  const done = transactionDone(tx);
  tx.objectStore(META_STORE).put(next);
  await done;
  return next;
}

export async function deleteConfigProfile(id: string): Promise<void> {
  await writeTransaction(async tx => {
    if ((await readWorkspace(tx))?.profileId === id) throw new Error('请先切换到其他配置。');
    tx.objectStore(META_STORE).delete(id);
    tx.objectStore(CONFIG_STORE).delete(id);
    const history = tx.objectStore(HISTORY);
    for (const key of await requestValue(history.index('profileId').getAllKeys(id))) history.delete(key);
  });
}

function readWorkspace(tx: IDBTransaction): Promise<Workspace | undefined> {
  return requestValue(tx.objectStore(WORKSPACE).get('current'));
}

function putWorkspace(tx: IDBTransaction, owner: Owner, state: WorkingConfig) {
  if (!isConfig(state)) throw new Error('工作区内容无效，已停止写入。');
  tx.objectStore(WORKSPACE).put({ ...owner, state } satisfies Workspace, 'current');
}

// Verify the small fence without cloning a potentially multi-megabyte tree on every edit.
async function checkOwner(tx: IDBTransaction, owner: Owner) {
  const saved = await requestValue<Owner | undefined>(tx.objectStore(WORKSPACE).get('owner'));
  if (saved?.profileId !== owner.profileId || saved.session !== owner.session) {
    throw new Error('当前配置已改变，已阻止旧工作区回写。请重新打开启动器。');
  }
}

function addProfile(tx: IDBTransaction, name: string, config: AppConfig, id = makeProfileId()) {
  const now = Date.now();
  const meta: ConfigProfileMeta = { id, name, createdAt: now, updatedAt: now };
  tx.objectStore(META_STORE).add(meta);
  tx.objectStore(CONFIG_STORE).add({ id, config } satisfies ConfigProfileRecord);
  return meta;
}

// V290 stored an unverified ID and a separate working tree. Never assume that a
// different tree belongs to the ID, even when that ID still exists in IndexedDB.
async function migrateWorkspace(tx: IDBTransaction, defaults: AppConfig) {
  const profiles = await requestValue<ConfigProfileMeta[]>(tx.objectStore(META_STORE).getAll());
  const storage = getLocalStorageSafe();
  const id = storage?.getItem(ACTIVE_PROFILE_KEY);
  const raw = storage?.getItem('win-launcher-config');
  const legacy: WorkingConfig | undefined = raw ? JSON.parse(raw)?.state : undefined;
  const hasLegacy = isConfig(legacy);
  const selected = profiles.find(p => p.id === id);
  if (!profiles.length) {
    if (raw && !hasLegacy) throw new Error('旧工作区无法读取，已保留原数据。');
    const state = legacy ?? defaults;
    const meta = addProfile(tx, DEFAULT_PROFILE_ID, state, id || DEFAULT_PROFILE_ID);
    return { profileId: meta.id, state };
  }
  if (!selected && hasLegacy) {
    const meta = addProfile(tx, makeUniqueProfileName('旧工作区副本', profiles.map(p => p.name)), legacy);
    return { profileId: meta.id, state: legacy, recovered: meta.name };
  }
  const profileId = (selected ?? profiles[0]).id;
  const saved = await requestValue<ConfigProfileRecord | undefined>(tx.objectStore(CONFIG_STORE).get(profileId));
  if (!isConfig(saved?.config)) throw new Error('找不到当前配置的正文，已停止写入。');
  if (!hasLegacy) return { profileId, state: saved.config };
  // An exact match is common. For unsaved edits require a directory ID unique to
  // this profile; default system groups are shared by otherwise unrelated profiles.
  if (JSON.stringify(legacy.groups) === JSON.stringify(saved.config.groups)) {
    return { profileId, state: legacy };
  }
  const own = new Set(saved.config.groups.flatMap(g => g.directories.map(d => d.id)));
  for (const p of profiles) {
    if (p.id === profileId) continue;
    const other = await requestValue<ConfigProfileRecord | undefined>(tx.objectStore(CONFIG_STORE).get(p.id));
    if (!isConfig(other?.config)) continue;
    for (const g of other.config.groups) for (const d of g.directories) own.delete(d.id);
  }
  if (legacy.groups.some(g => g.directories.some(d => own.has(d.id)))) return { profileId, state: legacy };
  const copy = addProfile(tx, makeUniqueProfileName('旧工作区副本', profiles.map(p => p.name)), legacy);
  return { profileId, state: saved.config, recovered: copy.name };
}

export async function captureUpdateCheckpoint(from: string, to: string, working: WorkingConfig): Promise<UpdateCheckpoint> {
  const owner = currentOwner;
  if (!owner) throw new Error('当前工作区未就绪，未启动更新。');
  return writeTransaction(async tx => {
    await checkOwner(tx, owner);
    const [meta, rows] = await Promise.all([
      requestValue<ConfigProfileMeta[]>(tx.objectStore(META_STORE).getAll()),
      requestValue<ConfigProfileRecord[]>(tx.objectStore(CONFIG_STORE).getAll()),
    ]);
    const configs = new Map(rows.map(r => [r.id, r.config]));
    if (meta.length !== configs.size) throw new Error('配置目录与正文不一致，未启动更新。');
    const snapshot: UpdateCheckpoint = { format: 1, id: makeProfileId(), from, to, active: owner.profileId, working,
      profiles: meta.map(m => ({ meta: m, config: configs.get(m.id)! })) };
    validateCheckpoint(snapshot, to);
    putWorkspace(tx, owner, working);
    return snapshot;
  });
}

async function repairUpdateRecords(tx: IDBTransaction, c: UpdateCheckpoint, canLoad: (value: unknown) => value is WorkingConfig) {
  const ws = tx.objectStore(WORKSPACE);
  if (await requestValue(ws.get('processed-update')) === c.id) return false;
  const saved = await readWorkspace(tx);
  const [allMeta, allConfigs] = await Promise.all([
    requestValue<ConfigProfileMeta[]>(tx.objectStore(META_STORE).getAll()),
    requestValue<ConfigProfileRecord[]>(tx.objectStore(CONFIG_STORE).getAll()),
  ]);
  const meta = new Map(allMeta.map(m => [m.id, m])), configs = new Map(allConfigs.map(r => [r.id, r]));
  const empty = !allMeta.length && !allConfigs.length;
  const damaged: unknown[] = [];
  for (const p of c.profiles) {
    const id = p.meta.id, m = meta.get(id), r = configs.get(id);
    // Both rows absent on an otherwise intact DB can mean an intentional profile deletion.
    if (!empty && !m && !r && id !== (saved?.profileId ?? c.active)) continue;
    if (!validMeta(m)) { damaged.push({ id, kind: 'meta', value: m }); tx.objectStore(META_STORE).put(p.meta); }
    if (!canLoad(r?.config)) {
      if (!canLoad(p.config)) throw new Error('升级备份与新版不兼容，已保留原数据。');
      damaged.push({ id, kind: 'config', value: r });
      tx.objectStore(CONFIG_STORE).put({ id, config: p.config });
    }
  }
  if (!saved || !saved.profileId || !saved.session || !canLoad(saved.state)) {
    const active = saved?.profileId || c.active;
    const backup = c.profiles.find(p => p.meta.id === active);
    const live = configs.get(active)?.config;
    const next = canLoad(saved?.state) ? saved.state : active === c.active ? c.working :
      canLoad(live) ? live : backup?.config;
    if (!canLoad(next)) throw new Error('当前配置没有匹配的升级备份，已保留原数据。');
    damaged.push({ kind: 'workspace', value: saved });
    putWorkspace(tx, { profileId: active, session: saved?.session || makeProfileId() }, next);
  }
  if (damaged.length) ws.put({ checkpoint: c.id, records: damaged }, 'upgrade-quarantine');
  ws.put(c.id, 'processed-update');
  return damaged.length > 0;
}

export async function openProfileWorkspace(defaults: AppConfig, checkpoint?: UpdateCheckpoint, backupError?: unknown,
  preflight?: (value: WorkingConfig) => void) {
  const canLoad = (value: unknown): value is WorkingConfig => {
    if (!validUpdateConfig(value)) return false;
    try { preflight?.(value); return true; } catch { return false; }
  };
  const result = await writeTransaction(async tx => {
    const repaired = checkpoint ? await repairUpdateRecords(tx, checkpoint, canLoad) : false;
    const saved = await readWorkspace(tx);
    if (backupError && !canLoad(saved?.state)) throw new Error('工作区和升级备份无法校验。已停止启动，未重置数据。');
    const source = saved ?? await migrateWorkspace(tx, defaults);
    if (saved && !await requestValue(tx.objectStore(META_STORE).getKey(saved.profileId))) {
      throw new Error('当前配置缺失，已保留工作区。');
    }
    if (saved) {
      try {
        const exit = JSON.parse(getLocalStorageSafe()?.getItem('yue-pending-exit') ?? 'null');
        if (exit?.owner?.profileId === saved.profileId && exit.owner.session === saved.session && (checkpoint || backupError ? canLoad(exit.state) : isConfig(exit.state))) {
          source.state = exit.state;
        }
      } catch { /* an unreadable exit copy never supersedes the database */ }
    }
    const owner = { profileId: source.profileId, session: makeProfileId() };
    tx.objectStore(WORKSPACE).put(owner, 'owner');
    putWorkspace(tx, owner, source.state);
    return { owner, state: source.state, repaired, recovered: 'recovered' in source ? source.recovered : undefined };
  });
  currentOwner = result.owner;
  try { getLocalStorageSafe()?.removeItem('yue-pending-exit'); } catch { /* ignored by the new session */ }
  return result;
}

export function getWorkspaceOwner() {
  return currentOwner;
}

const IMAGE_MIGRATION = 'image-copies-v306';

/** Run before hydration and link synchronisation. Never hold an IndexedDB transaction across file IO. */
export async function migrateProfileImages(owner: Owner, working: WorkingConfig, copy: (path: string) => Promise<string>) {
  const db = await openDb();
  const read = db.transaction([WORKSPACE, CONFIG_STORE], 'readonly');
  if (await requestValue(read.objectStore(WORKSPACE).getKey(IMAGE_MIGRATION))) return;
  const rows = await requestValue<ConfigProfileRecord[]>(read.objectStore(CONFIG_STORE).getAll());
  if (!rows.every(row => validUpdateConfig(row.config))) throw new Error('配置结构异常，图片迁移已取消。');
  const [live, ...saved] = await prepareImageMigration([working, ...rows.map(row => row.config)], copy);
  const report = {
    workspace: live.counts,
    profiles: saved.map((plan, i) => ({ active: rows[i].id === owner.profileId, ...plan.counts })),
  };
  return writeTransaction(async tx => {
    await checkOwner(tx, owner);
    const ws = tx.objectStore(WORKSPACE);
    const store = tx.objectStore(CONFIG_STORE);
    const [current, latest, marker] = await Promise.all([
      readWorkspace(tx), requestValue(store.getAll()), requestValue(ws.getKey(IMAGE_MIGRATION)),
    ]);
    if (marker || JSON.stringify(current?.state) !== JSON.stringify(working)
      || JSON.stringify(latest) !== JSON.stringify(rows)) {
      throw new Error('补存图片时配置已变更，已取消写入。');
    }
    for (const [index, row] of rows.entries()) {
      if (saved[index].config !== row.config) await replaceProfile(tx, row.id, saved[index].config);
    }
    if (live.config !== working) putWorkspace(tx, owner, live.config);
    ws.put(report, IMAGE_MIGRATION);
    return { state: live.config, report };
  });
}

export async function saveWorkingConfig(owner: Owner, state: WorkingConfig) {
  await writeTransaction(async tx => {
    await checkOwner(tx, owner);
    putWorkspace(tx, owner, state);
  });
}

export type ProfileTarget = { id: string } | { name: string; config: AppConfig };

export async function commitProfileSwitch(target: ProfileTarget, previous: AppConfig, unchanged: () => boolean) {
  const owner = currentOwner;
  if (!owner) throw new Error('工作区尚未就绪。');
  const result = await writeTransaction(async tx => {
    await checkOwner(tx, owner);
    const meta = 'id' in target
      ? await requestValue<ConfigProfileMeta | undefined>(tx.objectStore(META_STORE).get(target.id))
      : addProfile(tx, target.name, target.config);
    if (!meta) throw new Error('目标配置已不存在。');
    if (meta.id === owner.profileId) throw new Error('此配置已在使用。');
    const next = await requestValue<ConfigProfileRecord | undefined>(tx.objectStore(CONFIG_STORE).get(meta.id));
    if (!next || !isConfig(next.config)) throw new Error('目标配置没有有效内容，已取消切换。');
    await replaceProfile(tx, owner.profileId, previous);
    if (!unchanged()) throw new Error('切换期间配置有新改动，请重试。');
    const nextOwner = { profileId: meta.id, session: makeProfileId() };
    tx.objectStore(WORKSPACE).put(nextOwner, 'owner');
    putWorkspace(tx, nextOwner, next.config);
    return { meta, config: next.config, owner: nextOwner };
  });
  currentOwner = result.owner;
  return result;
}
