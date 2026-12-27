import type { CameraSnapshot } from '../input/CameraAdapter';
import type { PreviewReading } from '../input/PreviewTiming';
import type { CaptureState } from '../input/MediaCapture';

export const previewStatus: Record<CaptureState, string> = {
  idle: 'Camera off',
  requesting: 'Opening camera…',
  live: '',
  'permission-denied': 'Camera access blocked',
  'device-unavailable': 'Camera unavailable',
  'device-disconnected': 'Camera disconnected',
  'secure-context-required': 'Secure connection required',
  unsupported: 'Camera access unsupported',
  unknown: 'Preview could not start',
};

export function reportedSettings(settings: MediaTrackSettings | null): string {
  if (!settings) return '';
  const { width, height, frameRate } = settings;
  return [
    width && height ? `${width} × ${height}` : '',
    frameRate ? `${Number(frameRate.toFixed(1))} fps reported` : '',
  ].filter(Boolean).join('   ');
}

export function motionSummary(result: Extract<PreviewReading, { phase: 'complete' }>): string {
  if (result.fps === null || result.longestGapMs === null) return 'No preview frames observed in 5 s';
  return `${result.fps.toFixed(1)} fps observed. Longest gap ${Math.round(result.longestGapMs)} ms`;
}

/** Only a text observation leaves the preview. Never retain the stream or source label. */
export function cameraObservation(
  { state, video }: CameraSnapshot, result: PreviewReading, timingSupported: boolean,
): string | undefined {
  if (state === 'requesting') return;
  if (state !== 'idle' && state !== 'live') return previewStatus[state] + '.';
  if (result.phase === 'complete') return motionSummary(result);
  if (result.phase === 'interrupted') return 'Motion check interrupted.';
  if (state !== 'live') return;
  if (result.phase === 'running') return 'Preview started. Motion check unfinished.';
  const size = video?.videoWidth && video.videoHeight ? ` at ${video.videoWidth} × ${video.videoHeight}` : '';
  return 'Preview started' + size + (timingSupported ? '.' : '. Frame timing unavailable.');
}
