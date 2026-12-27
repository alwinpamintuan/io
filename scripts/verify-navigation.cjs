// Requires a build and local Playwright/Chromium. The server has no SPA fallback.
const assert = require('node:assert/strict');
const { startStaticServer, launchBrowser } = require('./static-browser.cjs');
const routes = [
  ['', null], ['keyboard-test', 'keyboard'], ['mouse-test', 'mouse'], ['controller-test', 'controller'],
  ['webcam-test', 'camera'], ['microphone-test', 'microphone'], ['speaker-test', 'audio'],
  ['monitor-test', 'monitor'], ['refresh-rate-test', 'monitor'],
];
const ready = (page, device) => page.waitForFunction(device => document.querySelector('#status').textContent === (device ? device + ' ready.' : 'Choose a device to test.'), device);

async function verifyGuidedReview(page) {
  const button = name => page.getByRole('button', { name, exact: true });
  const summary = page.getByRole('dialog', { name: 'Check summary' });
  const row = name => summary.getByRole('listitem').filter({ has: button('Retest ' + name) });
  const coverage = () => page.locator('.instrument progress').evaluate(bar => bar.value);
  await button('Test keyboard').click();
  await ready(page, 'keyboard');
  await page.keyboard.down('b');
  await page.keyboard.press('c');
  await page.keyboard.up('b');
  assert.equal(await coverage(), 2);
  await page.locator('.overview-link').click();
  await ready(page, null);
  await button('Start guided check').click();
  await ready(page, 'keyboard');
  assert.equal(await coverage(), 0);
  await button('Checked').click();
  await ready(page, 'mouse');
  await page.locator('#scene').click({ position: { x: 500, y: 300 } });
  await button('Problem').click();
  await ready(page, 'monitor');
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 568, height: 320 });
  const steps = await page.locator('.check-steps').boundingBox();
  const dock = await page.getByRole('navigation', { name: 'Peripheral tests' }).boundingBox();
  const panel = await page.locator('.instrument').boundingBox();
  assert.ok(steps.x >= dock.x + dock.width && steps.x + steps.width <= 568 &&
    steps.y >= panel.y + panel.height && steps.y + steps.height <= 320,
    'Landscape guided actions clear the test panel and dock ' + JSON.stringify({ steps, dock, panel }));
  await page.setViewportSize(desktop);
  // Revisiting the tester clears its display, but must not discard the last guided observation.
  await button('Test mouse').click();
  await ready(page, 'mouse');
  await button('End').click();
  await ready(page, null);

  // A choice and a browser observation are independent, even with coverage from an earlier run.
  assert.equal(await row('Keyboard').locator('dd').textContent(), 'Checked');
  assert.match(await row('Keyboard').locator('p').textContent(), /No key presses/);
  assert.equal(await row('Mouse').locator('dd').textContent(), 'Problem');
  assert.match(await row('Mouse').locator('p').textContent(), /1 button press/);
  assert.equal(await row('Monitor').locator('dd').textContent(), 'Unreviewed');
  assert.match(await row('Monitor').locator('p').textContent(), /pattern.*displayed/);

  await button('Retest Keyboard').click();
  await ready(page, 'keyboard');
  await page.keyboard.press('a');
  assert.equal(await coverage(), 1);
  await button('Test mouse').click();
  await ready(page, 'mouse');
  await button('Test keyboard').click();
  await ready(page, 'keyboard');
  assert.equal(await coverage(), 1);
  await button('Checked').click();
  await ready(page, null);
  assert.match(await row('Keyboard').locator('p').textContent(), /coverage 1\/104/);
  assert.doesNotMatch(await row('Keyboard').locator('p').textContent(), /Peak/);
  await button('Retest Keyboard').click();
  await ready(page, 'keyboard');
  assert.equal(await coverage(), 0);
  await button('Checked').click();
  await ready(page, null);
  assert.match(await row('Keyboard').locator('p').textContent(), /No key presses/);
  assert.match(await row('Mouse').locator('p').textContent(), /1 button press/);

  await page.setViewportSize({ width: 320, height: 640 });
  assert.ok(await summary.evaluate(el => el.scrollWidth <= el.clientWidth && el.offsetHeight <= innerHeight));
  await button('Retest Mouse').click();
  await ready(page, 'mouse');
  await button('Skip').click();
  await ready(page, null);
  assert.equal(await row('Mouse').locator('dd').textContent(), 'Skipped');
  assert.match(await row('Mouse').locator('p').textContent(), /No button presses/);
  assert.equal(await row('Keyboard').locator('dd').textContent(), 'Checked');

  await button('Retest Controller').click();
  await ready(page, 'controller');
  assert.ok(await page.locator('.check-steps').evaluate(steps => {
    const bounds = steps.getBoundingClientRect();
    return bounds.left >= document.querySelector('.view-header').getBoundingClientRect().right &&
      bounds.right <= document.querySelector('.site-info').getBoundingClientRect().left;
  }), 'Compact check controls leave Home and Info accessible');
  await button('End').click();
  await ready(page, null);
  await page.goBack();
  await ready(page, 'controller');
  assert.equal(await summary.isVisible(), false, 'History dismisses the checklist');
  assert.equal(await page.locator('.check-steps').isVisible(), false);
  await page.setViewportSize({ width: 1440, height: 900 });
  await button('Test keyboard').click();
  await ready(page, 'keyboard');
  assert.equal(await coverage(), 2);
  await button('Simultaneous').click();
  assert.match(await page.locator('.measurements').textContent(), /Peak 2/);
}

