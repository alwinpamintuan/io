const assert = require('node:assert/strict');
const { startStaticServer, launchBrowser } = require('./static-browser.cjs');

const button = (root, name) => root.getByRole('button', { name, exact: true });
const reading = (panel, hasText) => panel.locator('.measurements').filter({ hasText }).waitFor();

async function verifyCoverage(page, panel) {
  const layout = panel.getByRole('combobox', { name: 'Keyboard layout' });
  const coverage = (max, value) => page.waitForFunction(([max, value]) => {
    const bar = document.querySelector('.instrument progress');
    return bar?.max === max && bar.value === value;
  }, [max, value]);
  await panel.getByRole('button', { name: 'Coverage', pressed: true }).waitFor();
  await panel.getByRole('progressbar').waitFor();
  await coverage(104, 0);
  await button(panel, 'Highlight next key').click();
  await reading(panel, 'Next   Escape');
  await button(panel, 'Skip key').click();
  await reading(panel, 'Next   F1');
  await coverage(104, 0);
  for (const key of ['a', 'F1', 'Numpad1']) await page.keyboard.press(key);
  await coverage(104, 3);

  // The same observations contribute only where the selected layout has those keys.
  for (const [name, max, count] of [
    ['Tenkeyless', 87, 2], ['Compact', 61, 1], ['Numpad', 17, 1], ['Full size', 104, 3],
  ]) {
    await layout.click();
    await panel.getByRole('option', { name, exact: true }).click();
    await page.locator('canvas#scene:focus').waitFor();
    await coverage(max, count);
    if (name === 'Numpad') await reading(panel, 'Next   NumLock');
  }
  await button(panel, 'Reset keyboard test').click();
  await coverage(104, 0);
  await page.keyboard.press('Tab');
  await coverage(104, 1);
  await page.keyboard.press('x');
  await coverage(104, 1);
  await button(panel, 'Coverage').click();
  await page.keyboard.press('x');
  await coverage(104, 2);

  await button(panel, 'Capture Tab').click();
  await page.keyboard.press('Tab');
  await page.keyboard.press('q');
  await coverage(104, 3);
  await page.locator('canvas#scene:focus').waitFor();
  await page.keyboard.press('Escape');
  assert.ok(await button(panel, 'Capture Tab').evaluate(el => el === document.activeElement));
  await coverage(104, 3);
  await button(panel, 'Coverage').click();
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('canvas#scene:focus').count(), 0);
}

async function verifyPressCount(page, panel) {
  await button(panel, 'Press count').click();
  await panel.getByRole('combobox', { name: 'Test key' }).click();
  await panel.getByRole('option', { name: 'KeyZ', exact: true }).click();
  await page.locator('canvas#scene:focus').waitFor();
  await page.keyboard.press('b');
  await button(panel, 'Finish').click();
  await reading(panel, '0 of 10');
  await button(panel, 'Try again').click();
  await page.keyboard.press('q');
  await page.keyboard.down('q');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.keyboard.up('q');
  await reading(panel, 'Interrupted');
  await reading(panel, '0 of 10');
  await button(panel, 'Try again').click();
  for (const [key, count] of [['a', 9], ['s', 10]]) {
    await page.keyboard.press(key); // Selection and release precede the measured presses.
    for (let i = 0; i < count; i++) await page.keyboard.press(key);
    await button(panel, 'Finish').click();
    await reading(panel, count + ' of 10');
    if (count === 9) await button(panel, 'Try again').click();
  }
}

async function verifyChord(page, panel) {
  await button(panel, 'Simultaneous').click();
  for (const key of 'asd') await page.keyboard.down(key);
  await reading(panel, '3 held');
  await reading(panel, 'Peak 3');
  for (const key of 'dsa') await page.keyboard.up(key);
  await reading(panel, '0 held');
  await reading(panel, 'Peak 3');
}

async function verifyTabCount(page, panel) {
  await button(panel, 'Press count').click();
  await page.keyboard.press('Tab');
  await reading(panel, /Tab\s+0 of 10/);
  for (let i = 0; i < 10; i++) await page.keyboard.press('Tab');
  await reading(panel, /Tab\s+10 of 10/);
  await page.keyboard.press('Escape');
  assert.ok(await button(panel, 'Finish').evaluate(el => el === document.activeElement));
  await page.keyboard.press('Enter');
  await reading(panel, '10 of 10 planned presses. Count matched');
  await button(panel, 'Try again').click();
  await panel.getByRole('combobox', { name: 'Test key' }).click();
  await panel.getByRole('option', { name: 'Tab', exact: true }).click();
  await page.keyboard.press('Tab');
  await reading(panel, /Tab\s+1 of 10/);
  await button(panel, 'Finish').click();
}

async function verifyGuidedFallback(page, url) {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
    };
  });
  await page.goto(url);
  await page.locator('.fallback-mode').waitFor();
  const panel = page.locator('.instrument');
  await button(page, 'Test keyboard').click();
  await verifyTabCount(page, panel);
  await page.locator('.overview-link').click();
  await button(page, 'Start guided check').click();
  await verifyChord(page, panel);
  const bounds = await panel.boundingBox();
  const dock = await page.getByRole('navigation', { name: 'Peripheral tests' }).boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width && bounds.y + bounds.height <= dock.y,
    'Keyboard controls fit above the dock on narrow screens');
  await button(panel, 'Press count').click();
  await page.keyboard.press('s');
  await page.keyboard.press('s');
  await button(panel, 'Finish').click();
  await button(page, 'End').click();
  const retest = button(page, 'Retest Keyboard');
  const result = page.getByRole('listitem').filter({ has: retest }).locator('p');
  assert.match(await result.textContent(), /3 distinct keys/);
  assert.match(await result.textContent(), /Peak 3/i);
  assert.match(await result.textContent(), /1 of 10/);
  assert.doesNotMatch(await result.textContent(), /KeyS/);
  await retest.click();
  await button(page, 'End').click();
  assert.match(await result.textContent(), /No key presses/);
  assert.doesNotMatch(await result.textContent(), /Peak 3/i);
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
    await page.goto(server.url + '/keyboard-test/');
    const panel = page.locator('.instrument');
    await verifyCoverage(page, panel);
    await verifyPressCount(page, panel);
    await verifyChord(page, panel);
    await button(panel, 'Reset peak').click();
    await reading(panel, 'Peak 0');
    await verifyTabCount(page, panel);

    await page.setViewportSize({ width: 390, height: 844 });
    await verifyGuidedFallback(page, server.url);
    assert.deepEqual(errors, []);
    console.log('Verified keyboard layouts, press counts, simultaneous keys and guided fallback retests.');
  } finally {
    await browser?.close();
    await server.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
