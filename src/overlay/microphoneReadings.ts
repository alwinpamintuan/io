import type { MicrophoneComparison } from '../input/MicrophoneComparison';

export function levelReadout(result: Extract<MicrophoneComparison, { phase: 'complete' }>): string {
  return `RMS   Quiet ${result.quiet.toFixed(3)}   Normal ${result.normal.toFixed(3)}   Louder ${result.louder.toFixed(3)}`;
}
