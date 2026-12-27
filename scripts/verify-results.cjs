const assert = require('node:assert/strict');
const { startStaticServer, launchBrowser } = require('./static-browser.cjs');

const devices = [
  ['Keyboard', 'keyboard'], ['Mouse', 'mouse'], ['Monitor', 'monitor'], ['Webcam', 'webcam'],
  ['Controller', 'controller'], ['Speakers', 'speaker'], ['Microphone', 'microphone'],
];
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

function prepareBrowser(fallback) {
  window.captureRequests = 0;
  navigator.mediaDevices.getUserMedia = async () => {
    window.captureRequests++;
    throw new DOMException('Unexpected capture request', 'NotAllowedError');
  };
  if (fallback) {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
    };
  }
}

async function fitsViewport(locator) {
  await locator.waitFor();
  assert.ok(await locator.evaluate(element => {
    const box = element.getBoundingClientRect();
    return box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight &&
      element.scrollWidth <= element.clientWidth;
  }), `${locator} should fit without horizontal scrolling`);
}

async function visibleText(locator) {
  assert.ok(await locator.isVisible(), `${locator} should be visible`);
  assert.match(await locator.innerText(), /\S/);
}

async function verifyStandalone(page, name) {
  const results = button(page, 'Results');
  await fitsViewport(results);
  assert.ok(await results.evaluate(el => {
    const bounds = el.getBoundingClientRect();
    return bounds.left >= document.querySelector('.view-header').getBoundingClientRect().right &&
      bounds.right <= document.querySelector('.site-info').getBoundingClientRect().left;
  }), name + ' leaves the header and Info accessible');
  if (name === 'Keyboard') {
    await page.keyboard.press('a');
    await page.locator('.measurements').filter({ hasText: '1 detected' }).waitFor();
  }
  for (const reading of await page.locator('.measurements:visible').allInnerTexts()) {
    assert.doesNotMatch(reading, /·/, name);
  }
  await results.click();
  const dialog = page.getByRole('dialog', { name: `${name} results`, exact: true });
  await fitsViewport(dialog);
  await visibleText(dialog.locator('.result-observation'));
  await visibleText(dialog.locator('.result-advice'));
  assert.doesNotMatch(await dialog.innerText(), /·/, name);
  if (name === 'Keyboard') {
    assert.match(await dialog.innerText(), /1 distinct key\b/);
    assert.doesNotMatch(await dialog.innerText(), /KeyA/);
  }
  const back = button(dialog, 'Back to test');
  await fitsViewport(back);
  await back.click();
  await dialog.waitFor({ state: 'hidden' });
  await results.click();
  await dialog.waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await results.waitFor();
  assert.equal(await page.evaluate(() => window.captureRequests), 0, name);
}

async function verifyGuided(page) {
  const start = button(page, 'Start guided check');
  await start.click();
  const problem = button(page, 'Problem');
  await problem.waitFor();
  assert.equal(await button(page, 'Results').count(), 0);
  await problem.click();
  await page.waitForURL('**/mouse-test/');
  await button(page, 'End').click();
  const summary = page.getByRole('dialog', { name: 'Check summary' });
  await fitsViewport(summary);
  const totals = summary.locator('.check-totals');
  await visibleText(totals);
  assert.match(await totals.innerText(), /\b1\b/);
  assert.match(await totals.innerText(), /\b6\b/);
  const rows = summary.getByRole('listitem');
  assert.equal(await rows.count(), devices.length);
  for (const [name] of devices) {
    const row = rows.filter({ has: button(page, `Retest ${name}`) });
    const advice = row.locator('.result-advice');
    if (name === 'Controller') assert.equal(await row.locator('.result-observation').innerText(), 'Test not opened.');
    if (name === 'Keyboard') {
      assert.match(await row.innerText(), /Problem/);
    } else {
      const toggle = row.locator('details > summary').filter({ hasText: 'Troubleshoot' });
      assert.equal(await advice.isVisible(), false);
      await toggle.focus();
      await page.keyboard.press('Enter');
    }
    await visibleText(advice);
    if (name !== 'Keyboard') {
      await page.waitForFunction(el => {
        const box = el.getBoundingClientRect();
        const list = el.closest('ul').getBoundingClientRect();
        return box.top >= list.top - 1 && box.bottom <= list.bottom + 1;
      }, await advice.elementHandle(), { timeout: 2000 });
    }
    assert.doesNotMatch(await row.innerText(), /·/);
  }
  await fitsViewport(summary);
  const microphone = button(summary, 'Retest Microphone');
  await microphone.press('Enter');
  await button(page, 'Checked').press('Enter');
  await summary.waitFor();
  assert.ok(await microphone.evaluate(el => {
    const list = el.closest('ul').getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    return el === document.activeElement && rect.top >= list.top && rect.bottom <= list.bottom;
  }), 'A retest returns focus to the revised row in view');
  assert.equal(await rows.last().locator('dd').innerText(), 'Checked');
  assert.equal(await rows.first().locator('dd').innerText(), 'Problem');
  await button(summary, 'Done').press('Enter');
  await summary.waitFor({ state: 'hidden' });
  await start.waitFor();
  assert.ok(await start.evaluate(el => el === document.activeElement));

  await page.keyboard.press('Enter');
  await button(page, 'Skip').press('Enter');
  await page.waitForURL('**/mouse-test/');
  await page.locator('.overview-link').press('Enter');
  await summary.waitFor();
  assert.equal(await rows.first().locator('dd').innerText(), 'Skipped');
  assert.equal(await rows.last().locator('dd').innerText(), 'Unreviewed');
  await page.keyboard.press('Escape');
  await summary.waitFor({ state: 'hidden' });
  await start.waitFor();
  assert.ok(await start.evaluate(el => el === document.activeElement));

  await page.keyboard.press('Enter');
  await problem.waitFor();
  await page.keyboard.press('a');
  await page.goBack();
  await summary.waitFor();
  assert.match(await rows.first().innerText(), /1 distinct key\b/);
  assert.equal(await rows.first().locator('dd').innerText(), 'Unreviewed');
  await page.goForward();
  await button(page, 'Results').waitFor();
  assert.equal(await summary.isVisible(), false);
  assert.equal(await problem.isVisible(), false);
  assert.equal(await page.evaluate(() => window.captureRequests), 0);
}

(async () => {
  const server = await startStaticServer();
  let browser;
  try {
    browser = await launchBrowser();
    for (const fallback of [false, true]) {
      const page = await browser.newPage({
        viewport: fallback ? { width: 320, height: 568 } : { width: 1280, height: 800 },
        reducedMotion: 'reduce',
      });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(prepareBrowser, fallback);
      for (const [name, route] of devices) {
        await page.goto(`${server.url}/${route}-test/`);
        if (fallback) await page.locator('.fallback-mode').waitFor();
        await verifyStandalone(page, name);
      }
      await page.goto(server.url);
      await verifyGuided(page);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('Verified standalone results, capture privacy and guided troubleshooting on desktop and narrow fallback.');
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
