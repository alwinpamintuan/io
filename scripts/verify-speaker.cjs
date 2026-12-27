const assert = require('node:assert/strict');
const { startStaticServer, launchBrowser } = require('./static-browser.cjs');

// Keep the browser's audio clock and ended events, even on the fallback page.
function observePlayback(fallback) {
  window.tones = [];
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (...args) {
    const tone = { frequency: this.frequency.value, ended: false };
    this.addEventListener('ended', () => { tone.ended = true; }, { once: true });
    start.apply(this, args);
    tones.push(tone);
  };
  if (fallback) {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
    };
  }
}

const button = (root, name) => root.getByRole('button', { name, exact: true });
const control = (page, name) => button(page.locator('.instrument'), name);
const click = (page, name) => control(page, name).click();
const answers = ['Left', 'Right', 'Both', 'Neither'];

async function noAnswers(page) {
  for (const name of answers) {
    const answer = control(page, name);
    assert.ok(!await answer.isVisible() || await answer.isDisabled(), name + ' must be unavailable');
  }
}

async function play(page, action) {
  const count = await page.evaluate(() => tones.length);
  await click(page, action);
  await page.waitForFunction(previous => tones.length > previous, count);
  assert.equal(await page.evaluate(() => tones.at(-1).frequency), 440);
  await noAnswers(page);
  const hints = await page.locator('.measurements:visible, .test-message:visible').allInnerTexts();
  assert.doesNotMatch(hints.join(' '), /\b(left|right)\b/i);
  assert.equal(await page.locator('[data-channel].playing:visible').count(), 0);
}

async function answer(page, name) {
  await page.waitForFunction(() => tones.at(-1).ended);
  await control(page, 'Neither').waitFor();
  for (const option of answers) assert.ok(await control(page, option).isEnabled());
  await click(page, name);
}

async function verifyRetry(page) {
  const volume = page.getByRole('slider', { name: 'Test volume' });
  await page.getByRole('combobox', { name: 'Test sound' }).click();
  await page.getByRole('option', { name: 'Midnight Train' }).click();
  await click(page, 'Loop playback');
  await volume.press('Home');
  await click(page, 'Check channels');
  await page.locator('.instrument').filter({ hasText: 'Muted' }).waitFor();
  await noAnswers(page);
  assert.equal(await page.evaluate(() => tones.length), 0);
  await volume.press('ArrowRight');
  await play(page, 'Replay');
  await click(page, 'Stop playback');
  await control(page, 'Replay').waitFor();
  await noAnswers(page);
  await play(page, 'Replay');
  await answer(page, 'Left');
  await control(page, 'Play next').waitFor();
  assert.equal(await page.evaluate(() => tones.length), 2, 'The second tone needs an explicit click');
  await play(page, 'Play next');
  await answer(page, 'Right');
  await page.locator('.instrument').filter({ hasText: 'Channels matched' }).waitFor();
  await play(page, 'Check again');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.locator('.measurements').filter({ hasText: 'Stopped' }).waitFor();
  await noAnswers(page);
  await click(page, 'End check');
  await control(page, 'Check channels').waitFor();
  assert.equal(await control(page, 'Loop playback').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => tones.length), 4);
}

async function verifyKeyboard(page) {
  const before = await page.evaluate(() => tones.length);
  await control(page, 'Check channels').press('Enter');
  await page.waitForFunction(n => tones.length === n + 1 && tones.at(-1).ended, before);
  // The neutral answer group precedes all four choices in keyboard order.
  await page.keyboard.press('Tab');
  const focused = () => page.evaluate(() => document.activeElement.textContent);
  assert.equal(await focused(), 'Left');
  await page.keyboard.press('Enter');
  assert.equal(await focused(), 'Play next');
  await page.keyboard.press('Enter');
  await page.waitForFunction(n => tones.length === n + 2 && tones.at(-1).ended, before);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  assert.equal(await focused(), 'Right');
  await page.keyboard.press('Enter');
  assert.equal(await focused(), 'Check again');
  await click(page, 'End check');
  assert.equal(await focused(), 'Check channels');
}

async function verifyUnsupported(page) {
  await page.addInitScript(() => { window.AudioContext = undefined; });
  await page.reload();
  await page.locator('.measurements').filter({ hasText: 'Playback unavailable' }).waitFor();
  assert.equal(await control(page, 'Check channels').count(), 0);
  await button(page, 'Results').click();
  await page.getByRole('dialog').filter({ hasText: 'Web Audio support' }).waitFor();
}

async function verifyCompactGuide(page) {
  await button(page, 'Start guided check').click();
  await button(page, 'Test speakers').click();
  await play(page, 'Check channels');
  await control(page, 'Neither').waitFor();
  const panel = await page.locator('.instrument').boundingBox();
  const dock = await page.getByRole('navigation', { name: 'Peripheral tests' }).boundingBox();
  assert.ok(panel.x >= 0 && panel.x + panel.width <= page.viewportSize().width &&
    panel.y >= 0 && panel.y + panel.height <= dock.y, 'Answers fit above the compact dock');
  await answer(page, 'Right');
  await play(page, 'Play next');
  await answer(page, 'Left');
  const reversed = 'Channels may be reversed';
  await page.locator('.instrument').filter({ hasText: reversed }).waitFor();
  await click(page, 'End check');
  await button(page, 'End').click();
  const retest = button(page, 'Retest Speakers');
  const result = page.getByRole('listitem').filter({ has: retest }).locator('p');
  assert.ok((await result.textContent()).includes(reversed));
  await retest.click();
  await control(page, 'Check channels').waitFor();
  await button(page, 'End').click();
  assert.ok(!(await result.textContent()).includes(reversed), 'Retest clears the old comparison');
}

(async () => {
  const server = await startStaticServer();
  let browser;
  try {
    browser = await launchBrowser();
    const errors = [];
    const clips = [];
    for (const fallback of [false, true]) {
      const page = await browser.newPage({
        reducedMotion: 'reduce',
        viewport: fallback ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      });
      page.setDefaultTimeout(8000);
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', request => { if (/\.(wav|mp3)$/.test(request.url())) clips.push(request.url()); });
      await page.addInitScript(observePlayback, fallback);
      if (fallback) {
        await page.goto(server.url);
        await page.locator('.fallback-mode').waitFor();
        await verifyCompactGuide(page);
      } else {
        await page.goto(server.url + '/speaker-test/');
        await verifyRetry(page);
        await verifyKeyboard(page);
        await verifyUnsupported(page);
      }
      await page.close();
    }
    assert.deepEqual(clips, [], 'Channel checks never request a scene');
    assert.deepEqual(errors, []);
    console.log('Verified speaker checks, interruptions, guided results and compact fallback retests.');
  } finally {
    await browser?.close();
    await server.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
