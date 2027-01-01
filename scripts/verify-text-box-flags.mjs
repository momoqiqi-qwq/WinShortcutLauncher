import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

// Uses the real card / edit dialog in the rich-text fixture, with synthetic data only.
// node scripts/verify-rich-text.mjs --flags-only (set the same Playwright env as the original test).
export async function verifyTextBoxFlags({ page, context, body, waitForCardEditing }) {
  const dir = process.env.YUE_FLAG_PROOF_DIR;
  if (dir) await mkdir(dir, { recursive: true });
  const cdp = await context.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  // Simulate a custom launcher font which doesn't contain colour flag glyphs.
  await page.evaluate(() => {
    document.body.style.setProperty('--main-font-family', 'Arial, sans-serif');
    document.body.style.fontFamily = 'Arial, sans-serif';
  });
  const fontFor = async selector => {
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId:root.nodeId, selector });
    assert.ok(nodeId, selector);
    return (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts;
  };
  const sample = '🇧🇭 巴林 STC\n🇲🇴 澳门 CTM\n🇹🇭 泰国 AIS\n🇩🇰 丹麦 Lyca';
  await page.evaluate(text => window.loadItem({ text, width:620, height:390 }), sample);
  await body.dblclick();
  await waitForCardEditing();
  await page.evaluate(() => document.fonts.ready);
  const plainFonts = await fontFor('.text-card-body');
  assert.ok(plainFonts.some(f => f.isCustomFont && f.glyphCount === 4), JSON.stringify(plainFonts));
  assert.equal(await body.innerText(), sample);
  assert.ok(await body.evaluate(e => getComputedStyle(e).fontFamily.includes('Arial')));
  if (dir) await body.screenshot({ path:join(dir, '01-inline.png') });

  // Paste with native browser editing, without reading or writing the user's OS clipboard.
  await page.keyboard.press('Control+a');
  const blocked = [];
  await page.route('https://fixture.invalid/**', route => { blocked.push(route.request().url()); return route.abort(); });
  const html = '<p style="font-family:Arial;color:rgb(15, 92, 130)"><b>🇧🇭</b> 巴林 STC</p>' +
    '<p><font face="Courier New"><i>🇲🇴</i> 澳门 CTM</font></p>' +
    '<p><img alt="🇹🇭" src="https://fixture.invalid/flag.png"> 泰国 AIS</p>' +
    '<p><img alt="not a flag"><img alt="🇩🇰" onerror="ignored()"> 丹麦 Lyca</p>';
  await body.evaluate((e, data) => {
    const dt = new DataTransfer();
    dt.setData('text/html', data.html);
    dt.setData('text/plain', data.sample);
    e.dispatchEvent(new ClipboardEvent('paste', { bubbles:true, cancelable:true, clipboardData:dt }));
  }, { html, sample });
  await body.locator('b').waitFor();
  assert.equal((await body.innerText()).replace(/\n+/g, '\n'), sample);
  assert.equal(await body.locator('img').count(), 0);
  await page.evaluate(() => document.fonts.ready);
  for (const tag of ['b', 'i']) {
    const fonts = await fontFor('.text-card-body ' + tag);
    assert.ok(fonts.some(f => f.isCustomFont && f.glyphCount === 1), JSON.stringify(fonts));
  }
  const visible = await body.locator('b').screenshot();
  const saturated = await page.evaluate(async png => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob());
    const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height;
    const ctx = c.getContext('2d'); ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    // Bahrain flag must actually show red, not simply white or blue text with the right width.
    let redPixels = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 125 && data[i] - data[i + 1] > 65 && data[i] - data[i + 2] > 45) redPixels++;
    return redPixels;
  }, visible.toString('base64'));
  assert.ok(saturated > 3, 'No visible red flag pixels: ' + saturated);
  const selectFlag = el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const s = getSelection(); s.removeAllRanges(); s.addRange(range);
    return s.toString();
  };
  assert.equal(await body.locator('b').evaluate(selectFlag), '🇧🇭');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Backspace');
  assert.ok(!(await body.innerText()).includes('🇧🇭'));
  await page.keyboard.press('Control+z');
  assert.equal((await body.innerText()).replace(/\n+/g, '\n'), sample);
  await page.locator('#outside').click();
  const saved = await page.evaluate(() => window.saved());
  assert.equal(saved.text.replace(/\n+/g, '\n'), sample);
  assert.doesNotMatch(saved.html, /fixture\.invalid|onerror|<img/);
  assert.deepEqual(blocked, []);
  await page.evaluate(box => { window.loadItem(JSON.parse(JSON.stringify(box))); window.openMenu(); }, saved);
  await page.getByText('编辑文本', {exact:true}).first().click();
  const dialog = page.locator('.text-box-dialog-editor');
  await dialog.locator('b').waitFor();
  assert.equal((await dialog.innerText()).replace(/\n+/g, '\n'), sample);
  assert.equal(await dialog.locator('b').evaluate(selectFlag), '🇧🇭');
  assert.ok((await fontFor('.text-box-dialog-editor b')).some(f => f.isCustomFont && f.glyphCount === 1));
  if (dir) await dialog.screenshot({ path:join(dir, '02-dialog.png') });
  await page.keyboard.press('Control+End');
  // Exercise Chromium's native composition path instead of assigning innerHTML/value.
  await cdp.send('Input.imeSetComposition', { text:'测试', selectionStart:2, selectionEnd:2 });
  await cdp.send('Input.insertText', { text:'测试' });
  assert.ok((await dialog.innerText()).endsWith('Lyca测试'));
  await page.getByRole('button', {name:'保存',exact:true}).click();
  assert.ok((await page.evaluate(() => window.saved().text)).endsWith('Lyca测试'));
  console.log('PASS: Windows text box, custom font, rich/HTML image flags, coloured glyph pixels (' + saturated +
    ' red), selection, deletion/undo, reload, edit dialog, IME and no remote image requests.');
}
