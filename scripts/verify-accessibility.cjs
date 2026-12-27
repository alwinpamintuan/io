const assert = require('node:assert/strict');
const { startStaticServer, launchBrowser } = require('./static-browser.cjs');

async function visibleFocus(page) {
  const focused = page.locator(':focus');
  assert.ok(await focused.isVisible(), 'Focus stays on a visible element');
  assert.ok(await focused.evaluate(el => {
    const box = el.getBoundingClientRect();
    const center = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return !el.closest('[hidden],[inert],[aria-hidden=true]') && el.matches(':focus-visible') &&
      getComputedStyle(el).outlineStyle !== 'none' && el.contains(center);
  }), `Expected unobscured keyboard focus on ${await focused.evaluate(el => el.outerHTML.slice(0, 120))}`);
}

async function tabTo(page, target) {
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    await visibleFocus(page);
    if (await target.evaluate(el => el === document.activeElement)) return;
  }
  assert.fail(`Tab did not reach ${target}`);
}

async function verifyCompactDock(page, url) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  const dock = page.getByRole('navigation', { name: 'Peripheral tests' });
  await dock.waitFor();
  await tabTo(page, dock.locator('[data-device=keyboard]'));
  await page.keyboard.press('ArrowDown');
  assert.ok(await dock.locator('[data-device=controller]:focus').count());
  const hint = await page.getByRole('tooltip').boundingBox();
  const start = await page.getByRole('button', { name: 'Start guided check' }).boundingBox();
  assert.ok(hint.y + hint.height <= start.y, 'Keyboard help leaves the guided action clear');
  for (const button of await dock.getByRole('button').all()) {
    const caption = await button.locator('span').innerText();
    assert.ok(caption && (await button.getAttribute('aria-label')).includes(caption.toLowerCase()));
  }

  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  const picker = page.getByRole('button', { name: 'Monitor test pattern', exact: true });
  await page.locator('.instrument[data-device=monitor] .test-controls:not([inert])').waitFor();
  await page.setViewportSize({ width: 320, height: 568 });
  await tabTo(page, picker);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await visibleFocus(page);
  assert.ok(await page.locator('.pattern-options [data-value=red]:focus').count());
  const menu = await page.locator('.pattern-options').boundingBox();
  const header = await page.locator('.view-header').boundingBox();
  assert.ok(menu.y >= header.y + header.height, 'Keyboard options stay clear of the header');
  await page.keyboard.press('Escape');
  assert.ok(await picker.evaluate(el => el.matches(':focus-visible')));
}

async function verify(page, url, fallback) {
  if (fallback) await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
    };
  });
  await page.goto(url);
  const dock = page.getByRole('navigation', { name: 'Peripheral tests' });
  await dock.waitFor();
  assert.equal(await page.locator('.fallback-mode').count(), Number(fallback));
  const press = key => page.keyboard.press(key);
  const button = name => page.getByRole('button', { name, exact: true });
  const surface = page.locator('#scene:focus');
  const stop = async device => assert.deepEqual(await dock.locator('button[data-device]').evaluateAll(
    buttons => buttons.filter(b => b.tabIndex >= 0).map(b => b.dataset.device)), [device]);
  await stop('keyboard');

  const summary = page.locator('.site-info summary');
  const open = page.locator('.site-info[open]');
  await tabTo(page, summary);
  await press('Enter');
  await open.waitFor();
  await tabTo(page, open.getByRole('link').first());
  await press('Escape');
  assert.equal(await open.count(), 0);
  assert.ok(await summary.evaluate(el => el.matches(':focus-visible')));
  await press('Enter');
  await open.waitFor();
  await press('Shift+Tab');
  assert.equal(await open.count(), 0);
  assert.ok(await button('Start guided check').evaluate(el => el.matches(':focus-visible')));
  await press('Enter');
  await surface.waitFor();
  await tabTo(page, button('Skip'));
  await press('Space');
  await page.locator('#app[data-view=mouse] #scene:focus').waitFor();
  await stop('mouse');
  await tabTo(page, button('Test mouse'));
  for (const [key, device] of [['ArrowRight', 'monitor'], ['ArrowLeft', 'mouse'], ['End', 'microphone'], ['Home', 'keyboard']]) {
    await press(key);
    await visibleFocus(page);
    assert.ok(await button('Test ' + device).evaluate(el => el.matches(':focus')), key);
    assert.equal(await button('Test mouse').getAttribute('aria-pressed'), 'true');
  }
  await press('Enter');
  await page.locator('#app[data-view=keyboard] #scene:focus').waitFor();
  await stop('keyboard');
  await tabTo(page, button('Test keyboard'));
  await press('Space');
  await surface.waitFor();

  const layout = page.getByRole('combobox', { name: 'Keyboard layout' });
  await tabTo(page, layout);
  await press('Enter');
  await press('End');
  await press('Escape');
  assert.equal(await layout.getAttribute('aria-expanded'), 'false');
  assert.ok(await layout.evaluate(el => el.matches(':focus-visible')));
  assert.equal(await layout.innerText(), 'Full size');
  await press('ArrowDown');
  await press('ArrowDown');
  assert.equal(await layout.getAttribute('aria-expanded'), 'true');
  await press('Tab');
  assert.equal(await layout.getAttribute('aria-expanded'), 'false');
  await visibleFocus(page);
  assert.ok(await layout.evaluate(el => !el.matches(':focus')));
  await press('Shift+Tab');
  assert.ok(await layout.evaluate(el => el.matches(':focus')));
  await press('Enter');
  await press('n');
  await visibleFocus(page);
  await press('Enter');
  await surface.waitFor();
  assert.equal(await layout.innerText(), 'Numpad');

  // Only Tab was pressed on the surface. Navigation and typeahead must stay out of coverage.
  const detected = count => page.locator('.measurements').filter({ hasText: new RegExp(`^${count} detected\\b`) }).waitFor();
  await detected(1);
  await press('Escape');
  await detected(2);
  await press('ArrowLeft');
  await detected(3);
  await surface.waitFor();
}

(async () => {
  const server = await startStaticServer();
  let browser;
  try {
    browser = await launchBrowser();
    const errors = [];
    for (const fallback of [false, true]) {
      const viewport = fallback ? { width: 320, height: 568 } : { width: 1280, height: 800 };
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      page.on('pageerror', error => errors.push(error.message));
      await verify(page, server.url, fallback);
      if (fallback) await verifyCompactDock(page, server.url);
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log('Keyboard accessibility checks passed in WebGL and compact 2D fallback.');
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
