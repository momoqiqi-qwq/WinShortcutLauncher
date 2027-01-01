// Isolated smoke test: no installed launcher, real user data, installer or network needed.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = await createServer({ configFile: false, logLevel: 'error', optimizeDeps:{entries:['index.html']}, server: { host: '127.0.0.1', port: 0, watch: null },
  plugins: [{name:'blank', configureServer(v) { v.middlewares.use('/__fixture', (_req,res) => {
    res.setHeader('Content-Type','text/html'); res.end('<title>Synthetic only</title>');
  }); }}] });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({headless:true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH} : {})});
  for (const mode of ['healthy', 'damaged', 'missing-db', 'rollback', 'bad-backup', 'both-bad', 'failed-write', 'partial-profile']) {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>console.error(e.message));
    if (process.env.DEBUG_RECOVERY) page.on('console',e=>console.log(e.text()));
    await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/__fixture');
    if (process.env.DEBUG_RECOVERY) console.log('start '+mode);
    const result = await page.evaluate(async mode => {
      const profiles = await import('/src/lib/configProfiles.ts'), session = await import('/src/lib/profileSession.ts');
      const codec = await import('/src/lib/updateCheckpoint.ts');
      const { APP_PACKAGE_VERSION: version } = await import('/src/lib/appVersion.ts');
      const { useAppStore: store } = await import('/src/stores/appStore.ts');
      const cfg = theme => ({...store.getState().exportConfig(), theme});
      const {owner} = await profiles.openProfileWorkspace(cfg('before'));
      await profiles.createConfigProfile('Other', cfg('other before'), {id:'other'});
      let raw; let archived = 0;
      window.isTauri = true;
      window.__TAURI_INTERNALS__ = {invoke: async (cmd,args) => {
        if (cmd === 'write_update_backup') {
          if (mode === 'failed-write') throw new Error('injected disk full');
          raw = args.json; return;
        }
        if (cmd === 'read_update_backup') return raw;
        if (cmd === 'archive_update_backup') { archived++; return; }
        throw new Error('unexpected '+cmd);
      }};
      if (mode === 'failed-write') {
        try { await session.prepareForUpdate('0.99.999'); } catch(e) { return [String(e).includes('injected disk full')]; }
        return [false];
      }
      await session.prepareForUpdate('0.99.999');
      if (!(await codec.decodeCheckpoint(raw,'0.99.999')).profiles.some(p=>p.meta.id==='other')) throw Error('missing profile');
      // Build an older-version fixture targeting the build actually starting below.
      const snapshot = await profiles.captureUpdateCheckpoint('0.1.1',version,cfg('last unsaved edit'));
      raw = await codec.encodeCheckpoint(snapshot);
      if (mode === 'bad-backup' || mode === 'both-bad') raw = raw.replace('last unsaved edit','corrupted copy');
      const db = await new Promise((ok,no)=>{const r=indexedDB.open('yue-launcher-config-profiles');r.onsuccess=()=>ok(r.result);r.onerror=no;});
      async function mutate(f) {
        const t=db.transaction(['workspace','profile-configs','profiles'],'readwrite');
        const done=new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=no;}); f(t); await done;
      }
      const invalid={...cfg('bad'),groups:[{id:'g',directories:[{id:'d',items:7}]}]};
      await mutate(t=>{
        if(mode==='missing-db'){for(const s of ['workspace','profile-configs','profiles']) t.objectStore(s).clear(); return;}
        const healthy=['healthy','bad-backup','partial-profile'].includes(mode);
        t.objectStore('workspace').put({...owner,state:healthy?cfg('new edit'):invalid},'current');
        if(mode==='partial-profile') t.objectStore('profile-configs').delete('other');
        else t.objectStore('profile-configs').put({id:'other',config:cfg('newer other')});
      });
      const put=IDBObjectStore.prototype.put;
      try {
        if(mode==='rollback') IDBObjectStore.prototype.put=function(...args){
          if(this.name==='workspace'&&args[1]==='processed-update'){this.transaction.abort();throw Error('injected abort');}
          return put.apply(this,args);};
        await session.startProfileSession();
      } catch(e) {
        if(mode==='rollback' || mode==='both-bad'){
          const state=await new Promise(ok=>{const r=db.transaction('workspace').objectStore('workspace').get('current');r.onsuccess=()=>ok(r.result);});
          return [state.state.theme,archived,String(e).includes(mode==='rollback'?'injected abort':'未重置')];
        }
        throw e;
      } finally { IDBObjectStore.prototype.put=put; }
      return [store.getState().theme, (await profiles.getConfigProfileConfig('other')).theme, archived];
    },mode);
    const expected = {healthy:['new edit','newer other',1],damaged:['last unsaved edit','newer other',1],
      'missing-db':['last unsaved edit','other before',1],rollback:['bad',0,true],
      'bad-backup':['new edit','newer other',0],'both-bad':['bad',0,true],'failed-write':[true],
      'partial-profile':['new edit','other before',1]}[mode];
    assert.deepEqual(result, expected, mode); await page.close(); console.log('PASS '+mode);
  }
} finally { await browser?.close(); await server.close(); }
