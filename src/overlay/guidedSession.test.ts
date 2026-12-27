import { describe, expect, it, vi } from 'vitest';
import { DEVICE_IDS, type DeviceId } from '../app/devices';
import { GuidedSession } from './guidedSession';

function setup() {
  const observations = new Map<DeviceId, string>();
  const evidence = {
    begin: vi.fn(() => observations.clear()),
    read: (id: DeviceId) => ({ observation: observations.get(id) ?? 'No observation', advice: 'Retry' }),
    retest: vi.fn((id: DeviceId) => observations.delete(id)),
    end: vi.fn(() => observations.clear()),
  };
  return { session: new GuidedSession(evidence), observations, evidence };
}

describe('guided checklist', () => {
  it('keeps explicit choices separate from evidence, including when ending early', () => {
    const { session, observations } = setup();
    expect(session.begin()).toBe(DEVICE_IDS[0]);
    observations.set('keyboard', 'No key presses');
    observations.set('controller', 'Connected');
    session.record('keyboard', 'Checked');
    session.record('mouse', 'Problem');
    session.record('camera', 'Skipped');
    const rows = session.review();
    expect(rows.map((row) => row.id)).toEqual(DEVICE_IDS);
    expect(rows).toEqual(expect.arrayContaining([
      { advice: 'Retry', id: 'keyboard', decision: 'Checked', observation: 'No key presses' },
      { advice: 'Retry', id: 'mouse', decision: 'Problem', observation: 'No observation' },
      { advice: 'Retry', id: 'camera', decision: 'Skipped', observation: 'No observation' },
      { advice: 'Retry', id: 'controller', decision: 'Unreviewed', observation: 'Connected' },
    ]));
    expect(session.running).toBe(false);
  });

  it('advances in catalog order and counts a revised choice only once', () => {
    const { session } = setup();
    session.begin();
    expect(session.record('camera', 'Skipped')).toBe('keyboard');
    expect(session.record('camera', 'Checked')).toBe('keyboard');
    expect(session.progress).toBe(`1 / ${DEVICE_IDS.length} steps`);
    const remaining = DEVICE_IDS.filter((id) => id !== 'camera');
    remaining.forEach((id, i) => expect(session.record(id, 'Checked')).toBe(remaining[i + 1]));
    expect(session.review().every((row) => row.decision === 'Checked')).toBe(true);
  });

  it('retests only the selected device and returns straight to a partial summary', () => {
    const { session, observations, evidence } = setup();
    session.begin();
    observations.set('mouse', 'Extra clicks observed');
    observations.set('keyboard', 'One key detected');
    session.record('mouse', 'Problem');
    session.record('keyboard', 'Checked');
    session.review();
    session.retest('mouse');
    expect(session.running).toBe(true);
    expect(evidence.retest).toHaveBeenCalledExactlyOnceWith('mouse');
    expect(session.review()).toContainEqual({ advice: 'Retry', id: 'mouse', decision: 'Unreviewed', observation: 'No observation' });
    session.retest('mouse');
    observations.set('mouse', '20 clicks');
    expect(session.record('mouse', 'Checked')).toBeUndefined();
    const rows = session.review();
    expect(rows).toContainEqual({ advice: 'Retry', id: 'keyboard', decision: 'Checked', observation: 'One key detected' });
    expect(rows).toContainEqual({ advice: 'Retry', id: 'mouse', decision: 'Checked', observation: '20 clicks' });
    expect(evidence.end).not.toHaveBeenCalled();
  });

  it('clears the run on exit and starts a new checklist without earlier evidence', () => {
    const { session, observations, evidence } = setup();
    session.begin();
    observations.set('audio', 'Played left');
    session.record('audio', 'Checked');
    session.end();
    session.end();
    expect(session.running).toBe(false);
    expect(evidence.end).toHaveBeenCalledTimes(1);
    session.begin();
    expect(evidence.begin).toHaveBeenCalledTimes(2);
    expect(session.review().every((row) => row.decision === 'Unreviewed' && row.observation === 'No observation')).toBe(true);
  });
});
