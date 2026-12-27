import { describe, expect, it } from 'vitest';
import { DEVICE_IDS } from '../app/devices';
import { ControllerRun } from '../input/ControllerRun';
import { PRESS_TARGET } from '../input/KeyboardAdapter';
import { CLICK_TARGET, type MouseDiagnostics } from '../input/PointerAdapter';
import {
  cameraReport, controllerReport, initialReport, keyboardReport, microphoneReport, monitorReport, mouseReport, speakerReport,
} from './deviceReport';

describe('device results', () => {
  it.each(DEVICE_IDS)('offers a next step before any %s readings', id => {
    const { observation, advice } = initialReport[id];
    expect(observation).toBeTruthy();
    expect(advice).toBeTruthy();
    expect(observation).not.toMatch(/passed|failed|broken/i);
  });

  it('separates total keys from layout positions and keeps individual keys out of reports', () => {
    const report = keyboardReport('Numpad', new Set(['KeyA', 'Numpad1']), 2,
      { phase: 'complete', code: 'KeyA', count: PRESS_TARGET - 1 });
    expect(report.observation).toContain('2 distinct keys');
    expect(report.observation).toContain('Peak 2');
    expect(report.observation).toContain('1/17');
    expect(report.observation).toContain('1 fewer');
    expect(report.observation).not.toMatch(/KeyA|Numpad1/);
    expect(report.advice).toContain('slow');
  });

  it('keeps a zero count distinct from an unstarted check', () => {
    const report = keyboardReport('Full size', new Set(), 0, { phase: 'complete', code: 'Space', count: 0 });
    expect(report.observation).toContain('0 of 10');
    expect(report.observation).not.toContain('Space');
    expect(report.observation).not.toContain('Peak');
    expect(keyboardReport('Full size', new Set(['KeyA']), 1, null).observation).not.toContain('Peak');
  });

  it('prioritizes camera access problems over timing advice', () => {
    const preview = { video: null, settings: null };
    const empty = { phase: 'complete', frames: 0, fps: null, longestGapMs: null } as const;
    expect(cameraReport({ ...preview, state: 'permission-denied' }, empty, false)?.advice).toContain('Allow access');
    expect(cameraReport({ ...preview, state: 'idle' }, empty, true)?.advice).toContain('Restart');
    expect(cameraReport({ ...preview, state: 'live' }, { phase: 'idle' }, false)?.advice).toContain('visually');
  });

  it('distinguishes a silent microphone from blocked input without overwriting observations on stop', () => {
    const idle = { phase: 'idle' } as const;
    expect(microphoneReport('live', idle, false)?.observation).toContain('No signal');
    expect(microphoneReport('live', idle, true)?.observation).toContain('signal detected');
    expect(microphoneReport('permission-denied', idle, false)?.advice).toContain('Allow access');
    expect(microphoneReport('idle', idle, false)).toBeUndefined();
  });

  it('retains scroll evidence and recommends repeating an early drag release', () => {
    const value: MouseDiagnostics = {
      lastButton: 0, counts: [1], intervals: [[]],
      clicks: { state: 'finished', count: CLICK_TARGET, intervals: [], shortestMs: null },
      drag: { state: 'interrupted', distance: 55 },
    };
    const result = mouseReport(value, true);
    expect(result.observation).toContain('55 px');
    expect(result.observation).toContain('Scroll input');
    expect(result.advice).toContain('Drag test');
    expect(mouseReport({ ...value, drag: { state: 'idle', distance: 0 },
      clicks: { ...value.clicks, count: CLICK_TARGET + 1 } }, false).advice).toContain('slow');
  });

  it('prioritizes a user flag while keeping the repaint estimate', () => {
    const report = monitorReport(3, {
      phase: 'partial', index: 1, reviewed: 2, flagged: ['black'], answer: 'spot',
    }, 'Browser repaint ≈ 60 Hz');
    expect(report.observation).toMatch(/flagged black/);
    expect(report.observation).toContain('60 Hz');
    expect(report.advice).toContain('flagged colors');
  });

  it('distinguishes manual playback, interruption and reported reversed channels', () => {
    const played = new Set(['left'] as const);
    expect(speakerReport(null, played).observation).toContain('Playback started');
    const interrupted = speakerReport({ phase: 'interrupted', step: 1, answers: [], outcome: null }, played);
    expect(interrupted.observation).toContain('unfinished');
    const reversed = speakerReport({ phase: 'complete', step: 2, answers: ['right', 'left'], outcome: 'reversed' }, played);
    expect(reversed.observation).toContain('may be reversed');
    expect(reversed.advice).toContain('orientation');
  });

  it('respects controller mapping and suggests the interrupted check', () => {
    const run = new ControllerRun(17);
    expect(controllerReport(run, false).advice).toContain('numbered');
    run.start('drift');
    run.interrupt();
    expect(controllerReport(run, true).advice).toContain('Retry Stick drift');
  });
});
