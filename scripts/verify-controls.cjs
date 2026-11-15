// Behavioral acceptance for the icon dock, progressive help, and named pickers.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { startStaticServer, launchBrowser } = require('./static-browser.cjs');
const ready = (page, device) => page.waitForFunction(device => document.querySelector('#status').textContent === (device ? `${device} ready.` : 'Choose a device to test.'), device);
(async () => {
  const server = await startStaticServer(); let browser;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    // Optional review captures use real browser viewport dimensions, outside source.
    if (process.env.IO_CAPTURE_DIR) {
      const directory = path.resolve(process.env.IO_CAPTURE_DIR); await fs.mkdir(directory, { recursive: true });
      const routes = [[null, ''], ['keyboard', 'keyboard-test/'], ['mouse', 'mouse-test/'], ['monitor', 'monitor-test/'], ['camera', 'webcam-test/'], ['controller', 'controller-test/'], ['audio', 'speaker-test/'], ['microphone', 'microphone-test/']];
      for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844], ['small', 320, 568], ['user', 767, 1003]]) {
        await page.setViewportSize({ width, height });
        for (const [device, route] of routes.filter(([device]) => ['desktop', 'mobile'].includes(name) || device === null || device === 'camera')) {
          await page.goto(server.url + '/' + route); await ready(page, device); await page.waitForTimeout(180);
          await page.screenshot({ path: path.join(directory, `${name}-${device ?? 'overview'}.png`) });
        }
      }
      await page.setViewportSize({ width: 390, height: 844 }); await page.goto(server.url + '/monitor-test/'); await ready(page, 'monitor');
      await page.getByRole('button', { name: 'Monitor test pattern', exact: true }).click(); await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(directory, 'mobile-pattern-picker.png') });
      await page.getByRole('button', { name: 'red pattern', exact: true }).click(); await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(directory, 'mobile-monitor-red.png') });
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    await page.goto(server.url); await ready(page, null);
    const home = page.getByRole('link', { name: 'Return to workstation overview', exact: true });
    assert.ok(await home.isVisible()); assert.equal(await home.getAttribute('aria-current'), 'page');
    const dock = page.getByRole('navigation', { name: 'Peripheral tests' });
    for (const device of ['keyboard', 'mouse', 'monitor', 'camera', 'controller', 'audio', 'microphone']) {
      const button = dock.getByRole('button', { name: `Test ${device}`, exact: true });
      assert.ok(await button.isVisible());
      await button.focus(); await page.getByRole('tooltip').waitFor({ state: 'visible' });
      assert.ok((await page.getByRole('tooltip').textContent()).length > 10);
    }
    await dock.getByRole('button', { name: 'Test keyboard', exact: true }).click(); await ready(page, 'keyboard');
    assert.ok(await home.isVisible()); assert.equal(await home.getAttribute('aria-current'), null);
    const selected = await dock.getByRole('button', { name: 'Test keyboard', exact: true }).boundingBox();
    const indicator = await dock.locator('.dock-selection').boundingBox();
    assert.ok(Math.abs(selected.x - indicator.x) < 1 && Math.abs(selected.width - indicator.width) < 1);
    await page.keyboard.press('a');
    await dock.getByRole('button', { name: 'Test mouse', exact: true }).click(); await ready(page, 'mouse');
    await dock.getByRole('button', { name: 'Test keyboard', exact: true }).click(); await ready(page, 'keyboard');
    await page.waitForFunction(() => document.querySelector('.measurements').textContent.includes('1 detected'));
    const reset = page.getByRole('button', { name: 'Reset keyboard test', exact: true });
    await reset.hover(); await page.getByRole('tooltip').waitFor({ state: 'visible' });
    assert.equal(await page.getByRole('tooltip').textContent(), 'Reset keyboard test');
    await page.keyboard.press('Escape'); assert.equal(await page.getByRole('tooltip').isVisible(), false);
    await dock.getByRole('button', { name: 'Test monitor', exact: true }).click(); await ready(page, 'monitor');
    const picker = page.getByRole('button', { name: 'Monitor test pattern', exact: true });
    await picker.click();
    await page.getByRole('button', { name: 'red pattern', exact: true }).click();
    assert.equal(await picker.getAttribute('aria-expanded'), 'false');
    assert.equal(await page.locator('.pattern-options button[data-value=red]').getAttribute('aria-pressed'), 'true');
    const nextPattern = page.getByRole('button', { name: 'Next pattern', exact: true });
    await nextPattern.focus(); await page.getByRole('tooltip').waitFor({ state: 'visible' });
    await page.keyboard.press('Enter');
    assert.equal(await page.getByRole('tooltip').isVisible(), false, 'Activation dismisses keyboard help');
    await picker.focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('End'); await page.keyboard.press('Enter');
    assert.equal(await page.locator('.pattern-options button[data-value=timing]').getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Fullscreen', exact: true }).click();
    await page.waitForFunction(() => !!document.fullscreenElement);
    await page.getByRole('button', { name: 'Exit fullscreen', exact: true }).focus();
    await page.getByRole('tooltip').waitFor({ state: 'visible' });
    assert.ok(await page.getByRole('tooltip').evaluate(tip => document.fullscreenElement.contains(tip)));
    await page.getByRole('button', { name: 'Exit fullscreen', exact: true }).click();
    await page.waitForFunction(() => !document.fullscreenElement);
    await page.setViewportSize({ width: 390, height: 844 }); await picker.click();
    const menu = await page.locator('.pattern-options').boundingBox();
    assert.ok(menu.x >= 0 && menu.x + menu.width <= 390 && menu.y >= 0 && menu.y + menu.height <= 844);
    await page.keyboard.press('Escape'); assert.equal(await picker.getAttribute('aria-expanded'), 'false');
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    mobile.on('pageerror', error => errors.push(error.message));
    await mobile.goto(server.url); await ready(mobile, null);
    const microphone = mobile.getByRole('button', { name: 'Test microphone', exact: true });
    await microphone.dispatchEvent('pointerdown', { pointerType: 'touch' });
    await mobile.getByRole('tooltip').waitFor({ state: 'visible' });
    await microphone.dispatchEvent('pointerup', { pointerType: 'touch' }); await microphone.dispatchEvent('click');
    assert.ok(mobile.url().endsWith('/'), 'Holding an icon explains it without navigating');
    await microphone.tap(); await ready(mobile, 'microphone');
    assert.ok(await mobile.getByRole('button', { name: 'Stop microphone', exact: true }).isDisabled());
    const dockBox = await mobile.getByRole('navigation', { name: 'Peripheral tests' }).boundingBox();
    assert.ok(dockBox.x >= 0 && dockBox.x + dockBox.width <= 390);
    await mobile.setViewportSize({ width: 320, height: 568 });
    const smallDock = await mobile.getByRole('navigation', { name: 'Peripheral tests' }).boundingBox();
    assert.ok(smallDock.x >= 0 && smallDock.x + smallDock.width <= 320 && smallDock.height < 70);
    assert.deepEqual(errors, []);
    console.log('Control checks passed: persistent dock, session continuity, hover/focus help, keyboard pattern selection, fullscreen help, mobile picker bounds, idle media actions and touch-and-hold help.');
  } finally { if (browser) await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
