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
        value: async ({ audio }) => {
          deviceFixture.mediaCalls++;
          if (deviceFixture.deny) throw new DOMException('Fixture denial', 'NotAllowedError');
          if (audio) {
            // Silent local track with no connection to a physical microphone or speakers.
            const context = deviceFixture.source = new AudioContext();
            const { stream } = context.createMediaStreamDestination();
            deviceFixture.tracks.push(...stream.getTracks());
            return stream;
          }
          const canvas = document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 480;
          const context = canvas.getContext('2d');
          const stream = canvas.captureStream(30);
          const [track] = stream.getVideoTracks();
          // Canvas capture only delivers new frames when the pixels change.
          let frame = 0;
          const timer = setInterval(() => {
            if (track.readyState === 'ended') return clearInterval(timer);
            context.fillStyle = `rgb(0, 0, ${frame++ % 256})`;
            context.fillRect(0, 0, canvas.width, canvas.height);
          }, 1000 / 30);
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
    const button = name => page.getByRole('button', { name, exact: true });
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
    await button('Reset mouse test').click();
    await text(page.locator('.button-states span').first(), 'Left\n0', true);
    await button('Click test').click();
    for (let i = 0; i < 21; i++) await page.mouse.click(520, 320);
    await button('Finish').click();
    await text(metrics, '21 presses for 20 planned clicks');
    await text(metrics, 'Recent gaps');
    await button('Live input').click();
    await text(metrics, 'Wheel X');
    await button('Drag test').click();
    await button('Cancel').click();
    await text(metrics, 'Wheel X');
    await text(page.locator('.button-states span').first(), 'Left\n21', true);
    await button('Drag test').click();
    await page.mouse.move(400, 300);
    await page.mouse.down();
    await page.mouse.move(440, 300);
    await page.mouse.up();
    await text(metrics, 'Released early');
    await button('Drag test').click();
    await page.mouse.move(440, 300);
    await page.mouse.down();
    await page.mouse.move(820, 300, { steps: 5 });
    await page.mouse.up();
    await text(metrics, 'Held through 300 px');
    await button('Live input').click();
    await page.mouse.move(520, 320);
    await page.mouse.wheel(0, 210);
    await text(metrics, 'Y 210');
    await button('Results').click();
    await text(page.locator('.result-observation'), '21 presses for 20 planned clicks');
    await text(page.locator('.result-observation'), 'Held through 300 px');
    await button('Back to test').click();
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
    await text(sound.locator('span'), '440 Hz', true);
    assert.equal(await playScene.isVisible(), false);
    await enabled(stopAudio, false);
    assert.equal(clips.length, 0, 'No sample loads before playback');
    for (const [sample, button, label] of [
      ['Clockwork Bird', 'Play left channel', 'Playing on the left'],
      ['Midnight Train', 'Play right channel', 'Playing on the right'],
      ['Submarine', 'Play both channels', 'Playing on both sides'],
    ]) {
      await selectSound(sample);
      await enabled(stopAudio, false);
      await page.getByRole('button', { name: button, exact: true }).click();
      await text(metrics, label, true);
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
    await button('Headphones').click();
    await text(sound.locator('span'), 'Clockwork Bird', true);
    assert.equal(await button('Play left channel').isVisible(), false);
    await sound.click();
    assert.equal(await page.getByRole('option').count(), 6, 'Only scenes are listed for headphones');
    await page.keyboard.press('Escape');
    for (const [name, cue] of [
      ['Midnight Train', 'Whistle on the left'], ['Whispering Librarian', 'Whisper on the left'],
      ['Submarine', 'Sonar on the left'], ['Tiny Orchestra', 'Strings on the right'], ['FPS Arena', 'Steps behind you on the left'],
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
    await text(metrics, 'Wind-up on the left', true);
    assert.equal(new Set(clips).size, 6, 'Six distinct scenes');
    await volume.press('Home');
    await text(page.locator('.instrument'), 'Muted');
    await enabled(stopAudio, true);
    await volume.press('ArrowRight');
    assert.equal(await volume.getAttribute('aria-valuetext'), '1%');
    await stopAudio.click();
    await volume.press('End');
    assert.equal(await volume.inputValue(), '100');
    await button('Channels').click();
    assert.equal(await volume.inputValue(), '100');
    assert.equal(await loop.getAttribute('aria-pressed'), 'true');
    await text(metrics, idleAudio, true);
    await selectSound('440 Hz');
    assert.equal(await playScene.isVisible(), false, 'Tones use channel controls only');
    await page.getByRole('button', { name: 'Play both channels' }).click();
    await text(metrics, 'Playing on both sides', true);
    await page.waitForTimeout(1250);
    await text(metrics, 'Playing on both sides', true);
    await loop.click();
    assert.equal(await loop.getAttribute('aria-pressed'), 'false');
    await text(metrics, idleAudio, true);

    await page.getByRole('link', { name: 'Return to workstation overview', exact: true }).click();
    await button('Start guided check').click();
    await button('Test webcam').click();
    const privacy = page.getByText('Preview stays on this device');
    const start = button('Start camera');
    const checkMotion = button('Check motion');
    const previewReady = async () => {
      await page.locator('.camera-preview video').waitFor({ state: 'visible' });
      await page.waitForFunction(() => document.querySelector('.camera-preview video')?.videoWidth === 640);
      const request = page.getByRole('button', { name: /^(Start|Retry) camera$/, disabled: false });
      assert.equal(await request.count(), 0, 'A live preview prevents duplicate requests');
    };
    const previewFits = () => page.waitForFunction(() => {
      const bounds = selector => document.querySelector(selector).getBoundingClientRect();
      const preview = bounds('.camera-preview');
      return preview.left >= 0 && preview.right <= innerWidth &&
        preview.top >= bounds('.view-header').bottom && preview.bottom <= bounds('.instrument').top;
    });
    await privacy.waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => deviceFixture.mediaCalls), 0, 'Selection does not request media');
    await page.evaluate(() => (deviceFixture.deny = true));
    await start.click();
    await page.locator('.preview-status').filter({ hasText: 'Camera access blocked' }).waitFor();
    await page.evaluate(() => (deviceFixture.deny = false));
    await button('Retry camera').click();
    await previewReady();
    await checkMotion.click();
    await button('Cancel check').click();
    const began = Date.now();
    await checkMotion.click();
    await button('Cancel check').waitFor();
    await checkMotion.waitFor({ timeout: 10000 });
    assert.ok(Date.now() - began >= 4900, 'Motion check samples for five seconds');
    await text(metrics, 'fps observed');
    await page.setViewportSize({ width: 667, height: 375 });
    await previewFits();
    await page.setViewportSize({ width: 1440, height: 900 });
    await text(metrics, 'Longest gap');
    await button('Stop camera').click();
    await enabled(start, true);
    await text(metrics, 'Longest gap');
    assert.equal(
      await page.evaluate(() => deviceFixture.tracks.every((t) => t.readyState === 'ended')),
      true,
      'Stop releases camera tracks',
    );
    await button('End').click();
    await text(page.locator('.check-summary'), 'fps observed');
    await button('Retest Webcam').click();
    await start.click();
    await previewReady();
    assert.doesNotMatch(await metrics.textContent(), /Longest gap/);
    await checkMotion.click();
    await button('Cancel check').waitFor();
    await page.getByRole('link', { name: 'Return to workstation overview', exact: true }).click();
    await text(page.locator('#status'), 'Choose a device to test.', true);
    assert.equal(
      await page.evaluate(() => deviceFixture.tracks.every((t) => t.readyState === 'ended')),
      true,
      'Leaving focus releases camera tracks',
    );
    await button('Done').click();
    await route('camera');
    await privacy.waitFor({ state: 'visible' });
    assert.doesNotMatch(await metrics.textContent(), /Longest gap/);
    assert.equal(await button('Cancel check').isVisible(), false);
    await route('microphone');
    assert.equal(await page.evaluate(() => deviceFixture.mediaCalls), 3, 'Re-entry and microphone selection do not request media');
    await page.evaluate(() => (deviceFixture.deny = true));
    await page.getByRole('button', { name: 'Start microphone', exact: true }).click();
    await text(page.locator('.instrument'), 'Access was denied');
    await enabled(page.getByRole('button', { name: 'Start microphone', exact: true }), true);

    await button('Results').click();
    await text(page.locator('.result-advice'), 'Access was denied');
    await button('Back to test').click();
    await page.evaluate(() => (deviceFixture.deny = false));

    const muteSource = muted => page.evaluate(muted => {
      const track = deviceFixture.tracks.at(-1);
      Object.defineProperty(track, 'muted', { configurable: true, value: muted });
      track.dispatchEvent(new Event(muted ? 'mute' : 'unmute'));
    }, muted);
    for (const device of ['microphone', 'camera']) {
      await route(device);
      await button('Start ' + device).click();
      if (device === 'camera') await previewReady();
      else await text(metrics, 'Speak to watch');
      const check = device === 'camera' ? checkMotion : button('Check levels');
      await check.click();
      await muteSource(true);
      await text(metrics, 'paused');
      assert.ok(!await button('Cancel check').isVisible());
      await muteSource(false);
      await text(metrics, 'check interrupted');
      await (device === 'camera' ? checkMotion : button('Retry')).click();
      await button('Cancel check').waitFor();
      await button('Results').click();
      assert.ok(await page.evaluate(() => deviceFixture.tracks.every(track => track.readyState === 'ended')),
        'Review releases live ' + device + ' tracks');
      await text(page.locator('.result-notice'), 'is off');
      await button('Back to test').click();
      await enabled(button('Start ' + device), true);
      if (device === 'microphone') await page.evaluate(() => deviceFixture.source.close());

      await button('Start ' + device).click();
      await check.waitFor();
      const beforeHide = await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
        const released = deviceFixture.tracks.every(track => track.readyState === 'ended');
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
        return { released, requests: deviceFixture.mediaCalls };
      });
      assert.ok(beforeHide.released, 'Backgrounding releases ' + device);
      await enabled(button('Start ' + device), true);
      assert.equal(await page.evaluate(() => deviceFixture.mediaCalls), beforeHide.requests, 'Returning requires a fresh Start');
      if (device === 'microphone') await page.evaluate(() => deviceFixture.source.close());
    }
    assert.equal(await page.evaluate(() => deviceFixture.mediaCalls), 8, 'Review never restarts capture');

    // The accessible fallback must expose usable testers, without scene inspection hooks.
    await page.addInitScript(() => {
      delete HTMLVideoElement.prototype.requestVideoFrameCallback;
      delete HTMLVideoElement.prototype.cancelVideoFrameCallback;
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
      };
    });
    await page.goto(`${base}/`);
    await button('Start guided check').click();
    await button('Test microphone').click();
    await button('Start microphone').click();
    await button('Check levels').click();
    await text(metrics, 'Stay quiet');
    await button('Cancel check').click();
    await text(metrics, 'Speak to watch');
    await button('Check levels').click();
    await button('Stop microphone').click();
    await text(metrics, 'Level check interrupted');
    await page.evaluate(() => deviceFixture.source.close());
    await button('Start microphone').click();
    await button('Check levels').click();
    await text(metrics, 'Speak normally');
    await metrics.filter({ hasText: 'Speak a little louder' }).waitFor({ timeout: 8000 });
    await metrics.filter({ hasText: 'Little sustained input during speech prompts' }).waitFor({ timeout: 8000 });
    await button('Stop microphone').click();
    await text(metrics, 'Quiet 0.000');
    assert.ok(await page.evaluate(() => deviceFixture.tracks.every(t => t.readyState === 'ended')));
    await page.evaluate(() => deviceFixture.source.close());
    await button('End').click();
    await text(page.locator('.check-summary'), 'Little sustained input during speech prompts');
    await button('Done').click();
    await page.getByRole('button', { name: 'Test keyboard', exact: true }).click();
    await page.locator('#scene').focus();
    await page.keyboard.press('s');
    await text(metrics, 'KeyS');
    await page.getByRole('button', { name: 'Test speakers', exact: true }).click();
    await page.getByRole('button', { name: 'Play left channel' }).click();
    await text(metrics, 'Playing on the left', true);
    await selectSound('880 Hz');
    await enabled(stopAudio, false);
    await page.getByRole('link', { name: 'Return to workstation overview', exact: true }).click();
    assert.equal(new URL(page.url()).pathname, new URL(base).pathname.replace(/\/$/, '') + '/');

    await page.setViewportSize({ width: 390, height: 844 });
    await button('Test webcam').click();
    await start.click();
    await previewReady();
    await page.getByText('Frame timing is unavailable').waitFor();
    assert.equal(await checkMotion.isVisible(), false);
    await previewFits();
    await button('Stop camera').click();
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
