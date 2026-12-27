import type { DeviceReport } from './deviceReport';
import { DEVICE_IDS, type DeviceId } from '../app/devices';

export interface GuidedEvidence {
  begin(): void;
  retest(id: DeviceId): void;
  read(id: DeviceId): DeviceReport;
  end(): void;
}

export type Decision = 'Checked' | 'Problem' | 'Skipped';

/** Only an explicit user choice completes a step. Observations never imply a decision. */
export class GuidedSession {
  private readonly decisions = new Map<DeviceId, Decision>();
  private phase: 'idle' | 'checking' | 'retesting' | 'summary' = 'idle';

  constructor(private readonly evidence: GuidedEvidence) {}

  get running(): boolean {
    return this.phase === 'checking' || this.retesting;
  }

  get retesting(): boolean {
    return this.phase === 'retesting';
  }

  get progress(): string {
    return this.retesting ? 'Retest' : `${this.decisions.size} / ${DEVICE_IDS.length} steps`;
  }

  begin(): DeviceId {
    this.decisions.clear();
    this.evidence.begin();
    this.phase = 'checking';
    return DEVICE_IDS[0]!;
  }

  record(id: DeviceId, decision: Decision): DeviceId | undefined {
    this.decisions.set(id, decision);
    if (this.retesting) return;
    return DEVICE_IDS.find((device) => !this.decisions.has(device));
  }

  review() {
    this.phase = 'summary';
    return DEVICE_IDS.map((id) => ({
      id,
      decision: this.decisions.get(id) ?? 'Unreviewed',
      ...this.evidence.read(id),
    }));
  }

  retest(id: DeviceId): void {
    this.decisions.delete(id);
    this.evidence.retest(id);
    this.phase = 'retesting';
  }

  end(): void {
    if (this.phase === 'idle') return;
    this.phase = 'idle';
    this.decisions.clear();
    this.evidence.end();
  }
}