(async () => {
  const server = await startStaticServer(); let browser;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      window.captureRequests = 0;
      if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { window.captureRequests++; throw new Error('Unexpected permission request'); };
    });
    for (const [slug, device] of routes) {
      const route = slug ? slug + '/' : '';
      const response = await page.goto(server.url + '/io/' + route);
      assert.equal(response.status(), 200); await ready(page, device);
      assert.equal(await page.locator('.site-info').getAttribute('open'), null);
      assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), 900);
      assert.equal(await page.evaluate(() => window.captureRequests), 0);
      if (slug === 'refresh-rate-test') assert.equal(await page.locator('.pattern-options button[data-value="timing"]').getAttribute('aria-pressed'), 'true');
    }
    const nojs = await browser.newPage({ javaScriptEnabled: false });
    await nojs.goto(server.url + '/io/');
    await nojs.locator('.site-info summary').focus(); await nojs.keyboard.press('Enter');
    assert.equal(await nojs.locator('.site-info').getAttribute('open'), '');
    await nojs.locator('.test-guide').getByRole('link', { name: 'Mouse Tester', exact: true }).click();
    assert.ok(nojs.url().endsWith('/io/mouse-test/'));
    assert.equal(await nojs.locator('.site-info').getAttribute('open'), null);
    await nojs.close();
    await page.goto(server.url + '/io/');
    await page.getByRole('button', { name: 'Start guided check' }).click();
    const devices = await page.locator('nav button[data-device]').evaluateAll(buttons => buttons.map(b => b.dataset.device));
    for (const device of devices) {
      await ready(page, device);
      if (device === 'keyboard') {
        await page.keyboard.press('a');
        await page.waitForFunction(() => document.querySelector('.instrument progress').value === 1);
      }
      await page.getByRole('button', { name: device === 'keyboard' ? 'Checked' : 'Skip', exact: true }).click();
    }
    await ready(page, null);
    assert.deepEqual(await page.locator('dialog dd').allTextContents(), devices.map(id => id === 'keyboard' ? 'Checked' : 'Skipped'));
    assert.match(await page.locator('dialog li p').first().textContent(), /1 distinct key/);
    assert.equal(await page.evaluate(() => window.captureRequests), 0);
    await page.getByRole('button', { name: 'Done' }).click();
    await verifyGuidedReview(page);
    await page.goto(server.url + '/io/keyboard-test/'); await ready(page, 'keyboard');
    await page.evaluate(() => { window.originalCanvas = document.querySelector('#scene'); window.sessionToken = 'same app'; });
    await page.keyboard.press('a');
    await page.waitForFunction(() => document.querySelector('.measurements').textContent.includes('1 detected'));
    await page.locator('.site-info summary').click();
    await page.locator('.test-guide').getByRole('link', { name: 'Mouse Tester', exact: true }).click(); await ready(page, 'mouse');
    assert.equal(await page.evaluate(() => document.querySelector('#scene') === window.originalCanvas && window.sessionToken === 'same app'), true);
    await page.goBack(); await ready(page, 'keyboard');
    await page.waitForFunction(() => document.querySelector('.measurements').textContent.includes('1 detected'));
    await page.goForward(); await ready(page, 'mouse');
    await page.locator('.overview-link').click(); await ready(page, null); assert.ok(page.url().endsWith('/io/'));
    await page.goto(server.url + '/io/#camera'); await ready(page, 'camera'); assert.ok(page.url().endsWith('/io/webcam-test/'));
    await page.goto(server.url + '/io/#unknown'); await ready(page, null); assert.ok(page.url().endsWith('/io/'));
    await page.goto(server.url + '/io/refresh-rate-test/'); await ready(page, 'monitor');
    await page.locator('.site-info summary').click(); await page.locator('.test-guide').getByRole('link', { name: 'Monitor Tester', exact: true }).click();
    assert.equal(await page.locator('.pattern-options button[data-value="white"]').getAttribute('aria-pressed'), 'true');
    await page.goBack();
    assert.equal(await page.locator('.pattern-options button[data-value="timing"]').getAttribute('aria-pressed'), 'true');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.site-info summary').click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), 844);
    const box = await page.locator('.test-guide').boundingBox(); assert.ok(box.y + box.height <= 844);
    await page.locator('.test-guide').getByRole('link', { name: 'Microphone Tester', exact: true }).click(); await ready(page, 'microphone');
    assert.equal(await page.locator('.site-info').getAttribute('open'), null);
    const fallback = await browser.newPage();
    await fallback.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) { return type.startsWith('webgl') ? null : getContext.call(this, type, ...args); };
    });
    await fallback.goto(server.url + '/io/refresh-rate-test/');
    await fallback.getByRole('button', { name: 'Monitor test pattern', exact: true }).waitFor();
    assert.equal(await fallback.locator('.pattern-options button[data-value="timing"]').getAttribute('aria-pressed'), 'true');
    await fallback.locator('.overview-link').click();
    assert.ok(fallback.url().endsWith('/io/'));
    await fallback.setViewportSize({ width: 390, height: 844 });
    await fallback.getByRole('button', { name: 'Start guided check' }).click();
    assert.equal(await fallback.locator('.compatibility-message').isVisible(), false);
    await fallback.getByRole('button', { name: 'End', exact: true }).click();
    await fallback.getByRole('dialog', { name: 'Check summary' }).waitFor();
    await fallback.keyboard.press('Escape');
    assert.equal(await fallback.locator('.check-summary').isVisible(), false);
    assert.equal(await fallback.locator('.compatibility-message').isVisible(), true);
    await fallback.close();
    await page.goto(server.url + '/io/keyboard-test/?utm_source=search'); await ready(page, 'keyboard');
    await page.evaluate(() => { window.sessionToken = 'query session'; });
    await page.keyboard.press('b');
    await page.locator('.site-info summary').click();
    await page.locator('.test-guide').getByRole('link', { name: 'Mouse Tester', exact: true }).click(); await ready(page, 'mouse');
    assert.ok(page.url().endsWith('/io/mouse-test/?utm_source=search'));
    assert.equal(await page.evaluate(() => window.sessionToken), 'query session');
    await page.locator('.overview-link').click(); await ready(page, null);
    assert.ok(page.url().endsWith('/io/?utm_source=search'));
    assert.equal(await page.evaluate(() => window.sessionToken), 'query session');
    for (const [slug] of routes) assert.equal((await page.request.get(server.url + '/' + (slug ? slug + '/' : ''))).status(), 200);
    await page.goto(server.url + '/refresh-rate-test/'); await ready(page, 'monitor');
    await page.locator('.overview-link').click(); await ready(page, null); assert.equal(page.url(), server.url + '/');
    assert.deepEqual(errors, []);
    console.log('Navigation browser checks passed: direct tester entry, guided evidence and retests, history, legacy links, session continuity, query preservation, timing mode, mobile Info, permissions and WebGL fallback.');
  } finally { if (browser) await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
