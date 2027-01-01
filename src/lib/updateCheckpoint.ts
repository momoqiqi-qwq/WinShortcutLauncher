import type { AppConfig } from '../types';
import type { ConfigProfileMeta, WorkingConfig } from './configProfiles';

export interface UpdateCheckpoint {
  format: 1;
  id: string;
  from: string;
  to: string;
  active: string;
  working: WorkingConfig;
  profiles: { meta: ConfigProfileMeta; config: AppConfig }[];
}

const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const id = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
export const validMeta = (x: unknown): x is ConfigProfileMeta => record(x) && id(x.id) && id(x.name);

/** Only require stable tree fields; optional settings introduced by newer versions are migrated normally. */
export function validUpdateConfig(x: unknown): x is WorkingConfig {
  if (!record(x) || !Array.isArray(x.groups) || !x.groups.length) return false;
  if ('theme' in x && typeof x.theme !== 'string') return false;
  if (['display','behavior','browserRouter','multiAccount','autoSave','windowState','experience','githubBackup',
    'globalSearch','transferStation','imageBrowser','notes','rainbow','shortcuts','commandUsage']
    .some(k => x[k] !== undefined && !record(x[k]))) return false;
  if (['transferItems','imageBrowserItems'].some(k => x[k] !== undefined && !Array.isArray(x[k]))) return false;
  return x.groups.every(g => record(g) && id(g.id) && Array.isArray(g.directories) &&
    g.directories.every(d => record(d) && id(d.id) && Array.isArray(d.items) && d.items.every(i => record(i) && id(i.id))));
}

export function isLaterVersion(from: string, to: string) {
  const numeric = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
  if (!numeric.test(from) || !numeric.test(to)) return false;
  const a = from.split('.').map(Number), b = to.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return b[i] > a[i];
  return false;
}

export function validateCheckpoint(c: unknown, target: string): asserts c is UpdateCheckpoint {
  if (!record(c) || c.format !== 1 || !id(c.id) || !id(c.from) || c.to !== target || !isLaterVersion(c.from, target)
    || !id(c.active) || !validUpdateConfig(c.working) || !Array.isArray(c.profiles)
    || !c.profiles.every(p => record(p) && validMeta(p.meta) && validUpdateConfig(p.config))
    || new Set(c.profiles.map(p => p.meta.id)).size !== c.profiles.length
    || !c.profiles.some(p => p.meta.id === c.active)) {
    throw new Error('升级备份版本或配置结构无效；没有覆盖现有配置。');
  }
}

async function checksum(s: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export async function encodeCheckpoint(c: UpdateCheckpoint) {
  validateCheckpoint(c, c.to);
  const payload = JSON.stringify(c);
  return JSON.stringify({ sha256: await checksum(payload), payload });
}

export async function decodeCheckpoint(json: string, version: string) {
  const { sha256, payload } = JSON.parse(json);
  if (typeof payload !== 'string' || sha256 !== await checksum(payload)) throw new Error('升级备份校验失败。');
  const c: unknown = JSON.parse(payload);
  validateCheckpoint(c, version);
  return c;
}
