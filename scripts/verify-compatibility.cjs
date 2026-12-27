const assert = require('node:assert/strict');
const { launchBrowser, startStaticServer } = require('./static-browser.cjs');

const portrait = { width: 390, height: 844 };
const landscape = { width: portrait.height, height: portrait.width };

async function firstPaint(browser, url) {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto(url);
  const logo = await page.locator('.io-mark svg').boundingBox();
  assert.equal(logo.width, 32, 'The logo must fit before the app starts');
  assert.equal(logo.height, 32);
  assert.ok(logo.y < 60, 'The header must be styled before scripts load');
  assert.match(await page.locator('#startup').innerText(), /enable JavaScript/i);
  await page.locator('.site-info summary').click();
  await page.locator('.test-guide').waitFor();
  await page.locator('.site-info summary').click();
  await page.locator('.overview-link').click();
  assert.equal(page.url(), new URL('../', url).href, 'Home must work before the router starts');
  await page.close();
}

async function checkTouch(browser, engine, url) {
  const page = await browser.newPage({
    hasTouch: true, isMobile: engine !== 'firefox', reducedMotion: 'reduce', viewport: portrait,
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    window.requests = [];
    Object.defineProperty(navigator, 'mediaDevices', { value: {
      async enumerateDevices() {
        return [
          { kind: 'videoinput', deviceId: 'webcam', label: 'Front camera' },
          ...['default', 'communications', 'mic'].map(deviceId => ({
            kind: 'audioinput', deviceId, groupId: 'built-in', label: 'Internal microphone',
          })),
          { kind: 'audioinput', deviceId: 'external', groupId: 'usb', label: 'USB microphone' },
        ];
      },
      async getUserMedia({ video, audio }) {
        if (audio) window.audioChoice = audio.deviceId?.exact;
        window.requests.push(video ? 'video' : 'audio');
        throw new DOMException('Blocked', 'NotAllowedError');
      },
    } });
    Object.defineProperty(navigator, 'getGamepads', { value() {
      throw new DOMException('Blocked', 'SecurityError');
    } });
  });
  await page.goto(url);
  const dock = page.getByRole('navigation', { name: 'Peripheral tests' });
  const button = name => page.getByRole('button', { name, exact: true });
  const panel = page.locator('.instrument');
  const select = async id => {
    await dock.locator('[data-device="' + id + '"]').tap();
    await page.locator('.instrument[data-device="' + id + '"] .test-controls:not([inert])').waitFor({ state: 'attached' });
  };
  const message = hasText => panel.filter({ hasText }).waitFor();

  await select('keyboard');
  await page.keyboard.press('k');
  await message('1 detected');
  const layout = page.getByRole('combobox', { name: 'Keyboard layout' });
  await layout.tap();
  await page.getByRole('option', { name: 'Compact', exact: true }).tap();
  await layout.filter({ hasText: 'Compact' }).waitFor();
  await select('mouse');
  await page.touchscreen.tap(175, 240);
  assert.match(await page.locator('.button-states span').first().innerText(), /Left\s+0/);
  await select('monitor');
  await button('Monitor test pattern').tap();
  await page.setViewportSize(landscape);
  await button('red pattern').tap();
  await message('RED');
  await select('controller');
  await message('Access was denied');
  await select('audio');
  const webAudio = await page.evaluate(() => typeof AudioContext === 'function');
  if (!webAudio) await message('Web Audio support');
  await page.setViewportSize(portrait);
  await select('camera');
  assert.deepEqual(await page.evaluate(() => window.requests), []);
  await button('Start camera').tap();
  await message('Allow camera access');
  await button('Retry camera').waitFor();
  await select('microphone');
  if (webAudio) {
    const source = page.getByRole('combobox', { name: 'Microphone input' });
    await source.tap();
    assert.deepEqual(await page.getByRole('option').allTextContents(), ['System default', 'Internal microphone', 'USB microphone']);
    await page.getByRole('option', { name: 'USB microphone' }).tap();
    assert.deepEqual(await page.evaluate(() => window.requests), ['video']);
    await button('Start microphone').tap();
    await message('Access was denied');
    assert.equal(await page.evaluate(() => window.audioChoice), 'external');
  } else {
    await message('Web Audio support');
    assert.equal(await button('Start microphone').count(), 0);
  }
  assert.deepEqual(await page.evaluate(() => window.requests), webAudio ? ['video', 'audio'] : ['video']);
  await page.goBack();
  await button('Start camera').waitFor();
  const rendering = await dock.getAttribute('class');
  await page.addInitScript(() => {
    Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined });
    Object.defineProperty(window, 'isSecureContext', { value: false });
  });
  await page.reload();
  await page.locator('.fallback-navigation').waitFor();
  await message('Secure connection required');
  assert.equal(await button('Start camera').count(), 0);
  await select('microphone');
  await message('Secure connection required');
  await button('Results').tap();
  await page.getByRole('dialog').filter({ hasText: 'HTTPS or localhost' }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.requests), []);
  assert.deepEqual(errors, []);
  console.log(engine, browser.version(), rendering, 'passed startup, touch, rotation, permissions, history and fallback');
}

(async () => {
  const server = process.env.IO_BASE_URL ? null : await startStaticServer();
  const url = process.env.IO_BASE_URL || server.url + '/io/';
  try {
    const engines = process.argv.includes('--all') ? ['chromium', 'firefox', 'webkit'] : ['chromium'];
    for (const engine of engines) {
      const browser = await launchBrowser(engine);
      try {
        await firstPaint(browser, new URL('keyboard-test/', url).href);
        await checkTouch(browser, engine, url);
      } finally { await browser.close(); }
    }
  } finally { await server?.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
