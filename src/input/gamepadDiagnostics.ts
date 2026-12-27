export interface TriggerReading {
  readonly min: number;
  readonly max: number;
  readonly cycles: number;
  readonly phase: 'release' | 'pull' | 'return';
}

export interface GamepadDiagnostics {
  readonly observed: readonly boolean[];
  readonly count: number;
  readonly triggers: readonly [TriggerReading | null, TriggerReading | null];
}

export function emptyDiagnostics(buttons: number): GamepadDiagnostics {
  return { observed: Array<boolean>(buttons).fill(false), count: 0, triggers: [null, null] };
}

// Count only release -> full pull -> release. These bands tolerate slight endpoint
// variation without guessing whether the controller is calibrated or faulty.
function trigger(previous: TriggerReading | null, value: number | undefined): TriggerReading | null {
  if (value === undefined) return null;
  const min = Math.min(previous?.min ?? value, value);
  const max = Math.max(previous?.max ?? value, value);
  let phase = previous?.phase ?? 'release';
  let cycles = previous?.cycles ?? 0;
  if (value <= 0.05) {
    if (phase === 'return') cycles++;
    phase = 'pull';
  } else if (phase === 'pull' && value >= 0.95) {
    phase = 'return';
  }
  if (previous && phase === previous.phase && min === previous.min && max === previous.max) return previous;
  return { min, max, cycles, phase };
}

/** Copy only changed observations. Resting frames and stick motion carry no allocation cost here. */
export function measureGamepad(
  previous: GamepadDiagnostics,
  pressed: readonly boolean[],
  lastPressed: readonly boolean[] | undefined,
  buttons: readonly number[],
  standard: boolean,
): GamepadDiagnostics {
  let added: boolean[] | undefined;
  let count = previous.count;
  if (pressed !== lastPressed) {
    for (let i = 0; i < pressed.length; i++) {
      // After reset, a held button must be released before its next press counts.
      if (!pressed[i] || lastPressed?.[i] || previous.observed[i]) continue;
      added ??= previous.observed.slice();
      added[i] = true;
      count++;
    }
  }
  const [left, right] = previous.triggers;
  const l = standard ? trigger(left, buttons[6]) : null;
  const r = standard ? trigger(right, buttons[7]) : null;
  if (!added && left === l && right === r) return previous;
  return { observed: added ?? previous.observed, count, triggers: [l, r] };
}
