const durationMs = { quiet: 3000, normal: 5000, louder: 4000 };
type Prompt = keyof typeof durationMs;
type Levels = Record<Prompt, number>;

export type MicrophoneComparison =
  | { phase: 'idle' }
  | { phase: Prompt; secondsLeft: number }
  | { phase: 'interrupted'; summary: string; advice: string }
  | (Levels & {
      phase: 'complete';
      finding: 'silent' | 'little-change' | 'rise';
      nearLimit: boolean;
      summary: string;
      advice: string;
    });

// These are cues about the sampled signal, not speech recognition or hardware limits.
const minimumRms = 0.001;
const maxGapMs = 500;

function interpret(
  levels: Levels,
  audibleMs: number,
  aboveQuietMs: number,
  nearLimit: boolean,
): MicrophoneComparison {
  const finding = audibleMs < 300
    ? 'silent'
    : aboveQuietMs >= 500 && levels.normal >= 2 * levels.quiet ? 'rise' : 'little-change';
  const observations = {
    silent: 'Little sustained input during speech prompts.',
    'little-change': 'No clear rise in the normal speech step.',
    rise: 'Level rose in the normal speech step.',
  };
  const suggestions = {
    silent: 'Check mute and the selected input, then retry.',
    'little-change': 'Reduce background noise or move closer, then retry.',
    rise: 'Keep this distance and check your calling app’s input.',
  };
  return {
    phase: 'complete',
    ...levels,
    finding,
    nearLimit,
    summary: observations[finding] + (nearLimit ? ' Repeated peaks near the limit.' : ''),
    advice: nearLimit ? 'Lower input gain or move farther away, then retry.' : suggestions[finding],
  };
}

/** One comparison. Keep only aggregate energy, durations and the last frame level. */
export class LevelComparison {
  private result: MicrophoneComparison = { phase: 'quiet', secondsLeft: durationMs.quiet / 1000 };
  private readonly levels: Levels = { quiet: 0, normal: 0, louder: 0 };
  private lastTime: number | null = null;
  private lastRms = 0;
  private elapsed = 0;
  private sampled = 0;
  private energy = 0;
  private audibleMs = 0;
  private aboveQuietMs = 0;
  private firstPeak: number | null = null;
  private nearLimit = false;

  get current(): MicrophoneComparison {
    return this.result;
  }

  interrupt(): void {
    if ('secondsLeft' in this.result) {
      this.result = {
        phase: 'interrupted',
        summary: 'Level check interrupted.',
        advice: 'Retry with the microphone on and this tab in view.',
      };
    }
  }

  sample(now: number, rms: number, peak: number): void {
    if (!('secondsLeft' in this.result)) return;
    const { phase, secondsLeft } = this.result;
    const delta = now - (this.lastTime ?? now);
    if (delta < 0 || delta > maxGapMs) return this.interrupt();

    // Weight by elapsed time so a burst of fast frames cannot dominate the result.
    // Limit the influence of an isolated sample during a slow frame.
    const weight = Math.min(delta, 100, durationMs[phase] - this.elapsed);
    this.energy += this.lastRms * this.lastRms * weight;
    this.sampled += weight;
    if (phase !== 'quiet' && this.lastRms > minimumRms) {
      this.audibleMs += weight;
      if (phase === 'normal' && this.lastRms > this.levels.quiet * 2) this.aboveQuietMs += weight;
    }
    this.lastRms = rms;
    this.lastTime = now;
    this.elapsed += delta;

    if (this.elapsed >= durationMs[phase]) {
      if (this.sampled < durationMs[phase] / 2) return this.interrupt();
      this.levels[phase] = Math.sqrt(this.energy / this.sampled);
      if (phase === 'louder') {
        this.result = interpret(this.levels, this.audibleMs, this.aboveQuietMs, this.nearLimit);
        return;
      }
      const next = phase === 'quiet' ? 'normal' : 'louder';
      this.result = { phase: next, secondsLeft: durationMs[next] / 1000 };
      this.elapsed = this.sampled = this.energy = 0;
    } else {
      const remaining = Math.ceil((durationMs[phase] - this.elapsed) / 1000);
      if (remaining !== secondsLeft) this.result = { phase, secondsLeft: remaining };
    }

    // High refresh rates can sample the same transient in several adjacent frames.
    if (peak >= 0.98) {
      this.firstPeak ??= now;
      if (now - this.firstPeak >= 100) this.nearLimit = true;
    }
  }
}
