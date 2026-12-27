const assert = require('node:assert/strict');
const { launchBrowser, startStaticServer } = require('./static-browser.cjs');

const keyboardReady = page => page.locator('#status').filter({ hasText: 'keyboard ready.' }).waitFor({ state: 'attached' });

async function checkEntry(page, url) {
  await page.clock.install();
  await page.route(/\/assets\/index-.*\.js$/, route => route.abort(), { times: 1 });
  await page.goto(url);
  await page.clock.fastForward(11000);
  await page.locator('.site-info summary').click();
  await page.locator('.test-guide').waitFor();
  await page.locator('.site-info summary').click();
  await page.getByRole('link', { name: 'Reload page' }).click();
  await keyboardReady(page);
  assert.equal(page.url(), url);
  assert.equal(await page.locator('#startup').count(), 0);
}

async function checkStall(page, url) {
  await page.clock.install();
  // Release the delayed scene module after the loading deadline. It must not
  // mount another workstation over the already interactive 2D tester.
  const chunk = /\/assets\/SceneController-.*\.js$/;
  let release;
  const stalled = new Promise(resolve => { release = resolve; });
  await page.route(chunk, async route => {
    await stalled;
    await route.continue();
  });
  const requested = page.waitForRequest(chunk);
  const delivered = page.waitForResponse(chunk);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await requested;
  try {
    await page.clock.fastForward(11000);
    await page.locator('.fallback-navigation').waitFor();
    await page.keyboard.press('a');
  } finally { release(); }
  await (await delivered).finished();
  await page.clock.runFor(50);
  await page.keyboard.press('b');
  await page.locator('.measurements').filter({ hasText: '2 detected' }).waitFor();
  assert.equal(await page.locator('#scene').count(), 1);
  assert.equal(await page.locator('.device-navigation').count(), 0);
}

async function checkGraphics(page, url) {
  await page.goto(url);
  const canvas = page.locator('#scene');
  const dialog = page.getByRole('dialog', { name: '3D view interrupted' });
  const detected = count => page.locator('.measurements').filter({ hasText: count + ' detected' }).waitFor();
  await keyboardReady(page);
  await canvas.focus();
  await page.keyboard.press('a');
  await detected(1);
  await canvas.evaluate(surface => {
    window.graphics = surface.getContext('webgl2').getExtension('WEBGL_lose_context');
    graphics.loseContext();
  });
  await dialog.waitFor();
  await page.keyboard.press('b');
  await page.evaluate(() => graphics.restoreContext());
  await dialog.waitFor({ state: 'hidden' });
  await detected(1);
  await page.keyboard.press('c');
  await detected(2);

  await page.evaluate(() => graphics.loseContext());
  await dialog.getByRole('button', { name: 'Restart in 2D' }).click();
  await page.locator('.fallback-navigation').waitFor();
  assert.equal(page.url(), url);
  assert.equal(await page.getByRole('navigation', { name: 'Peripheral tests' }).count(), 1);
  await page.keyboard.press('d');
  await detected(1);
  await page.getByRole('button', { name: 'Test mouse', exact: true }).click();
  await page.getByRole('button', { name: 'Click test' }).waitFor();
  await page.goBack();
  await detected(1);
}

(async () => {
  const server = await startStaticServer();
  let browser;
  try {
    browser = await launchBrowser();
    for (const check of [checkEntry, checkStall, checkGraphics]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await check(page, server.url + '/io/keyboard-test/?source=check');
      assert.deepEqual(errors, [], check.name);
      await page.close();
    }
    console.log('Verified entry failure, delayed scene, WebGL restoration and explicit 2D restart.');
  } finally {
    await browser?.close();
    await server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
