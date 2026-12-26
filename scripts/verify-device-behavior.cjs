const assert = require('node:assert/strict');
const { startStaticServer, launchBrowser } = require('./static-browser.cjs');

(async () => {
  const server = process.env.IO_BASE_URL ? null : await startStaticServer();
  const base = process.env.IO_BASE_URL || server.url;
  const errors = [];
  let browser;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      window.deviceFixture = { pad: null, mediaCalls: 0, tracks: [], deny: false };
      Object.defineProperty(navigator, 'getGamepads', { value: () => (deviceFixture.pad ? [deviceFixture.pad] : []) });
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        value: async () => {
          deviceFixture.mediaCalls++;
          if (deviceFixture.deny) throw new DOMException('Fixture denial', 'NotAllowedError');
          const canvas = document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 480;
          canvas.getContext('2d').fillRect(0, 0, 640, 480);
          const stream = canvas.captureStream(30);
          deviceFixture.tracks.push(...stream.getTracks());
          return stream;
        },
      });
    });
    const until = async (predicate, message) => {
      const deadline = Date.now() + 5000;
      while (!(await predicate())) {
        assert.ok(Date.now() < deadline, message);
        await page.waitForTimeout(50);
      }
    };
    const text = (locator, value, exact = false) =>
      until(async () => {
        const actual = await locator.textContent();
        return exact ? actual === value : actual.includes(value);
      }, 'Expected text: ' + value);
    const enabled = (locator, expected) =>
      until(async () => (await locator.isEnabled()) === expected, 'Expected enabled: ' + expected);
    const route = async (id) => {
      await page.evaluate((id) => (location.hash = id || ''), id);
      await text(page.locator('#status'), id ? `${id} ready.` : 'Choose a device to test.', true);
    };
    const metrics = page.locator('.measurements');
    await page.goto(`${base}/#keyboard`);
    await text(page.locator('#status'), 'keyboard ready.', true);
    await page.locator('#scene').focus();
    await page.keyboard.press('a');
    await text(metrics, 'KeyA');
    await page.keyboard.press('Escape');
    assert.ok(new URL(page.url()).pathname.endsWith('/keyboard-test/'));
    await route('mouse');
    await page.locator('#scene').dispatchEvent('pointerdown', { pointerType: 'mouse', button: 0, buttons: 1 });
    await until(async () => (await metrics.getAttribute('aria-label'))?.includes('Left down'), 'Left press');
    await page.locator('#scene').dispatchEvent('pointerup', { pointerType: 'mouse', button: 0, buttons: 0 });
    await until(async () => (await metrics.getAttribute('aria-label'))?.includes('Left up'), 'Left release');
    await route('keyboard');
    await text(metrics, '2 detected');
    await page.getByRole('button', { name: 'Reset keyboard test', exact: true }).click();
    await text(metrics, '0 detected');

    await route('monitor');
    const pattern = (name) => page.locator(`.pattern-options button[data-value="${name}"]`);
    assert.equal(await pattern('white').getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Next pattern', exact: true }).click();
    assert.equal(await pattern('black').getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Monitor test pattern', exact: true }).click();
    await pattern('motion').click();
    await page.getByRole('button', { name: 'Pause motion', exact: true }).click();
    assert.equal(
      await page.getByRole('button', { name: 'Resume motion', exact: true }).getAttribute('aria-pressed'),
      'true',
    );

    await route('controller');
    await text(metrics, 'Connect a controller');
    await page.evaluate(
      () =>
        (deviceFixture.pad = {
          id: 'Fixture',
          index: 0,
          connected: true,
          mapping: 'standard',
          timestamp: 1,
          axes: [0.001, -0.003, 0, 0],
          buttons: Array.from({ length: 17 }, (_, i) => ({ value: i === 0 ? 0.42 : 0, pressed: false })),
        }),
    );
    await text(metrics, 'A0 0.001  A1 -0.003');
    await text(metrics, 'B0 0.42');
    await page.getByRole('combobox', { name: 'Controller legend style' }).click();
    await page.getByRole('option', { name: 'Xbox', exact: true }).click();
    await text(metrics, 'A0 0.001  A1 -0.003');
    await page.evaluate(() => (deviceFixture.pad.mapping = ''));
    await text(page.locator('.instrument'), 'Generic indexed mapping');
    await page.evaluate(() => (deviceFixture.pad = null));
    await text(metrics, 'Previously exposed controller disconnected', true);

    const clips = [];
    page.on('request', request => { if (/\.(wav|mp3)$/.test(request.url())) clips.push(request.url()); });
    await route('audio');
    await text(metrics, 'Tap a speaker', true);
    const idleAudio = await metrics.textContent();
    const sound = page.getByRole('combobox', { name: 'Test sound' });
    const selectSound = async (name) => {
      await sound.click();
      await page.getByRole('option', { name, exact: true }).click();
      await text(sound.locator('span'), name, true);
    };
    const stopAudio = page.getByRole('button', { name: 'Stop playback' });
    const playScene = page.getByRole('button', { name: 'Play 3D scene with headphones' });
    const loop = page.getByRole('button', { name: 'Loop playback' });
    assert.equal(await loop.getAttribute('aria-pressed'), 'false');
    await text(sound.locator('span'), 'Clockwork Bird', true);
    await enabled(stopAudio, false);
    assert.equal(clips.length, 0, 'No sample loads before playback');
    for (const [sample, button, label] of [
      ['Clockwork Bird', 'Play left channel', 'Left'],
      ['Midnight Train', 'Play right channel', 'Right'],
      ['Submarine', 'Play both channels', 'Both'],
    ]) {
      await selectSound(sample);
      await enabled(stopAudio, false);
      await page.getByRole('button', { name: button, exact: true }).click();
      await text(metrics, `${label} · Playing`, true);
      await stopAudio.click();
      await text(metrics, idleAudio, true);
    }
    await selectSound('Clockwork Bird');
    await loop.press('Space');
    assert.equal(await loop.getAttribute('aria-pressed'), 'true');
    await enabled(stopAudio, false);
    await page.getByRole('button', { name: 'Pan from left to right and back' }).click();
    await text(metrics, 'Left → Right', true);
    await text(metrics, 'Right → Left', true);
    await stopAudio.focus();
    await text(metrics, 'Left → Right', true);
    assert.ok(await stopAudio.evaluate(button => button === document.activeElement), 'Loop preserves keyboard focus');
    await stopAudio.click();
    await text(metrics, idleAudio, true);
    assert.equal(new Set(clips).size, 3, 'Three distinct samples');
    for (const [name, cue] of [
      ['Midnight Train', 'Whistle · Left'], ['Whispering Librarian', 'Whisper · Left'],
      ['Submarine', 'Sonar · Left'], ['Tiny Orchestra', 'Strings · Right'], ['FPS Arena', 'Rear left · Steps'],
    ]) {
      await selectSound(name);
      await enabled(stopAudio, false);
      await playScene.click();
      await text(metrics, cue, true);
    }
    await selectSound('Clockwork Bird');
    await enabled(stopAudio, false);
    const volume = page.getByRole('slider', { name: 'Test volume' });
    assert.equal(await volume.inputValue(), '50');
    await playScene.click();
    await text(metrics, 'Wind-up · Left', true);
    assert.equal(new Set(clips).size, 6, 'Six distinct scenes');
    await volume.press('Home');
    await text(page.locator('.instrument'), 'Muted');
    await enabled(stopAudio, true);
    await volume.press('ArrowRight');
    assert.equal(await volume.getAttribute('aria-valuetext'), '1%');
    await stopAudio.click();
    await volume.press('End');
    assert.equal(await volume.inputValue(), '100');
    await text(metrics, idleAudio, true);
    await selectSound('440 Hz');
    assert.equal(await playScene.isVisible(), false, 'Tones use channel controls only');
    await page.getByRole('button', { name: 'Play both channels' }).click();
    await text(metrics, 'Both · Playing', true);
    await page.waitForTimeout(1250);
    await text(metrics, 'Both · Playing', true);
    await loop.click();
    assert.equal(await loop.getAttribute('aria-pressed'), 'false');
    await text(metrics, idleAudio, true);

    await route('camera');
    assert.equal(await page.evaluate(() => deviceFixture.mediaCalls), 0, 'Selection does not request media');
    const start = page.getByRole('button', { name: 'Start camera', exact: true });
    await start.click();
    await enabled(start, false);
    await page.locator('.camera-preview video').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('.camera-preview video').videoWidth === 640);
    await page.getByRole('button', { name: 'Stop camera', exact: true }).click();
    await enabled(start, true);
    assert.equal(
      await page.evaluate(() => deviceFixture.tracks.every((t) => t.readyState === 'ended')),
      true,
      'Stop releases camera tracks',
    );
    await start.click();
    await enabled(start, false);
    await page.waitForFunction(() => document.querySelector('.camera-preview video').videoWidth === 640);
    await page.getByRole('link', { name: 'Return to workstation overview', exact: true }).click();
    await text(page.locator('#status'), 'Choose a device to test.', true);
    assert.equal(
      await page.evaluate(() => deviceFixture.tracks.every((t) => t.readyState === 'ended')),
      true,
      'Leaving focus releases camera tracks',
    );
    await route('microphone');
    assert.equal(await page.evaluate(() => deviceFixture.mediaCalls), 2, 'Microphone selection does not request media');
    await page.evaluate(() => (deviceFixture.deny = true));
    await page.getByRole('button', { name: 'Start microphone', exact: true }).click();
    await text(page.locator('.instrument'), 'Access was denied');
    await enabled(page.getByRole('button', { name: 'Start microphone', exact: true }), true);

    // The accessible fallback must expose usable testers, without scene inspection hooks.
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
      };
    });
    await page.goto(`${base}/`);
    await page.getByRole('button', { name: 'Test keyboard', exact: true }).click();
    await page.locator('#scene').focus();
    await page.keyboard.press('s');
    await text(metrics, 'KeyS');
    await page.getByRole('button', { name: 'Test audio', exact: true }).click();
    await page.getByRole('button', { name: 'Play left channel' }).click();
    await text(metrics, 'Left · Playing', true);
    await selectSound('880 Hz');
    await enabled(stopAudio, false);
    await page.getByRole('link', { name: 'Return to workstation overview', exact: true }).click();
    assert.equal(new URL(page.url()).pathname, new URL(base).pathname.replace(/\/$/, '') + '/');
    assert.deepEqual(errors, [], 'No browser page errors');
    console.log('Verified device controls, observations, media lifecycle, navigation, and fallback.');
  } finally {
    await browser?.close();
    await server?.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
