const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { startStaticServer, launchBrowser } = require('./static-browser.cjs');

const scene = /\/(?:SceneController|three)-.*\.js$/;
const geometry = /\/devices-.*\.bin$/;

// The static harness serves uncompressed files. Only text assets need HTTP compression.
function measure(requests, pattern) {
  const sizes = { raw: 0, transfer: 0 };
  for (const url of requests.filter(url => pattern.test(url))) {
    const bytes = readFileSync(path.join(__dirname, '../dist/assets', path.basename(url)));
    sizes.raw += bytes.length;
    sizes.transfer += geometry.test(url) ? bytes.length : gzipSync(bytes).length;
  }
  return sizes;
}

async function checkClock(page) {
  const select = async device => {
    await page.locator(`button[data-device="${device}"]`).click();
    await page.locator(`.instrument[aria-label="${device} test"] .test-controls:not([inert])`).waitFor();
  };
  const frames = () => page.evaluate(() => window.countFrames(8));
  for (const device of ['keyboard', 'mouse', 'monitor', 'microphone', 'camera', 'audio']) {
    await select(device);
    // Let entry motion, meter updates and any incidental mouse trail settle.
    let count;
    for (let i = 0; i < 20; i++) {
      count = await frames();
      if (count === 0) break;
    }
    assert.equal(count, 0, device + ' should sleep when idle');
    if (device === 'keyboard') {
      await page.keyboard.down('k');
      assert.ok(await frames() > 0, 'Holding a key resumes the clock');
      await page.keyboard.up('k');
    }
  }
  await select('controller');
  assert.ok(await frames() > 0, 'Gamepad discovery needs continuous polling');
}

async function checkLoad(browser, home, mode) {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const requests = [], errors = [];
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const frame = window.requestAnimationFrame.bind(window);
    let requested = 0;
    window.requestAnimationFrame = callback => {
      requested++;
      return frame(callback);
    };
    window.countFrames = async count => {
      const before = requested;
      for (let i = 0; i < count; i++) await new Promise(frame);
      return requested - before;
    };
  });
  if (mode === 'missing API') {
    await page.addInitScript(() => { delete window.WebGL2RenderingContext; });
  } else if (mode === 'failed context') {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : getContext.call(this, type, ...args);
      };
    });
  } else if (mode === 'failed geometry') {
    await page.route(geometry, route => route.abort());
  } else if (mode === 'failed code') {
    await page.route(scene, route => route.abort());
  } else if (mode === 'missing decoder') {
    await page.addInitScript(() => { delete window.DecompressionStream; });
  }

  if (mode === 'WebGL') {
    await page.goto(home);
    await page.locator('.device-navigation').waitFor();
    assert.ok(requests.some(url => scene.test(url)), 'Expected separate 3D code');
    assert.equal(requests.filter(url => geometry.test(url)).length, 1);
  } else {
    await page.goto(home + 'keyboard-test/');
    await page.locator('.fallback-navigation').waitFor();
    await page.keyboard.press('a');
    await page.locator('.measurements').filter({ hasText: '1 detected' }).waitFor();
    await page.locator('.overview-link').click();
    await page.locator('.compatibility-message').waitFor();
    assert.equal(page.url(), home);
    if (mode === 'failed geometry') {
      assert.ok(requests.some(url => geometry.test(url)), 'Expected a geometry request to intercept');
    } else if (mode === 'failed code') {
      assert.ok(requests.some(url => scene.test(url)), 'Expected a scene request to intercept');
    } else {
      assert.deepEqual(requests.filter(url => scene.test(url) || geometry.test(url)), [], mode);
    }
  }
  if (mode === 'WebGL' || mode === 'missing API') await checkClock(page);
  assert.deepEqual(errors, [], mode);
  assert.deepEqual(requests.filter(url => /\.(mp3|wav)$/.test(url)), [], mode);
  if (mode !== 'failed geometry' && mode !== 'failed code') {
    const js = measure(requests, /\.js$/);
    const css = measure(requests, /\.css$/);
    const mesh = measure(requests, geometry);
    console.log(mode, { js, css, mesh });
    assert.ok(js.raw > 0 && css.raw > 0);
    assert.ok(js.raw < (mode === 'WebGL' ? 850000 : 200000), 'JavaScript exceeds loading budget');
    assert.ok(js.transfer + mesh.transfer + css.transfer < 325000, 'Estimated initial transfer exceeds loading budget');
  }
  await page.close();
}

(async () => {
  const server = await startStaticServer(); let browser;
  try {
    browser = await launchBrowser();
    for (const mode of ['WebGL', 'missing API', 'failed context', 'missing decoder', 'failed geometry', 'failed code']) {
      await checkLoad(browser, server.url + '/io/', mode);
    }
  } finally { if (browser) await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
