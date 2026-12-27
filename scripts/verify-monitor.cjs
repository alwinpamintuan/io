const assert = require('node:assert/strict');
const { startStaticServer, launchBrowser } = require('./static-browser.cjs');

const button = (root, name) => root.getByRole('button', { name, exact: true });
const click = (root, name) => button(root, name).click();
const panel = page => page.locator('.instrument:visible');
const fullscreen = page => page.locator('.monitor-fullscreen:fullscreen');

async function step(root, number, color) {
  await root.filter({ hasText: number + '/5' }).waitFor();
  assert.match(await root.innerText(), new RegExp(color, 'i'));
  assert.equal(await button(root, 'Back').isDisabled(), number === 1);
}

async function verifyPixels(page) {
  const inline = panel(page);
  const full = fullscreen(page);
  const selected = color => inline.locator('.pattern-options [data-value=' + color + '][aria-pressed=true]').waitFor({ state: 'attached' });
  await selected('white');
  await click(inline, 'Check pixels');
  await step(full, 1, 'white');
  assert.equal(await button(full, 'Refresh rate (Hz)').count(), 0);
  await click(full, 'Hide controls');
  await full.locator('.instrument').waitFor({ state: 'hidden' });
  await page.keyboard.press('ArrowRight');
  await step(full, 1, 'white');
  await click(full, 'Spot seen');
  await step(full, 2, 'black');
  await click(full, 'Back');

  const colors = [
    ['white', [255, 255, 255]], ['black', [0, 0, 0]], ['red', [255, 0, 0]],
    ['green', [0, 255, 0]], ['blue', [0, 0, 255]],
  ];
  for (const [index, [color, rgb]] of colors.entries()) {
    await step(full, index + 1, color);
    const pixel = await full.locator('canvas').evaluate(canvas =>
      Array.from(canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data));
    assert.deepEqual(pixel, [...rgb, 255], color);
    await click(full, color === 'red' || color === 'green' ? 'Spot seen' : 'Looks clear');
  }
  await page.waitForFunction(() => !document.fullscreenElement);
  await inline.filter({ hasText: '5/5' }).waitFor();
  const summary = await inline.innerText();
  assert.match(summary, /red/i);
  assert.match(summary, /green/i);

  await click(inline, 'Check pixels');
  await step(full, 1, 'white');
  await click(full, 'Looks clear');
  await step(full, 2, 'black');
  await page.evaluate(() => document.exitFullscreen());
  await step(inline, 2, 'black');
  await click(inline, 'End check');
  await inline.filter({ hasText: '1/5' }).waitFor();
  await click(inline, 'Monitor test pattern');
  await click(inline, 'red pattern');
  await selected('red');
}

async function verifyTiming(page) {
  async function reading(root) {
    await root.filter({ hasText: /Browser repaint/i }).filter({ hasText: /\d\s*Hz/i }).waitFor();
    const text = await root.innerText();
    assert.match(text, /Browser repaint/i);
    assert.match(text, /\d\s*Hz/i);
  }
  await reading(panel(page));
  assert.equal(await button(panel(page), 'Refresh rate (Hz)').getAttribute('aria-pressed'), 'true');
  await click(panel(page), 'Fullscreen');
  await reading(fullscreen(page));
  await click(fullscreen(page), 'Exit fullscreen');
  await page.waitForFunction(() => !document.fullscreenElement);
}

async function verifyRefreshAction(page) {
  const inline = panel(page);
  const action = button(inline, 'Refresh rate (Hz)');
  await action.waitFor();
  assert.equal(await action.getAttribute('aria-pressed'), 'false');
  await action.click();
  await inline.locator('.measurements').filter({ hasText: /Browser repaint.*Hz/ }).waitFor();
  assert.equal(await action.getAttribute('aria-pressed'), 'true');
  assert.match(await button(inline, 'Monitor test pattern').getAttribute('aria-description'), /Refresh rate \(Hz\)/);
  assert.match(await inline.innerText(), /can differ from the display setting/i);
  await click(inline, 'Next pattern');
}

async function verifyGuided(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    window.fullscreenAttempts = 0;
    Element.prototype.requestFullscreen = async () => {
      window.fullscreenAttempts++;
      throw new DOMException('Fullscreen denied', 'NotAllowedError');
    };
  });
  await click(page, 'Start guided check');
  await click(page, 'Test monitor');
  const inline = panel(page);
  await click(inline, 'Check pixels');
  await step(inline, 1, 'white');
  assert.equal(await page.evaluate(() => window.fullscreenAttempts), 1);
  await inline.locator('.test-message').filter({ hasText: /only the preview/i }).waitFor();
  await button(inline, 'Fullscreen').waitFor();
  const box = await inline.boundingBox();
  const dock = await page.getByRole('navigation', { name: 'Peripheral tests' }).boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= page.viewportSize().width && box.y >= 0 && box.y + box.height <= dock.y,
    'Pixel check fits above the mobile dock');
  await click(inline, 'Looks clear');
  await click(inline, 'Spot seen');
  await step(inline, 3, 'red');
  await click(inline, 'End check');
  await inline.filter({ hasText: '2/5' }).waitFor();
  await inline.locator('.test-message').filter({ hasText: /flagged colors/i }).waitFor();
  await click(inline, 'Monitor test pattern');
  await click(inline, 'Refresh rate (Hz) pattern');
  await inline.locator('.measurements').filter({ hasText: /Browser repaint.*Hz/ }).waitFor();
  await click(page, 'End');
  const row = page.getByRole('listitem').filter({ has: button(page, 'Retest Monitor') });
  assert.equal(await row.locator('dd').innerText(), 'Unreviewed');
  assert.match(await row.locator('p').innerText(), /2\/5/);
  assert.match(await row.locator('p').innerText(), /black/i);
  assert.match(await row.locator('p').innerText(), /Browser repaint.*Hz/);
  await click(row, 'Retest Monitor');
  await button(inline, 'Check pixels').waitFor();
  await click(page, 'End');
  assert.doesNotMatch(await row.locator('p').innerText(), /2\/5|black|Browser repaint/i);
}

async function verifyPreview(page, url) {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    Object.defineProperty(Element.prototype, 'requestFullscreen', { value: undefined });
  });
  await page.goto(url + '/monitor-test/');
  const inline = panel(page);
  await button(inline, 'Check pixels').waitFor();
  assert.equal(await button(inline, 'Fullscreen').count(), 0);
  await verifyRefreshAction(page);
  await click(inline, 'Check pixels');
  await step(inline, 1, 'white');
  assert.match(await inline.innerText(), /only the preview/i);
  for (let i = 0; i < 5; i++) await click(inline, 'Looks clear');
  await inline.filter({ hasText: '5/5 reviewed' }).waitFor();
  assert.match(await inline.innerText(), /visual inspection/i);
}

(async () => {
  const server = await startStaticServer();
  let browser;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(10000);
    await page.goto(server.url + '/monitor-test/');
    await verifyRefreshAction(page);
    await verifyPixels(page);
    await page.goto(server.url + '/refresh-rate-test/');
    await verifyTiming(page);
    await page.goto(server.url);
    await verifyGuided(page);
    await verifyPreview(page, server.url);
    assert.deepEqual(errors, []);
    console.log('Verified monitor colors, fullscreen transitions, repaint timing and mobile guided retests.');
  } finally {
    await browser?.close();
    await server.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
