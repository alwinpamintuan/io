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
    if (process.env.IO_CAPTURE_DIR) {
      const directory = path.resolve(process.env.IO_CAPTURE_DIR); await fs.mkdir(directory, { recursive: true });
      const routes = [[null, ''], ['keyboard', 'keyboard-test/'], ['mouse', 'mouse-test/'], ['monitor', 'monitor-test/'], ['camera', 'webcam-test/'], ['controller', 'controller-test/'], ['audio', 'speaker-test/'], ['microphone', 'microphone-test/']];
      for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844], ['small', 320, 568], ['tablet', 767, 1003]]) {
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
    for (const device of ['keyboard', 'mouse', 'monitor', 'webcam', 'controller', 'speakers', 'microphone']) {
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
    await page.getByRole('button', { name: 'Highlight next key' }).click();
    await page.waitForFunction(() => document.querySelector('.measurements').textContent.includes('Next   Escape'));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('.measurements').textContent.includes('Next   F1'));
    await page.getByRole('button', { name: 'Reset keyboard test' }).click();
    await page.keyboard.press('a');
    await dock.getByRole('button', { name: 'Test mouse', exact: true }).click(); await ready(page, 'mouse');
    await page.mouse.move(600, 350);
    await page.mouse.down();
    const left = page.locator('.button-states span').first();
    assert.equal(await left.getAttribute('data-state'), 'held');
    await page.mouse.up();
    assert.equal(await left.getAttribute('data-state'), 'tested');
    await page.getByRole('button', { name: 'Reset mouse test' }).click();
    assert.equal(await left.getAttribute('data-state'), 'untested');
    await dock.getByRole('button', { name: 'Test keyboard', exact: true }).click(); await ready(page, 'keyboard');
    // Revisit Mouse with both Back and Forward available in Chromium's history.
    await page.goBack(); await ready(page, 'mouse');
    const cdp = await page.context().newCDPSession(page);
    const sideClick = async (button, x, y) => {
      await page.mouse.move(x, y);
      const event = { button, x, y, clickCount: 1 };
      await cdp.send('Input.dispatchMouseEvent', { ...event, type: 'mousePressed', buttons: button === 'back' ? 8 : 16 });
      await cdp.send('Input.dispatchMouseEvent', { ...event, type: 'mouseReleased', buttons: 0 });
    };
    for (const label of ['Back', 'Forward']) {
      await sideClick(label.toLowerCase(), 600, 350);
      await page.locator('.button-states').getByText(label + ' 1', { exact: true }).waitFor();
      assert.ok(page.url().endsWith('/mouse-test/'));
    }
    const { x, y, width, height } = await home.boundingBox();
    await sideClick('back', x + width / 2, y + height / 2); await ready(page, 'keyboard');
    await sideClick('forward', x + width / 2, y + height / 2); await ready(page, 'mouse');
    await cdp.detach();
    await page.goForward(); await ready(page, 'keyboard');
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
    await picker.focus(); await page.keyboard.press('ArrowDown');
    assert.equal(await page.locator('.pattern-options').evaluate(menu => menu.getAnimations().length), 0, 'Keyboard selection opens immediately');
    await page.keyboard.press('End'); await page.keyboard.press('Enter');
    assert.equal(await page.locator('.pattern-options button[data-value=timing]').getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Fullscreen', exact: true }).click();
    await page.waitForFunction(() => !!document.fullscreenElement);
    await page.getByRole('button', { name: 'Exit fullscreen', exact: true }).focus();
    await page.getByRole('tooltip').waitFor({ state: 'visible' });
    assert.ok(await page.getByRole('tooltip').evaluate(tip => document.fullscreenElement.contains(tip)));
    await page.getByRole('button', { name: 'Exit fullscreen', exact: true }).click();
    await page.waitForFunction(() => !document.fullscreenElement);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 }); await picker.click();
    assert.equal(await page.locator('.pattern-rail').evaluate(rail => rail.getAnimations({ subtree: true }).length), 0, 'Reduced motion keeps picker and trigger static');
    const menu = await page.locator('.pattern-options').boundingBox();
    assert.ok(menu.x >= 0 && menu.x + menu.width <= 390 && menu.y >= 0 && menu.y + menu.height <= 844);
    await page.setViewportSize({ width: 568, height: 320 });
    await page.waitForFunction(() => {
      const list = document.querySelector('.pattern-options').getBoundingClientRect();
      const option = document.activeElement.getBoundingClientRect();
      return document.activeElement.dataset.value === 'timing' && list.top >= 0 && option.top >= list.top && option.bottom <= list.bottom;
    });
    await page.keyboard.press('Escape'); assert.equal(await picker.getAttribute('aria-expanded'), 'false');
    await page.mouse.move(300, 100);
    await picker.hover();
    await page.getByRole('tooltip').waitFor();
    await page.mouse.move(300, 100);
    assert.equal(await page.getByRole('tooltip').isVisible(), false, 'Pointer help ends on exit even when the picker retains focus');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => {
      const pad = {
        index: 0, id: 'Test pad', connected: false, mapping: 'standard', axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, (_, i) => ({
          pressed: i === 4, value: i === 4 ? 1 : i === 7 ? .68 : 0,
        })),
      };
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] });
    });
    await dock.getByRole('button', { name: 'Test controller', exact: true }).click();
    await ready(page, 'controller');
    const shoulders = page.locator('.controller-shoulders');
    const styles = page.getByRole('combobox', { name: 'Controller legend style' });
    const stickLabels = page.locator('.controller-stick text');
    const choose = async name => {
      await styles.click();
      await page.getByRole('option', { name, exact: true }).click();
    };
    for (const [style, labels] of [['Xbox', ['LS', 'RS']], ['PlayStation', ['L3', 'R3']], ['Neutral', ['L', 'R']]]) {
      await choose(style);
      assert.deepEqual(await stickLabels.allTextContents(), labels);
      assert.equal(await shoulders.locator('.bumper text').first().textContent(), style === 'Xbox' ? 'LB' : 'L1');
    }
    await page.evaluate(() => { navigator.getGamepads()[0].connected = true; });
    await page.getByRole('img', { name: 'L1 pressed, L2 0%, R1 released, R2 68%' }).waitFor();
    const area = await shoulders.boundingBox();
    assert.ok(area.x > 0 && area.x + area.width < 390 && area.y > 66);
    await choose('Xbox');
    assert.equal(await shoulders.getAttribute('aria-label'), 'LB pressed, LT 0%, RB released, RT 68%');
    await page.evaluate(() => {
      const pad = navigator.getGamepads()[0];
      pad.axes = [.5, -.75, 0, 0];
      pad.buttons[10].pressed = true;
    });
    await page.getByRole('img', { name: 'LS stick, X 0.500, Y -0.750, pressed' }).waitFor();
    assert.equal(await page.locator('.stick-cap.moving.pressed').count(), 1);
    await page.evaluate(() => { navigator.getGamepads()[0].mapping = ''; });
    await shoulders.waitFor({ state: 'hidden' });
    await page.locator('.indexed-controls').waitFor();
    assert.equal(await styles.isVisible(), false);
    assert.equal(await stickLabels.first().isVisible(), false);
    await page.evaluate(() => { navigator.getGamepads()[0].mapping = 'standard'; });
    await shoulders.waitFor();
    await page.evaluate(() => { navigator.getGamepads()[0].connected = false; });
    await page.waitForFunction(() => document.querySelector('.controller-shoulders .percentage').textContent === '—');
    assert.equal(await shoulders.locator('.pressed').count(), 0);
    await page.getByRole('img', { name: 'LS stick, axes unavailable, click unavailable' }).waitFor();
    assert.equal(await page.locator('.stick-cap.moving, .stick-cap.pressed').count(), 0);
    await home.click(); await ready(page, null);
    assert.equal(await shoulders.isVisible(), false);
    await dock.getByRole('button', { name: 'Test controller', exact: true }).click();
    await ready(page, 'controller');
    assert.equal((await styles.textContent()).trim(), 'Xbox');
    assert.deepEqual(await stickLabels.allTextContents(), ['LS', 'RS']);

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    mobile.on('pageerror', error => errors.push(error.message));
    await mobile.goto(server.url); await ready(mobile, null);
    const microphone = mobile.getByRole('button', { name: 'Test microphone', exact: true });
    await microphone.hover();
    await mobile.getByRole('tooltip').waitFor();
    assert.equal(await mobile.getByRole('tooltip').textContent(), await microphone.getAttribute('data-tooltip'),
      'The labeled overview button offers a test description on hover');
    await mobile.mouse.move(100, 300);
    await microphone.dispatchEvent('pointerdown', { pointerType: 'touch' });
    await mobile.getByRole('tooltip').waitFor();
    await microphone.dispatchEvent('pointercancel', { pointerType: 'touch' });
    assert.equal(await mobile.getByRole('tooltip').isVisible(), false, 'A cancelled hold dismisses help');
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
    console.log('Control checks passed: persistent dock, session continuity, controller mapping and disconnect, hover/focus help, keyboard pattern selection, fullscreen help, mobile picker bounds, idle media actions and touch-and-hold help.');
  } finally { if (browser) await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
