import { afterEach, expect, it, vi } from 'vitest';
import { CameraAdapter } from './CameraAdapter';

afterEach(() => vi.unstubAllGlobals());

function setup() {
  const video = {
    srcObject: null as unknown,
    pause: vi.fn(),
    play: vi.fn(async () => {}),
    paused: false,
    onpause: null as (() => void) | null,
    onplaying: null as (() => void) | null,
    onresize: null as (() => void) | null,
    requestVideoFrameCallback: vi.fn(() => 42),
    cancelVideoFrameCallback: vi.fn(),
  };
  const tracks = [1280, 480].map(width => Object.assign(new EventTarget(), {
    muted: false,
    stop: vi.fn(),
    getSettings: () => ({ width, height: width === 1280 ? 720 : 640 }),
  }));
  const streams = tracks.map(track => ({ getTracks: () => [track], getVideoTracks: () => [track] }));
  const getUserMedia = vi.fn().mockResolvedValueOnce(streams[0]).mockResolvedValueOnce(streams[1]);
  const mediaDevices = Object.assign(new EventTarget(), { getUserMedia, enumerateDevices: async () => [] });
  vi.stubGlobal('window', { isSecureContext: true, navigator: { mediaDevices } });
  vi.stubGlobal('navigator', { mediaDevices });
  vi.stubGlobal('document', { createElement: () => video });
  const camera = new CameraAdapter();
  camera.enter();
  return { camera, video, tracks, streams, getUserMedia };
}

it('interrupts a muted preview and accepts a new check after recovery without track settings', async () => {
  const { camera, tracks, video } = setup();
  const track = tracks[0]!;
  Reflect.deleteProperty(track, 'getSettings');
  await camera.start();
  expect(camera.snapshot()).toEqual({ state: 'live', video, settings: null });
  camera.startCheck(0);
  track.muted = true;
  track.dispatchEvent(new Event('mute'));
  expect(camera.ready).toBe(false);
  expect(camera.comparison.phase).toBe('interrupted');
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledOnce();
  track.muted = false;
  track.dispatchEvent(new Event('unmute'));
  expect(camera.ready).toBe(true);
  camera.startCheck(50);
  expect(camera.comparison.phase).toBe('running');
  camera.exit();
});

it('updates controls on playback pause and recovery even when the track stays live and polling sleeps', async () => {
  const { camera, video, getUserMedia } = setup();
  await camera.start();
  const notify = vi.fn(() => camera.ready);
  camera.subscribe(notify);
  video.paused = true;
  video.onpause?.();
  video.paused = false;
  video.onplaying?.();
  expect(notify.mock.results.map(result => result.value)).toEqual([false, true]);

  camera.startCheck(0);
  video.paused = true;
  video.onpause?.();
  video.paused = false;
  video.onplaying?.();
  expect(camera.comparison.phase).toBe('interrupted');
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledOnce();
  expect(getUserMedia).toHaveBeenCalledOnce();
  camera.exit();
  notify.mockClear();
  video.onpause?.();
  video.onplaying?.();
  expect(notify).not.toHaveBeenCalled();
});

it('refreshes a rotated preview without a new stream and ignores late resize events', async () => {
  const { camera, video, tracks, getUserMedia } = setup();
  await camera.start();
  const notify = vi.fn();
  camera.subscribe(notify);
  tracks[0]!.getSettings = () => ({ width: 720, height: 1280 });
  video.onresize?.();
  expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ settings: { width: 720, height: 1280 } }));
  expect(getUserMedia).toHaveBeenCalledOnce();
  camera.stop();
  notify.mockClear();
  video.onresize?.();
  expect(notify).not.toHaveBeenCalled();
});

it('releases a camera that has already ended when access resolves', async () => {
  const { camera, tracks, video } = setup();
  Object.assign(tracks[0]!, { readyState: 'ended' });
  await camera.start();
  expect(camera.snapshot().state).toBe('device-disconnected');
  expect(video.play).not.toHaveBeenCalled();
  expect(tracks[0]!.stop).toHaveBeenCalledOnce();
  camera.exit();
});

