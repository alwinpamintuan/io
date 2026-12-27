import { afterEach, expect, it, vi } from 'vitest';
import { MicrophoneAdapter } from './MicrophoneAdapter';

afterEach(() => vi.unstubAllGlobals());

function setup() {
  const track = Object.assign(new EventTarget(), { muted: false, stop: vi.fn(), getSettings: vi.fn(() => ({ sampleRate: 48000 })) });
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const analyser = { fftSize: 0, disconnect: vi.fn(), getFloatTimeDomainData: (data: Float32Array) => data.fill(0.5) };
  const source = { connect: vi.fn(), disconnect: vi.fn() };
  const context = {
    state: 'running',
    onstatechange: null as (() => void) | null,
    resume: async () => {},
    close: vi.fn().mockResolvedValue(undefined),
    createMediaStreamSource: () => source,
    createAnalyser: () => analyser,
    destination: {},
  };
  const AudioContext = function () { return context; };
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  const media = Object.assign(new EventTarget(), {
    getUserMedia,
    enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'virtual', label: 'Virtual input' }],
  });
  vi.stubGlobal('window', { isSecureContext: true, AudioContext, navigator: { mediaDevices: media } });
  vi.stubGlobal('AudioContext', AudioContext);
  vi.stubGlobal('navigator', { mediaDevices: media });
  const microphone = new MicrophoneAdapter();
  microphone.enter();
  return { microphone, getUserMedia, track, source, analyser, context };
}

it('discards muted samples and resumes metering without a new permission request or track settings', async () => {
  const { microphone, track, getUserMedia } = setup();
  Reflect.deleteProperty(track, 'getSettings');
  await microphone.start();
  microphone.startComparison();
  microphone.poll(0);
  expect(microphone.snapshot()).toMatchObject({ amplitude: 0.5, settings: null });
  track.muted = true;
  track.dispatchEvent(new Event('mute'));
  expect(microphone.sampling).toBe(false);
  microphone.startComparison();
  expect(microphone.comparison.phase).toBe('interrupted');
  expect(microphone.snapshot().amplitude).toBe(0);
  microphone.poll(20);
  expect(microphone.snapshot().waveform.every(value => value === 0)).toBe(true);
  track.muted = false;
  track.dispatchEvent(new Event('unmute'));
  expect(microphone.sampling).toBe(true);
  microphone.poll(40);
  expect(microphone.snapshot().amplitude).toBe(0.5);
  expect(getUserMedia).toHaveBeenCalledOnce();
  microphone.exit();
});

it('keeps idle selection permission-free, observes digital RMS without monitoring, and closes an ended source', async () => {
  const { microphone, getUserMedia, track, source, analyser, context } = setup();
  await microphone.select('virtual');
  microphone.startComparison();
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(microphone.comparison.phase).toBe('idle');
  expect(microphone.snapshot().state).toBe('idle');

  await microphone.start();
  microphone.poll(0);
  expect(microphone.snapshot().amplitude).toBe(0.5);
  expect(microphone.snapshot().settings).toEqual({ sampleRate: 48000 });
  expect(track.getSettings).toHaveBeenCalledOnce();
  expect(getUserMedia).toHaveBeenCalledWith({
    audio: { deviceId: { exact: 'virtual' }, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    video: false,
  });
  expect(source.connect).toHaveBeenCalledExactlyOnceWith(analyser);
  expect(source.connect).not.toHaveBeenCalledWith(context.destination);
  microphone.startComparison();
  track.dispatchEvent(new Event('ended'));
  expect(microphone.comparison.phase).toBe('idle');
  expect(microphone.snapshot().amplitude).toBe(0);
  expect(microphone.snapshot().settings).toBeNull();
  expect(context.close).toHaveBeenCalled();
  microphone.exit();
});

it('can cancel and repeat without reopening the microphone and interrupts incomplete runs on Stop', async () => {
  const { microphone, getUserMedia, track } = setup();
  await microphone.start();
  microphone.startComparison();
  microphone.poll(20);
  microphone.cancelComparison();
  expect(microphone.comparison.phase).toBe('idle');
  expect(microphone.snapshot().state).toBe('live');
  microphone.startComparison();
  expect(microphone.comparison).toEqual({ phase: 'quiet', secondsLeft: 3 });
  expect(getUserMedia).toHaveBeenCalledOnce();
  microphone.stop();
  expect(microphone.comparison.phase).toBe('interrupted');
  expect(track.stop).toHaveBeenCalledOnce();
  await microphone.start();
  expect(microphone.comparison.phase).toBe('idle');
  microphone.exit();
});

it('does not count a frozen analyser frame when the audio context is suspended', async () => {
  const { microphone, context } = setup();
  await microphone.start();
  microphone.startComparison();
  microphone.poll(0);
  expect(microphone.snapshot().amplitude).toBe(0.5);
  context.state = 'suspended';
  context.onstatechange?.();
  expect(microphone.comparison.phase).toBe('interrupted');
  expect(microphone.sampling).toBe(false);
  expect(microphone.snapshot().amplitude).toBe(0);
  const wake = vi.fn();
  microphone.subscribe(wake);
  context.state = 'running';
  context.onstatechange?.();
  expect(wake).toHaveBeenCalledOnce();
  expect(microphone.sampling).toBe(true);
  microphone.exit();
  expect(context.onstatechange).toBeNull();
});

it.each(['select', 'restart', 'exit'])('keeps a completed comparison after Stop until %s', async (action) => {
  const { microphone, analyser } = setup();
  analyser.getFloatTimeDomainData = (data) => data.fill(-1);
  await microphone.start();
  microphone.startComparison();
  for (let now = 0; now <= 12000; now += 50) microphone.poll(now);
  microphone.stop();
  expect(microphone.comparison).toMatchObject({ phase: 'complete', nearLimit: true, normal: 1 });
  expect(microphone.snapshot().waveform.every(value => value === 0)).toBe(true);
  if (action === 'select') await microphone.select('virtual');
  if (action === 'restart') await microphone.start();
  if (action === 'exit') microphone.exit();
  expect(microphone.comparison.phase).toBe('idle');
  if (action !== 'exit') microphone.exit();
});
