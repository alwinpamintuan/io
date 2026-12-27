import type { MonitorMode, MonitorSnapshot } from '../input/MonitorAdapter';
import { PIXEL_STEPS, type PixelReading } from '../input/PixelInspection';

const hints: Partial<Record<MonitorMode, string>> = {
  gray: 'Compare brightness at the center and corners.',
  gradient: 'Look for abrupt bands in the transition from black to white.',
  'near-black': 'Look for distinct steps between the darkest shades.',
  'near-white': 'Look for distinct steps between the lightest shades.',
  'color-ramps': 'Check each row for abrupt changes in shading.',
  grid: 'Check that the circle looks round and the lines look straight.',
  checkerboard: 'Look for uneven squares. Zoom and display scaling can affect the pattern.',
  'horizontal-lines': 'Check the spacing between rows. Zoom and scaling can change fine lines.',
  'vertical-lines': 'Check the spacing between columns. Zoom and scaling can change fine lines.',
  motion: 'Follow the moving bar and look for trails. Use Space on the test surface to pause.',
};

export function pixelSummary(pixels: PixelReading): string {
  const status = pixels.phase === 'complete' ? 'Pixel check' : 'Partial pixel check';
  const count = `${pixels.reviewed}/${PIXEL_STEPS.length} reviewed`;
  const spots = pixels.flagged.length ? 'You flagged ' + pixels.flagged.join(', ') : 'No spots marked';
  return `${status}   ${count}.\n${spots}`;
}

export function repaintLabel(value: NonNullable<MonitorSnapshot['repaint']>): string {
  return `Browser repaint ≈ ${value.hz} Hz   Median ${value.ms} ms`;
}

export function monitorReading({ mode, pixels, repaint }: MonitorSnapshot, expanded: boolean, canFullscreen: boolean) {
  const preview = 'Fullscreen unavailable. Only the preview area can be inspected.';
  if (pixels.phase === 'running') {
    const step = PIXEL_STEPS[pixels.index]!;
    const prior = pixels.answer === null ? '' : pixels.answer === 'spot' ? '   Spot seen' : '   Clear';
    return {
      text: `${pixels.index + 1}/${PIXEL_STEPS.length}   ${step.mode.toUpperCase()}${prior}\n${step.hint}`,
      hint: expanded ? 'Hide controls for a clear view. Move, tap or press a key to bring them back.'
        : canFullscreen ? 'Only the preview area is visible. Use fullscreen to inspect the entire display.' : preview,
    };
  }
  if (pixels.phase !== 'idle') {
    return {
      text: pixelSummary(pixels),
      hint: pixels.flagged.length ? 'Clean the screen and recheck the same spots on the flagged colors.'
        : 'These results reflect your visual inspection.',
    };
  }
  if (mode === 'timing') {
    const text = repaint
      ? `${repaintLabel(repaint)}\n${repaint.slowFrames}/${repaint.samples} long intervals   Longest ${repaint.longestMs.toFixed(1)} ms`
      : 'Sampling browser repaints…';
    return { text, hint: 'Browser timing can differ from the display setting. Long intervals take at least 1.5× the median.' };
  }
  const step = PIXEL_STEPS.find(s => s.mode === mode);
  const detail = hints[mode] ?? step?.hint ?? '';
  return {
    text: mode.replaceAll('-', ' ').toUpperCase() + '\n' + detail,
    hint: expanded ? 'Move, tap or press a key to reveal controls.'
      : canFullscreen ? 'Select Check pixels to inspect five solid colors in fullscreen.' : preview,
  };
}
