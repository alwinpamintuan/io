const assert = require('node:assert/strict');
const { startStaticServer, launchBrowser } = require('./static-browser.cjs');

// Simulate only the browser API. Drive checks through the same controls used by physical pads.
function installPads(fallback) {
  const pads = ['First pad', 'Second pad'].map((id, index) => ({
    id, index, connected: index === 0, mapping: 'standard', timestamp: 0,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
  }));
  window.pads = pads;
  Object.defineProperty(navigator, 'getGamepads', { value: () => pads.map(pad => pad.connected ? pad : null) });
  if (fallback) {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
    };
  }
}

function button(page, name) {
  return page.getByRole('button', { name, exact: true });
}

async function choose(page, name, option) {
  await page.getByRole('combobox', { name, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function setButton(page, index, value, pressed = value === 1) {
  await page.evaluate(async ({ index, value, pressed }) => {
    pads[0].buttons[index] = { value, pressed };
    await new Promise(requestAnimationFrame);
  }, { index, value, pressed });
}

const test = (page, option) => choose(page, 'Controller test', option);
const reading = (page, hasText) => page.locator('.measurements').filter({ hasText }).waitFor();

async function verifyInputs(page) {
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 667, height: 375 });
  await test(page, 'Return to center');
  await button(page, 'Start').click();
  await reading(page, /push out[\s\S]*push out/);
  assert.ok(await page.locator('.test-display').evaluate(el => el.scrollHeight <= el.clientHeight),
    'Both stick readings should fit without scrolling in landscape');
  await page.setViewportSize(desktop);
  await test(page, 'Stick drift');
  await button(page, 'Start').click();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await reading(page, 'Sampling interrupted');
  await button(page, 'Retry').click();
  await button(page, 'Finish').click();
  await reading(page, 'Partial');
  await test(page, 'Buttons');
  await setButton(page, 6, 0.42, false);
  await reading(page, '0/17');
  await setButton(page, 0, 1);
  await setButton(page, 0, 0);
  await reading(page, '1/17');
  await choose(page, 'Controller legend style', 'Xbox');
  await reading(page, '1/17');
  await button(page, 'Reset').click();
  await reading(page, '0/17');

  await test(page, 'Triggers');
  await setButton(page, 6, 0);
  await setButton(page, 6, 1);
  await setButton(page, 6, 0);
  await reading(page, /0–100%.*1 cycle/);
  await button(page, 'Reset').click();
  await reading(page, /0–0%[\s\S]*0–0%/);
  await test(page, 'Buttons');
  await reading(page, '1/17'); // Trigger reset must preserve digital coverage.

  await page.evaluate(() => { pads[1].connected = true; });
  await choose(page, 'Connected controller', 'Second pad');
  await reading(page, '0/17');
  await test(page, 'Live input');
  await page.evaluate(() => { pads[1].mapping = ''; });
  await page.locator('.instrument').filter({ hasText: 'Generic indexed mapping' }).waitFor();
  const picker = page.getByRole('combobox', { name: 'Controller test' });
  await picker.click();
  assert.deepEqual(await page.getByRole('option').allTextContents(), ['Live input', 'Buttons']);
  await page.keyboard.press('Escape');
  await page.evaluate(() => { pads.forEach(pad => pad.connected = false); });
  await reading(page, 'Previously exposed controller disconnected');
}

async function verifySticks(page) {
  await test(page, 'Return to center');
  await button(page, 'Start').click();
  for (let trial = 1; trial <= 3; trial++) {
    await page.evaluate(async () => {
      pads[0].axes = [1, 0, 0, -1];
      await new Promise(requestAnimationFrame);
      pads[0].axes = [0, 0, 0, 0];
    });
    await reading(page, new RegExp(`${trial}/3[\\s\\S]*${trial}/3`));
  }
  await button(page, 'Retry').waitFor();

  await test(page, 'Circularity');
  await button(page, 'Start').click();
  // One complete revolution, sampled on the app's frame clock with opposite directions.
  await page.evaluate(async () => {
    for (let i = 0; i < 48; i++) {
      const angle = i * Math.PI / 24;
      const x = Math.cos(angle), y = Math.sin(angle);
      pads[0].axes = [x, y, x, -y];
      await new Promise(requestAnimationFrame);
    }
  });
  await reading(page, /24\/24.*0\.0%[\s\S]*24\/24.*0\.0%/);
  const traces = page.locator('.stick-trace');
  assert.deepEqual(await traces.evaluateAll(paths => paths.map(p => p.getAttribute('d').split('M').length - 1)), [24, 24]);
  await button(page, 'Retry').waitFor();

  await page.evaluate(() => { pads[0].axes = [0.03, 0.04, 0, 0]; });
  await test(page, 'Stick drift');
  assert.equal(await page.locator('.stick-trace[d=""]').count(), 2);
  await button(page, 'Start').click();
  await button(page, 'Retry').waitFor();
  await reading(page, /L\s+0\.050[\s\S]*R\s+0\.000/);
}

async function verifyGuidedCheck(page) {
  await button(page, 'Start guided check').click();
  await button(page, 'Test controller').click();
  await reading(page, 'A0');
  await test(page, 'Buttons');
  await setButton(page, 1, 1);
  await setButton(page, 1, 0);
  await reading(page, '1/17');
  await verifySticks(page);

  const panel = await page.locator('.instrument').boundingBox();
  const dock = await page.getByRole('navigation', { name: 'Peripheral tests' }).boundingBox();
  assert.ok(panel.x >= 0 && panel.x + panel.width <= page.viewportSize().width && panel.y + panel.height <= dock.y,
    'Compact controls fit above the dock');
  await button(page, 'End').click();
  const result = page.getByRole('listitem').filter({ has: button(page, 'Retest Controller') }).locator('p');
  assert.match(await result.textContent(), /1\/17 buttons/);
  assert.match(await result.textContent(), /Drift/i);
  assert.match(await result.textContent(), /Return spread.*Circularity deviation/);
  await button(page, 'Retest Controller').click();
  await reading(page, 'A0');
  await button(page, 'End').click();
  assert.doesNotMatch(await result.textContent(), /1\/17 buttons|Drift/i);
}

(async () => {
  const server = await startStaticServer();
  let browser;
  try {
    browser = await launchBrowser();
    const errors = [];
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(installPads, false);
    await page.goto(server.url + '/controller-test/');
    await reading(page, 'A0');
    await verifyInputs(page);

    // Use a new page so neither a previous pad nor a WebGL context can supply the readings.
    await page.close();
    const compact = await browser.newPage({ viewport: { width: 390, height: 844 } });
    compact.setDefaultTimeout(8000);
    compact.on('pageerror', error => errors.push(error.message));
    await compact.addInitScript(installPads, true);
    await compact.goto(server.url);
    await compact.locator('.fallback-mode').waitFor();
    await verifyGuidedCheck(compact);
    assert.deepEqual(errors, []);
    console.log('Verified controller coverage, trigger travel, stick checks, device isolation and guided retests.');
  } finally {
    await browser?.close();
    await server.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
