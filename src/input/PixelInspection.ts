export const PIXEL_STEPS = [
  { mode: 'white', hint: 'Look for dark or tinted dots on white.' },
  { mode: 'black', hint: 'Look for bright or colored dots on black.' },
  { mode: 'red', hint: 'Scan the red field for dark or off-color dots.' },
  { mode: 'green', hint: 'Scan the green field for dark or off-color dots.' },
  { mode: 'blue', hint: 'Scan the blue field for dark or off-color dots.' },
] as const;

type PixelChoice = 'clear' | 'spot';
export interface PixelReading {
  readonly phase: 'idle' | 'running' | 'complete' | 'partial';
  readonly index: number;
  readonly reviewed: number;
  readonly flagged: readonly (typeof PIXEL_STEPS[number]['mode'])[];
  readonly answer: PixelChoice | null;
}

export class PixelInspection {
  private readonly answers: PixelChoice[] = [];
  private reading = this.snapshot('idle', 0);

  get current(): PixelReading { return this.reading; }

  start(): void {
    this.answers.length = 0;
    this.reading = this.snapshot('running', 0);
  }

  back(): void {
    const { phase, index } = this.reading;
    if (phase === 'running' && index > 0) this.reading = this.snapshot(phase, index - 1);
  }

  record(choice: PixelChoice): void {
    const { phase, index } = this.reading;
    if (phase !== 'running') return;
    this.answers[index] = choice;
    this.reading = index === PIXEL_STEPS.length - 1
      ? this.snapshot('complete', index)
      : this.snapshot('running', index + 1);
  }

  cancel(): void {
    if (this.reading.phase === 'running') this.reading = this.snapshot('partial', this.reading.index);
  }

  reset(): void {
    this.answers.length = 0;
    this.reading = this.snapshot('idle', 0);
  }

  private snapshot(phase: PixelReading['phase'], index: number): PixelReading {
    return {
      phase, index, reviewed: this.answers.length,
      flagged: PIXEL_STEPS.filter((_, i) => this.answers[i] === 'spot').map(step => step.mode),
      answer: this.answers[index] ?? null,
    };
  }
}