it('stops an old source during selection and ignores delayed playback after Stop', async () => {
  const { camera, video, tracks, getUserMedia } = setup();
  let playReady!: () => void;
  video.play.mockImplementation(() => new Promise<void>(yes => { playReady = yes; }));
  await camera.select('wide');
  expect(getUserMedia).not.toHaveBeenCalled();
  const first = camera.start();
  await vi.waitFor(() => expect(video.play).toHaveBeenCalledTimes(1));
  const oldReady = playReady;
  expect(camera.snapshot()).toEqual({ state: 'requesting', video: null, settings: null });
  camera.startCheck(0);
  expect(video.requestVideoFrameCallback).not.toHaveBeenCalled();

  const second = camera.select('portrait');
  await vi.waitFor(() => expect(video.play).toHaveBeenCalledTimes(2));
  expect(tracks[0]!.stop).toHaveBeenCalled();
  expect(getUserMedia).toHaveBeenLastCalledWith({ video: { deviceId: { exact: 'portrait' } }, audio: false });
  camera.stop();
  oldReady();
  playReady();
  await Promise.all([first, second]);
  expect(camera.snapshot()).toEqual({ state: 'idle', video: null, settings: null });
  expect(tracks[1]!.stop).toHaveBeenCalled();
  camera.exit();
});

it('ignores a stale playback failure and releases the current source on playback failure', async () => {
  const { camera, video, tracks, streams, getUserMedia } = setup();
  let rejectPlay!: () => void;
  video.play.mockImplementationOnce(() => new Promise<void>((_, reject) => { rejectPlay = reject; }));
  const first = camera.start();
  await vi.waitFor(() => expect(video.play).toHaveBeenCalledOnce());
  await camera.select('portrait');
  rejectPlay();
  await first;
  expect(camera.ready).toBe(true);
  expect(video.srcObject).toBe(streams[1]);
  expect(camera.snapshot().settings?.width).toBe(480);

  getUserMedia.mockResolvedValueOnce(streams[0]);
  video.play.mockRejectedValueOnce(new Error());
  const notify = vi.fn();
  camera.subscribe(notify);
  await camera.start();
  expect(notify).toHaveBeenLastCalledWith({ state: 'unknown', video: null, settings: null });
  expect(tracks[0]!.stop).toHaveBeenCalledTimes(2);
  expect(video.srcObject).toBeNull();
  camera.exit();
});

it('publishes countdown changes and completion, preserving only the reading after Stop', async () => {
  const { camera, video } = setup();
  await camera.start();
  expect(camera.timingSupported).toBe(true);
  const notify = vi.fn(() => camera.comparison.phase);
  camera.subscribe(notify);
  camera.startCheck(0);
  camera.startCheck(10);
  for (let now = 50; now <= 5000; now += 50) camera.poll(now);
  expect(notify.mock.results.map(result => result.value)).toEqual([
    'running', 'running', 'running', 'running', 'running', 'complete',
  ]);
  expect(video.requestVideoFrameCallback).toHaveBeenCalledOnce();
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(42);
  camera.stop();
  expect(camera.comparison.phase).toBe('complete');
  expect(video.srcObject).toBeNull();
  expect(camera.ready).toBe(false);
  await camera.select('portrait');
  expect(camera.comparison.phase).toBe('idle');
  camera.exit();
});

it('interrupts on disconnect, resets on retry, and cancels callbacks on exit', async () => {
  const { camera, video, tracks } = setup();
  await camera.start();
  camera.startCheck(0);
  const notify = vi.fn();
  camera.subscribe(() => notify(camera.comparison.phase, camera.snapshot().state));
  tracks[0]!.dispatchEvent(new Event('ended'));
  expect(notify).toHaveBeenLastCalledWith('interrupted', 'device-disconnected');
  expect(video.srcObject).toBeNull();
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledOnce();
  await camera.start();
  expect(camera.comparison.phase).toBe('idle');
  camera.startCheck(100);
  camera.exit();
  expect(camera.comparison.phase).toBe('idle');
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledTimes(2);
  expect(tracks[1]!.stop).toHaveBeenCalledOnce();
});
