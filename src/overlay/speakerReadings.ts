import type { ChannelReading } from '../input/ChannelCheck';

const results = {
  matched: ['Channels matched', 'Try Pan to check movement.'],
  reversed: ['Channels may be reversed', 'Check headphone orientation or speaker wiring, then retry.'],
  both: ['Both tones heard on both sides', 'Check for mono audio or a shared output, then retry.'],
  silent: ['Neither tone heard', 'Check the selected output and system mute. Start at low volume.'],
  inconsistent: ['Channels didn’t match', 'Check output balance and connections. Try each side separately.'],
} as const;

function comparison({ answers }: ChannelReading): string {
  return `You heard ${answers[0]} for the left tone and ${answers[1]} for the right tone`;
}

export function channelSummary(reading: ChannelReading): string {
  if (!reading.outcome) return `Channel check unfinished. ${reading.answers.length}/2 answered.`;
  return results[reading.outcome][0] + '. ' + comparison(reading) + '.';
}

export function channelAdvice(outcome: NonNullable<ChannelReading['outcome']>): string {
  return results[outcome][1];
}

export function channelReadout(reading: ChannelReading, volume: number): [string, string] {
  const tone = `tone ${reading.step} of 2`;
  switch (reading.phase) {
    case 'playing': return [`Playing ${tone}`, 'Listen for a short tone.'];
    case 'answer': return [`Where did you hear ${tone}?`, 'Choose Neither if you heard nothing.'];
    case 'next': return ['1 of 2 answered', 'Play the next tone when you’re ready.'];
    case 'interrupted': return [`Stopped during ${tone}`, 'Replay the full tone before answering.'];
    case 'muted': return volume === 0
      ? [`Muted for ${tone}`, 'Raise the test volume, then replay the tone.']
      : [`Ready for ${tone}`, 'Replay the full tone before answering.'];
    case 'error': return [`Playback unavailable for ${tone}`, 'Check that your browser allows audio, then try Replay.'];
    case 'complete': {
      const [title, hint] = results[reading.outcome!];
      return [title, comparison(reading) + '. ' + hint];
    }
    case 'idle': return ['', ''];
  }
}
