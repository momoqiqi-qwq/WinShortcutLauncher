import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { default: { chromium } } = await import(pathToFileURL(require.resolve('playwright', {
  paths: [process.env.CODEX_NODE_MODULES || process.cwd()],
})).href);
const fixture = `<!doctype html><html><head><style>
body { background:#252525; color:white; --text:white; --accent:#89aaff; --border:#888; --panel-2:#333; }
</style></head><body><div id="root"></div><button id="outside">保存并失焦</button><script type="module">
import React from 'react';
import { createRoot } from 'react-dom/client';
import { DndContext } from '@dnd-kit/core';
import { ItemCard } from '/src/components/ContentArea/ItemCard.tsx';
import { RichTextEditor } from '/src/components/RichTextEditor.tsx';
import { ItemContextMenu } from '/src/components/ContextMenu/ItemContextMenu.tsx';
import { useAppStore } from '/src/stores/appStore.ts';
import { normalizeShortcutItem } from '/src/stores/appStore/normalizers.ts';
import * as rich from '/src/lib/richText.ts';
import '/src/components/ContentArea/ItemCard.css';
import '/src/index.css';
import '/src/components/ContextMenu/ContextMenu.css';
window.rich = rich;
window.store = useAppStore;
window.normalize = normalizeShortcutItem;
let key = 0;
const root = createRoot(document.getElementById('root'));
function Fixture() {
  const state = useAppStore();
  return React.createElement(DndContext, null, React.createElement(ItemCard, {
    key, item:state.groups[0].directories[0].items[0], selected:false,
    display:state.display, behavior:state.behavior, transferStation:state.transferStation,
    onContextMenu:()=>{},
  }));
}
window.loadItem = (box = { text:'旧文本\\n第二行', width:650, height:450 }) => {
  key++;
  useAppStore.setState({ groups:[{ id:'g', name:'g', order:0, directories:[{ id:'d', name:'d', order:0,
    items:[{ id:'t', name:'文本框', type:'text', path:'', order:0, textBox:box }] }] }],
    activeGroupId:'g', activeDirectoryId:'d' });
  root.render(React.createElement(Fixture));
};
window.saved = () => useAppStore.getState().groups[0].directories[0].items[0].textBox;
window.openMenu = () => root.render(React.createElement(ItemContextMenu, {
  menu:{kind:'item', itemId:'t', x:10, y:10}, onClose:()=>{},
}));
window.dialogEditor = () => {
  let value = window.saved();
  root.render(React.createElement(RichTextEditor, { className:'dialog', value, editable:true,
    onChange:next => { window.dialogValue = next; value = next; root.render(React.createElement(RichTextEditor,
      { className:'dialog', value, editable:true, onChange:next => window.dialogValue = next })); } }));
};
window.loadItem();
window.ready = true;
</script></body></html>`;
const server = await createServer({
  server: { port: 0, strictPort: false, host: '127.0.0.1', open: false },
  plugins: [{ name: 'rich-text-fixture',
    resolveId(id) { if (id === '/__rich_text_entry.tsx') return '\0rich_text_entry.tsx'; },
    load(id) { if (id === '\0rich_text_entry.tsx') return fixture.match(/<script type="module">([\s\S]*)<\/script>/)[1]; },
    configureServer(vite) {
    vite.middlewares.use('/__rich_text_test', async (_req, res) => {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(await vite.transformIndexHtml('/__rich_text_test', fixture.replace(/<script type="module">[\s\S]*<\/script>/, '<script type="module" src="/__rich_text_entry.tsx"></script>')));
    });
  } }],
});
let browser;
async function verify() {
  const context = await browser.newContext({ permissions:['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/__rich_text_test`);
  await page.waitForFunction(() => window.ready);
  const body = page.locator('.text-card-body');
  await body.waitFor();
  const waitForCardEditing = () => page.waitForFunction(() => {
    const card = document.querySelector('.text-card-body');
    return Boolean(card && card.isContentEditable && document.activeElement === card);
  });
  if (process.argv.includes('--flags-only')) {
    const { verifyTextBoxFlags } = await import('./verify-text-box-flags.mjs');
    await verifyTextBoxFlags({ page, body, context, waitForCardEditing });
    return;
  }
  const html = '<p style="color:#17365d;background-color:white;font-size:20px">段落 <strong>加粗</strong> <em>斜体</em></p><ul><li>第一项</li><li><a href="https://example.com/" style="color:orangered">链接</a></li></ul><table><tr><td>表格</td></tr></table>';

  await body.dblclick();
  await waitForCardEditing();
  await page.keyboard.press('Control+a');
  await page.evaluate(async html => {
    await navigator.clipboard.write([new ClipboardItem({
      'text/html':new Blob([html], {type:'text/html'}),
      'text/plain':new Blob(['段落 加粗 斜体\\n第一项\\n链接\\n表格'], {type:'text/plain'}),
    })]);
  }, html);
  await page.keyboard.press('Control+v');
  await body.locator('strong').waitFor();
  await page.locator('#outside').click();
  const saved = await page.evaluate(() => window.saved());
  assert.match(saved.html, /<strong>加粗<\/strong>/);
  assert.match(saved.html, /<ul>/);
  assert.match(saved.html, /href="https:\/\/example.com\/"/);
  assert.match(saved.html, /<td>表格<\/td>/);
  assert.match(saved.text, /第一项/);
  await page.evaluate(box => window.loadItem(window.normalize({ id:'t', type:'text', textBox:JSON.parse(JSON.stringify(box)) }).textBox), saved);
  await body.locator('strong').waitFor();
  assert.equal(await body.locator('li').count(), 2);
  assert.equal(await body.locator('p').evaluate(el => getComputedStyle(el).fontSize), '20px');
  console.log('PASS: system clipboard HTML paste, blur save, JSON reload, formatting, lists, links and tables');

  await body.dblclick();
  await waitForCardEditing();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText('取消的修改');
  await page.keyboard.press('Escape');
  await body.locator('strong').waitFor();
  assert.deepEqual(await page.evaluate(() => window.saved()), saved);
  console.log('PASS: Escape restores original text and formatting');

  // v290: Ctrl+点击文本框里的链接直接打开，且不触发复制/多选；普通点击仍复制正文。
  const linkText = '链接测试正文';
  const linkBox = { text: linkText, html: '<p>看这里 <a href="https://example.com/target">示例链接</a> 结束</p>', width: 650, height: 450 };
  await page.evaluate(box => {
    window.__tauriInvokes = [];
    window.__TAURI_INTERNALS__ = {
      invoke: (cmd, args) => {
        window.__tauriInvokes.push({ cmd, args });
        return Promise.resolve(cmd === 'get_double_click_time_ms' ? 500 : undefined);
      },
      transformCallback: () => 0,
      unregisterCallback: () => {},
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    };
    window.loadItem(box);
    window.store.setState({ selectedItemIds: [] });
  }, linkBox);
  await body.locator('a').waitFor();
  const linkAnchor = body.locator('a');
  const fixtureUrl = page.url();
  const preservedClipboard = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    if (!item || !item.types.includes('text/html') || !item.types.includes('text/plain')) return null;
    return {
      html: await (await item.getType('text/html')).text(),
      text: await (await item.getType('text/plain')).text(),
    };
  });
  await page.evaluate(() => navigator.clipboard.writeText('__sentinel__'));
  await page.waitForTimeout(700);
  await linkAnchor.click({ modifiers: ['Control'] });
  await page.waitForFunction(() => window.__tauriInvokes.some(entry => entry.cmd === 'launch_item'));
  const linkLaunches = await page.evaluate(() => window.__tauriInvokes.filter(entry => entry.cmd === 'launch_item'));
  assert.equal(linkLaunches.length, 1);
  assert.equal(linkLaunches[0].args.path, 'https://example.com/target');
  assert.equal(linkLaunches[0].args.urlOpenMode, 'default');
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '__sentinel__');
  assert.deepEqual(await page.evaluate(() => window.store.getState().selectedItemIds), []);
  assert.equal(page.url(), fixtureUrl);
  console.log('PASS: Ctrl+click on a text-box link launches the URL without copying or selecting the card');

  // 普通左键点击链接仍是复制整段正文（文本框原有语义），不会打开链接。
  await page.evaluate(() => { window.__tauriInvokes = []; });
  await page.waitForTimeout(700);
  await linkAnchor.click();
  await page.waitForFunction(async text => (await navigator.clipboard.readText()) === text, linkText, { timeout: 4000 });
  assert.equal(await page.evaluate(() => window.__tauriInvokes.filter(entry => entry.cmd === 'launch_item').length), 0);
  console.log('PASS: plain click on a text-box link still copies the note text');

  // Ctrl+点击没落在链接上：保持原有行为（Ctrl 切换多选选中），不打开链接。
  await page.evaluate(() => { window.__tauriInvokes = []; window.store.setState({ selectedItemIds: [] }); });
  const linkBodyBox = await body.boundingBox();
  await page.keyboard.down('Control');
  await page.mouse.click(linkBodyBox.x + 4, linkBodyBox.y + 4);
  await page.keyboard.up('Control');
  await page.waitForFunction(() => window.store.getState().selectedItemIds.includes('t'));
  assert.equal(await page.evaluate(() => window.__tauriInvokes.filter(entry => entry.cmd === 'launch_item').length), 0);
  console.log('PASS: Ctrl+click outside a link keeps the existing card selection behavior');

  // 双击文本框仍然进入编辑。
  await page.evaluate(box => window.loadItem(box), linkBox);
  await body.dblclick();
  await waitForCardEditing();
  await page.keyboard.press('Escape');
  console.log('PASS: double-click still enters text editing after the Ctrl+click link change');
  await page.evaluate(() => { delete window.__TAURI_INTERNALS__; });
  await page.evaluate(async savedClipboard => {
    window.store.setState({ selectedItemIds: [] });
    if (!savedClipboard) return;
    await navigator.clipboard.write([new ClipboardItem({
      'text/html': new Blob([savedClipboard.html], { type: 'text/html' }),
      'text/plain': new Blob([savedClipboard.text], { type: 'text/plain' }),
    })]);
  }, preservedClipboard);
  await body.dblclick();
  await waitForCardEditing();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+b');
  await page.keyboard.insertText('只改格式');
  await page.keyboard.press('Control+Enter');
  const formatted = await page.evaluate(() => window.saved());
  assert.match(formatted.html, /font-weight|<b>|<strong>/);
  await body.dblclick();
  await waitForCardEditing();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+b');
  await page.keyboard.press('Control+Enter');
  const reformatted = await page.evaluate(() => window.saved());
  assert.equal(reformatted.text, formatted.text);
  assert.notEqual(reformatted.html, formatted.html);
  console.log('PASS: formatting-only changes persist, Ctrl+Enter saves');

  await page.evaluate(() => window.store.setState({display:{...window.store.getState().display, presentationMode:true}}));
  assert.equal(await body.locator('b, strong, a').count(), 0);
  assert.ok((await body.innerText()).length <= 4);
  await page.evaluate(() => window.store.setState({display:{...window.store.getState().display, presentationMode:false}}));
  assert.equal(await body.innerText(), reformatted.text);
  console.log('PASS: presentation mode hides rich content without changing saved text');

  const sanitized = await page.evaluate(() => window.rich.sanitizeRichText('<script>window.bad=1</script><img src="https://bad.invalid" onerror="alert(1)"><a href="javascript:alert(1)" onclick="alert(2)">安全文字</a><p style="background-image:url(https://bad.invalid);position:fixed;color:red">红字</p><svg><script>alert(3)</script></svg>'));
  assert.doesNotMatch(sanitized, /script|onclick|onerror|javascript|bad.invalid|position|<img|<svg/);
  assert.match(sanitized, /color: red/);
  assert.match(sanitized, /安全文字/);
  assert.equal(await page.evaluate(html => window.rich.sanitizeRichText(window.rich.sanitizeRichText(html)), html), await page.evaluate(html => window.rich.sanitizeRichText(html), html));
  console.log('PASS: HTML allowlist strips scripts, handlers, unsafe links and remote resources; sanitization is stable');

  await page.evaluate(() => window.loadItem());
  await body.dblclick();
  await waitForCardEditing();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText('纯文本\\n仍然可用');
  await page.locator('#outside').click();
  assert.match(await page.evaluate(() => window.saved().text), /纯文本/);
  await page.evaluate(() => window.dialogEditor());
  await page.locator('.dialog').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+v');
  await page.locator('.dialog strong').waitFor();
  assert.match(await page.evaluate(() => window.dialogValue.html), /<strong>/);
  await page.keyboard.insertText('继续输入');
  assert.match(await page.locator('.dialog').innerText(), /继续输入/);
  console.log('PASS: legacy plain text and controlled dialog editor paste/edit');

  await page.evaluate(box => { window.loadItem(box); window.openMenu(); }, saved);
  await page.getByText('编辑文本', {exact:true}).first().click();
  const dialog = page.locator('.text-box-dialog-editor');
  await dialog.locator('strong').waitFor();
  await page.locator('input[type="number"]').fill('23');
  await page.getByRole('button', {name:'保存', exact:true}).click();
  assert.match(await page.evaluate(() => window.saved().html), /<strong>加粗<\/strong>/);
  assert.equal(await page.evaluate(() => window.saved().fontSize), 23);
  console.log('PASS: actual context-menu dialog preserves formatting when changing card font size');

  const denseText = '字'.repeat(6005) + 'TAIL';
  await page.evaluate(() => window.loadItem());
  await body.dblclick();
  await waitForCardEditing();
  await page.evaluate(async text => {
    const denseHtml = [...text].map(char => '<span>' + char + '</span>').join('');
    if (window.rich.sanitizeRichText(denseHtml) !== undefined) throw new Error('dense HTML must fall back');
    const deepHtml = '<div>'.repeat(90) + text + '</div>'.repeat(90);
    if (window.rich.sanitizeRichText(deepHtml) !== undefined) throw new Error('deep HTML must fall back');
    await navigator.clipboard.write([new ClipboardItem({
      'text/html':new Blob([denseHtml], {type:'text/html'}),
      'text/plain':new Blob([text], {type:'text/plain'}),
    })]);
  }, denseText);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+v');
  await page.locator('#outside').click();
  assert.equal(await page.evaluate(() => window.saved().text), denseText);
  console.log('PASS: excessive HTML node/depth counts fall back to full plain text without losing the tail');
}
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  await verify();
} finally {
  await browser?.close();
  await server.close();
}
