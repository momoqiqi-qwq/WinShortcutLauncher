import { describe, expect, it } from 'vitest';
import { encodeCheckpoint, decodeCheckpoint, validUpdateConfig, isLaterVersion, type UpdateCheckpoint } from '../updateCheckpoint';
import { useAppStore } from '../../stores/appStore';
import { restorePersistedState } from '../../stores/appStore/persistence';

function backup(): UpdateCheckpoint {
  const config = useAppStore.getState().exportConfig();
  return { format: 1, id: 'test', from: '0.1.9', to: '0.1.10', active: 'one', working: config,
    profiles:[{ meta:{id:'one', name:'One', createdAt:1, updatedAt:1}, config }] };
}
describe('upgrade recovery contracts', () => {
  it('accepts numeric forward updates only', () => {
    expect(isLaterVersion('0.1.9','0.1.10')).toBe(true);
    for (const v of ['0.1.9','0.1.8','v0.1.10','../path','0.1.10-beta']) expect(isLaterVersion('0.1.9',v)).toBe(false);
  });
  it('round trips a snapshot; refuses a passive copy from another target', async () => {
    const b=backup(), raw=await encodeCheckpoint(b);
    expect(await decodeCheckpoint(raw,b.to)).toEqual(JSON.parse(JSON.stringify(b)));
    await expect(decodeCheckpoint(raw,'0.1.11')).rejects.toThrow();
  });
  it('rejects bit changes even when payload is valid JSON', async () => {
    const b=backup(), file=JSON.parse(await encodeCheckpoint(b));
    file.payload=file.payload.replace('"id":"test"','"id":"other"');
    await expect(decodeCheckpoint(JSON.stringify(file),b.to)).rejects.toThrow();
  });
  it('rejects duplicate or unmatched profiles before handing bytes to the installer path', async () => {
    const b=backup();
    await expect(encodeCheckpoint({...b,profiles:[...b.profiles,...b.profiles]})).rejects.toThrow();
    await expect(encodeCheckpoint({...b,active:'wrong'})).rejects.toThrow();
  });
  it('accepts legacy records with absent optional fields but rejects broken item trees and settings types', () => {
    const groups=[{id:'g',directories:[{id:'d',items:[]}]}];
    expect(validUpdateConfig({groups})).toBe(true);
    expect(validUpdateConfig({groups,browserRouter:undefined})).toBe(true);
    for (const bad of [{groups,autoSave:[]},{groups,theme:{}},{groups,transferItems:3},
      {groups:[{id:'g',directories:[{id:'d',items:[null]}]}]}]) expect(validUpdateConfig(bad)).toBe(false);
  });
  it('only new local settings get the opt-in default; explicit false and GitHub settings survive migration', () => {
    const base=useAppStore.getState();
    expect(base.autoSave.enabled).toBe(true);
    expect(base.githubBackup.enabled).toBe(false);
    expect(restorePersistedState({autoSave:{enabled:false}},base).autoSave.enabled).toBe(false);
  });
});
