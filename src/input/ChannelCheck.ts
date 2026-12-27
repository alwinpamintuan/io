import type { ReferenceResult } from './AudioAdapter';

export type Heard = 'left' | 'right' | 'both' | 'neither';
export interface ChannelReading {
  readonly phase: 'idle' | 'playing' | 'answer' | 'next' | 'complete' | 'interrupted' | 'muted' | 'error';
  readonly step: 1 | 2;
  readonly answers: readonly Heard[];
  readonly outcome: 'matched' | 'reversed' | 'both' | 'silent' | 'inconsistent' | null;
}

const idle: ChannelReading = { phase: 'idle', step: 1, answers: [], outcome: null };

function compare(first: Heard, second: Heard): ChannelReading['outcome'] {
  if (first === 'left' && second === 'right') return 'matched';
  if (first === 'right' && second === 'left') return 'reversed';
  if (first === 'both' && second === 'both') return 'both';
  if (first === 'neither' && second === 'neither') return 'silent';
  return 'inconsistent';
}

export class ChannelCheck {
  private reading = idle;

  constructor(
    private readonly play: (side: 'left' | 'right') => Promise<ReferenceResult>,
    private readonly stop: () => void,
    private readonly changed: () => void,
  ) {}

  get current(): ChannelReading { return this.reading; }

  async start(): Promise<void> {
    if (this.reading.phase === 'idle' || this.reading.phase === 'complete') return this.listen(idle);
  }

  async replay(): Promise<void> {
    const { phase } = this.reading;
    if (phase === 'answer' || phase === 'muted' || phase === 'interrupted' || phase === 'error') {
      return this.listen(this.reading);
    }
  }

  async next(): Promise<void> {
    if (this.reading.phase === 'next') return this.listen({ ...this.reading, step: 2 });
  }

  answer(heard: Heard): void {
    if (this.reading.phase !== 'answer') return;
    const [first] = this.reading.answers;
    this.update(first === undefined
      ? { ...this.reading, phase: 'next', answers: [heard] }
      : { ...this.reading, phase: 'complete', answers: [first, heard], outcome: compare(first, heard) });
  }

  interrupt(): void {
    if (this.reading.phase === 'playing') this.update({ ...this.reading, phase: 'interrupted' }, true);
  }

  cancel(): void {
    if (this.reading.phase !== 'idle') this.update(idle, this.reading.phase === 'playing');
  }

  private async listen(previous: ChannelReading): Promise<void> {
    const playing: ChannelReading = { ...previous, phase: 'playing' };
    this.update(playing);
    if (this.reading !== playing) return;
    let result: ReferenceResult;
    try {
      result = await this.play(playing.step === 1 ? 'left' : 'right');
    } catch {
      result = 'error';
    }
    if (this.reading !== playing) return;
    const phase = result === 'finished' ? 'answer' : result === 'stopped' ? 'interrupted' : result;
    this.update({ ...playing, phase });
  }

  private update(reading: ChannelReading, stop = false): void {
    this.reading = reading;
    if (stop) this.stop();
    this.changed();
  }
}
