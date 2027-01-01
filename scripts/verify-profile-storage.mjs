// Run with node scripts/verify-profile-storage.mjs (Playwright, or CODEX_NODE_MODULES).
// Each scenario uses a fresh, local browser context and synthetic profiles.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require(require.resolve('playwright', {
  paths: [process.env.CODEX_NODE_MODULES || process.cwd()],
}));
const server = await createServer({
  server: { host: '127.0.0.1', port: 0, open: false },
  plugins: [{
    name: 'isolated-profile-test',
    configureServer(vite) {
      vite.middlewares.use('/__profile_test', (_, res) => {
        res.setHeader('Content-Type', 'text/html');
        res.end('<!doctype html><title>Workspace test</title>');
      });
    },
  }],
});

async function boot(page) {
  await page.evaluate(async () => {
    window.session = await import('/src/lib/profileSession.ts');
    window.profiles = await import('/src/lib/configProfiles.ts');
    window.store = (await import('/src/stores/appStore.ts')).useAppStore;
    await session.startProfileSession();
  });
}

async function inspect(page) {
  return page.evaluate(async () => [
    profiles.getActiveConfigProfileId(),
    store.getState().groups[0].name,
    (await profiles.getConfigProfileConfig('large')).groups[0].name,
  ]);
}

let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}),
  });
  for (const scenario of ['image-copies', 'abort-copies', 'concurrent-edit', 'session-change']) {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/__profile_test');
    const result = await page.evaluate(async mode => {
      const api = await import('/src/lib/configProfiles.ts');
      const original = 'C:\\cache\\original.png', copy = 'C:\\app\\image-cards\\saved.png';
      const make = name => ({ groups: [{id:'g', directories:[{id:'d', items:[
        {id:'a', name, imageSize:{width:240,height:180}, path:original},
      ]}]}] });
      const {owner} = await api.openProfileWorkspace(make('saved'));
      await api.createConfigProfile('Other', make('other'), {id:'other'});
      const live = make('live');
      await api.saveWorkingConfig(owner, live);
      let calls = 0, error = '';
      const put = IDBObjectStore.prototype.put;
      if (mode === 'abort-copies') IDBObjectStore.prototype.put = function(...args) {
        if (this.name === 'workspace' && args[1] === 'image-copies-v306') {
          this.transaction.abort();
          throw Error('injected abort');
        }
        return put.apply(this, args);
      };
      try {
        await api.migrateProfileImages(owner, live, async () => {
          calls++;
          if (mode === 'concurrent-edit') await api.saveConfigProfileConfig('other', make('edited'));
          if (mode === 'session-change') await api.openProfileWorkspace(make('unused'));
          return copy;
        });
      } catch (e) { error = String(e); }
      finally { IDBObjectStore.prototype.put = put; }
      const after = await api.openProfileWorkspace(make('unused'));
      const inspect = config => {
        const card = config.groups[0].directories[0].items[0];
        return [card.name, card.path === copy ? 'copy' : card.path === original ? 'original' : 'unexpected'];
      };
      const snapshots = [inspect(after.state), inspect(await api.getConfigProfileConfig(owner.profileId)),
        inspect(await api.getConfigProfileConfig('other'))];
      const history = await api.getProfileBackups(owner.profileId);
      const retry = await api.migrateProfileImages(after.owner, after.state, async () => { calls++; return copy; });
      return { snapshots, error, history: history.map(row => inspect(row.config)), calls, retried: !!retry };
    }, scenario);
    const success = scenario === 'image-copies';
    const location = success ? 'copy' : 'original';
    assert.deepEqual(result.snapshots, [['live',location], ['saved',location],
      [scenario === 'concurrent-edit' ? 'edited' : 'other',location]], JSON.stringify(result));
    assert.equal(!!result.error, !success);
    assert.equal(result.retried, !success);
    assert.equal(result.calls, success ? 1 : 2);
    assert.deepEqual(result.history, success ? [['saved','original']] : []);
    await page.close();
    console.log('PASS', scenario);
  }
  for (const scenario of ['mismatch', 'quota', 'abort']) {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/__profile_test');
    await page.evaluate(async mode => {
      const make = name => ({ groups: [{ id: name, name, order: 0, directories: [
        { id: name + '-dir', name, order: 0, kind: 'notes', note: name.repeat(name === 'large' ? 120000 : 1), items: [] },
      ] }] });
      const db = await new Promise((resolve, reject) => {
        const r = indexedDB.open('yue-launcher-config-profiles', 1);
        r.onupgradeneeded = () => {
          for (const key of ['profiles', 'profile-configs']) r.result.createObjectStore(key, { keyPath: 'id' });
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const tx = db.transaction(['profiles', 'profile-configs'], 'readwrite');
      for (const id of ['small', 'large']) {
        tx.objectStore('profiles').put({ id, name: id, createdAt: 1, updatedAt: 1 });
        tx.objectStore('profile-configs').put({ id, config: make(id) });
      }
      await new Promise((ok, no) => { tx.oncomplete = ok; tx.onabort = no; });
      db.close();
      localStorage.setItem('win-launcher-config', JSON.stringify({ state: make('small') }));
      localStorage.setItem('yue-launcher-active-profile-id', mode === 'mismatch' ? 'large' : 'small');
    }, scenario);
    await boot(page);
    if (scenario === 'quota') {
      await page.evaluate(async () => {
        for (let i = 0; ; i++) {
          try { localStorage.setItem('filler-' + i, 'a'.repeat(100000)); }
          catch (e) { if (e.name !== 'QuotaExceededError') throw e; break; }
        }
        await session.switchWorkspace({ id: 'large' });
      });
    } else if (scenario === 'abort') {
      await assert.rejects(page.evaluate(async () => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
          if (this.name === 'workspace' && args[1] === 'current') {
            this.transaction.abort();
            throw new Error('injected failure');
          }
          return put.apply(this, args);
        };
        try { await session.switchWorkspace({ id: 'large' }); }
        finally { IDBObjectStore.prototype.put = put; }
      }), /injected failure/);
      assert.equal(await page.evaluate(async () => (await profiles.getProfileBackups('small')).length), 0);
    } else {
      assert.equal(await page.evaluate(async () => (await profiles.listConfigProfiles()).length), 3);
    }
    const expected = scenario === 'abort' ? 'small' : 'large';
    assert.deepEqual(await inspect(page), [expected, expected, 'large']);
    await page.reload();
    await boot(page);
    assert.deepEqual(await inspect(page), [expected, expected, 'large']);
    if (expected === 'large') {
      await page.evaluate(() => session.switchWorkspace({ id: 'small' }));
      assert.deepEqual(await inspect(page), ['small', 'small', 'large']);
      assert.equal(await page.evaluate(async () =>
        (await profiles.getConfigProfileConfig('large')).groups[0].directories[0].note.length), 600000);
    }
    await page.close();
    console.log('PASS', scenario);
  }
} finally {
  await browser?.close();
  await server.close();
}
