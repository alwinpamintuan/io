const assert = require('node:assert/strict');
const { launchBrowser } = require('./static-browser.cjs');

// Picking and occlusion checks use inspection hooks available only in development.
(async () => {
  const { createServer } = await import('vite');
  const server = process.env.IO_BASE_URL ? null : await createServer({ server: { host: '127.0.0.1', port: 0 } });
  let browser;
  let checks = 0;
  const errors = [];
  const check = (name, value) => {
    assert.ok(value, name);
    checks++;
  };
  try {
    await server?.listen();
    const base = process.env.IO_BASE_URL || server.resolvedUrls.local[0].replace(/\/$/, '');
    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/?debugMotion`);
    await page.addStyleTag({ content: '.motion-debug{display:none!important}' });
    await page.waitForTimeout(500);
    const idle = async () => {
      if (await page.locator('.overview-link').isVisible()) await page.locator('.overview-link').click();
      await page.evaluate(() => document.activeElement.blur());
      await page.mouse.move(5, 5);
      await page.waitForFunction(() => document.querySelector('#status').textContent === 'Choose a device to test.');
      await page.waitForTimeout(200);
    };
    const target = async (id) =>
      page.evaluate((id) => {
        const scene = ioInspection.scene,
          b = scene.overviewBounds(id);
        for (let y = b.top; y < b.bottom; y += 3)
          for (let x = b.left; x < b.right; x += 3) if (scene.pick(x, y) === id) return { x, y };
        throw Error(`No pointer target: ${id}`);
      }, id);
    const label = page.locator('.overview-label');
    check('idle label hidden', await label.isHidden());
    const keyboard = await target('keyboard');
    const clip = await page.evaluate(() => {
      const { left, right, top, bottom } = ioInspection.scene.overviewBounds('keyboard');
      return { x: left, y: top, width: right - left, height: bottom - top };
    });
    const resting = await page.screenshot({ clip });
    await page.mouse.move(keyboard.x, keyboard.y);
    await label.waitFor();
    await page.waitForTimeout(180);
    check('hover visibly changes the keyboard itself', !(await page.screenshot({ clip })).equals(resting));
    const camera = await target('camera');
    await page.mouse.move(camera.x, camera.y);
    check('one name follows the new device', await label.count() === 1 && await label.getAttribute('aria-label') === 'Test camera');
    await page.mouse.move(5, 5);
    await label.waitFor({ state: 'hidden' });
    check('leaving restores the original hardware', (await page.screenshot({ clip })).equals(resting));
    for (const id of ['monitor', 'controller', 'mouse', 'keyboard', 'camera', 'audio', 'microphone']) {
      await idle();
      const p = await target(id);
      await page.mouse.move(p.x, p.y);
      await page.waitForTimeout(200);
      check(
        `${id}: correct annotation`,
        (await label.getAttribute('aria-label')) === `Test ${id}`,
      );
      const b = await label.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.waitForTimeout(250);
      check(`${id}: pointer travel preserves label`, await label.isVisible());
      await label.click();
      await page.waitForFunction((id) => document.querySelector('#status').textContent === `${id} ready.`, id);
      check(`${id}: label activation routes`, await page.evaluate((id) => ioInspection.inputs.activeDevice === id, id));
      check(`${id}: label hidden in focus`, await label.isHidden());
    }
    for (const [width, height] of [
      [1440, 900],
      [700, 900],
      [390, 640],
    ]) {
      await idle();
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(200);
      for (const id of ['monitor', 'controller', 'mouse', 'camera', 'keyboard', 'audio', 'microphone']) {
        const button = page.getByRole('button', { name: `Test ${id}`, exact: true });
        await button.focus();
        await page.waitForTimeout(180);
        check(`${width}/${id}: focus reveals`, await label.isVisible());
        check(
          `${width}/${id}: bounded and clear label`,
          await label.evaluate((el) => {
            const a = el.getBoundingClientRect();
            const ids = ['monitor', 'controller', 'mouse', 'camera', 'keyboard', 'audio', 'microphone'];
            return (
              a.left >= 0 &&
              a.right <= innerWidth &&
              a.top >= 0 &&
              a.bottom <= innerHeight &&
              ids.every((id) => {
                const b = ioInspection.scene.overviewBounds(id);
                return !b.visible || a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
              })
            );
          }),
        );
      }
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => ioInspection.inputs.activeDevice === 'microphone');
    }
    await idle();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reducedTarget = await target('mouse');
    await page.mouse.move(reducedTarget.x, reducedTarget.y);
    await label.waitFor();
    check('reduced motion reveals a static name', await label.evaluate(el => el.getAnimations({ subtree: true }).length === 0));
    await page.getByRole('button', { name: 'Test monitor', exact: true }).focus();
    await page.waitForTimeout(200);
    await page.keyboard.press('Space');
    await page.waitForFunction(() => ioInspection.inputs.activeDevice === 'monitor');
    await idle();
    await page.goto(`${base}/?debugMotion&debugHide=camera,controller`);
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Test controller', exact: true }).focus();
    await page.waitForTimeout(150);
    check('omitted device has no false annotation', await label.isHidden());
    const touch = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    touch.on('pageerror', (e) => errors.push(e.message));
    await touch.goto(`${base}/?debugMotion`);
    await touch.waitForTimeout(350);
    const p = await touch.evaluate(() => {
      const s = ioInspection.scene,
        b = s.overviewBounds('monitor');
      for (let y = b.top; y < b.bottom; y += 3)
        for (let x = b.left; x < b.right; x += 3) if (s.pick(x, y) === 'monitor') return { x, y };
    });
    await touch.touchscreen.tap(p.x, p.y);
    await touch.waitForFunction(() => ioInspection.inputs.activeDevice === 'monitor');
    check('touch single tap activates', true);
    check('no page errors', errors.length === 0);
    console.log(`Verified ${checks} overview interaction assertions.`);
  } finally {
    await browser?.close();
    await server?.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
