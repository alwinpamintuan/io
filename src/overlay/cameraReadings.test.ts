import { expect, it } from 'vitest';
import type { CameraSnapshot } from '../input/CameraAdapter';
import { cameraObservation, motionSummary, reportedSettings } from './cameraReadings';

const live: CameraSnapshot = {
  state: 'live',
  video: { videoWidth: 640, videoHeight: 480 } as HTMLVideoElement,
  settings: { width: 640, height: 480, frameRate: 29.97, deviceId: 'private-id' },
};

it('separates the reported rate from preview timing and shares the measured summary', () => {
  const result = { phase: 'complete', frames: 85, fps: 17, longestGapMs: 210.7 } as const;
  expect(reportedSettings(live.settings)).toBe('640 × 480   30 fps reported');
  expect(motionSummary(result)).toBe('17.0 fps observed. Longest gap 211 ms');
  expect(cameraObservation(live, result, true)).toBe(motionSummary(result));
  expect(cameraObservation({ state: 'idle', settings: null, video: null }, result, true)).toBe(motionSummary(result));
});

it('distinguishes no observed frames from an unavailable or unfinished check', () => {
  const empty = { phase: 'complete', frames: 0, fps: null, longestGapMs: null } as const;
  expect(cameraObservation(live, empty, true)).toBe('No preview frames observed in 5 s');
  expect(cameraObservation(live, { phase: 'idle' }, false)).toContain('Frame timing unavailable');
  expect(cameraObservation(live, { phase: 'running', secondsLeft: 2 }, true)).toContain('unfinished');
  expect(cameraObservation(live, { phase: 'interrupted' }, true)).toContain('interrupted');
  expect(cameraObservation({ ...live, state: 'device-disconnected', video: null }, empty, true))
    .toMatch(/^Camera disconnected/);
});
