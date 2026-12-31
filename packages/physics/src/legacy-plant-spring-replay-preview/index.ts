// Neutral preview of frozen LC's classical 2-axis stem response (6c3604f).
// See lib/flowers/wind.ts and components/flowers/FlowerPlant.tsx at that revision.

export interface PlantSpringProfile {
  readonly stiffness: number;
  readonly damping: number;
  /** Authored free bending length, not necessarily the full stem length. */
  readonly bendingLength: number;
  readonly stemLength: number;
}

export interface PlantSpringPoint {
  /** Caller-sampled monotonic clock in seconds; may be discontinuously reset by seek. */
  readonly observedSeconds: number;
  /** Authored controls, not feedback from the spring or time in the solver. */
  readonly bloom: number;
  readonly growth: number;
}

export interface PlantSpringInput extends PlantSpringPoint {
  /** Already resolved in authored head axes; this preview does not sample forces. */
  readonly targetX: number;
  readonly targetZ: number;
  readonly paused?: boolean;
  readonly reducedMotion?: boolean;
}

interface SpringAxis {
  value: number;
  velocity: number;
}

export interface PlantSpringSnapshot {
  observedSeconds: number;
  bloom: number;
  growth: number;
  ticks: number;
  /** Time integrated since the last initial state, seek, or reset. */
  simulatedSeconds: number;
  paused: boolean;
  spring: { x: SpringAxis; z: SpringAxis };
  motion: { x: number; z: number; drop: number; headY: number };
}

export interface PlantSpringReplay {
  advance(input: PlantSpringInput): PlantSpringSnapshot;
  seek(point: PlantSpringPoint): PlantSpringSnapshot;
  reset(): PlantSpringSnapshot;
  snapshot(): PlantSpringSnapshot;
}

interface ReplayState extends PlantSpringPoint {
  ticks: number;
  carryTicks: number;
  paused: boolean;
  x: SpringAxis;
  z: SpringAxis;
}

const TICKS_PER_SECOND = 120;
const STEP = 1 / TICKS_PER_SECOND;
const MAX_TICKS = 6;
const MAX_ELAPSED = MAX_TICKS / TICKS_PER_SECOND;
// Tiny tick-boundary tolerance for subtracting relative binary64 clock readings.
const TICK_SLOP = 1e-9;

function finite(value: number, label: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be finite`);
  return value;
}

function ranged(
  value: number,
  label: string,
  min: number,
  max: number,
): number {
  if (finite(value, label) < min || value > max) {
    throw new RangeError(`${label} must be between ${min} and ${max}`);
  }
  return value;
}

function positive(value: number, label: string): number {
  if (finite(value, label) <= 0)
    throw new RangeError(`${label} must be positive`);
  return value;
}

function flag(value: boolean | undefined, label: string): boolean {
  if (value === undefined) return false;
  if (typeof value !== "boolean")
    throw new TypeError(`${label} must be boolean`);
  return value;
}

function readPoint(point: PlantSpringPoint): PlantSpringPoint {
  return {
    observedSeconds: ranged(
      point.observedSeconds,
      "observedSeconds",
      0,
      Infinity,
    ),
    bloom: ranged(point.bloom, "bloom", 0, 1),
    growth: ranged(point.growth, "growth", 0, 1),
  };
}

function initialState(point: PlantSpringPoint): ReplayState {
  return {
    ...point,
    ticks: 0,
    carryTicks: 0,
    paused: false,
    x: { value: 0, velocity: 0 },
    z: { value: 0, velocity: 0 },
  };
}

function stepAxis(
  axis: SpringAxis,
  target: number,
  stiffness: number,
  damping: number,
) {
  // Preserve the V1 integrator's operation order for a single 1/120 s step.
  axis.velocity +=
    (stiffness * (target - axis.value) - damping * axis.velocity) * STEP;
  axis.value += axis.velocity * STEP;
}

export function createPlantSpringReplay(
  profile: PlantSpringProfile,
  initial: PlantSpringPoint,
): PlantSpringReplay {
  const stiffness = ranged(profile.stiffness, "stiffness", 0, Infinity);
  const dampingRatio = ranged(profile.damping, "damping", 0, Infinity);
  const damping = finite(
    2 * Math.sqrt(stiffness) * dampingRatio,
    "spring damping",
  );
  const bendingLength = positive(profile.bendingLength, "bendingLength");
  const stemLength = positive(profile.stemLength, "stemLength");
  const baseline = readPoint(initial);
  let state = initialState(baseline);

  function snapshotOf(candidate: ReplayState): PlantSpringSnapshot {
    const x = finite(candidate.x.value, "spring x");
    const z = finite(candidate.z.value, "spring z");
    const drop = finite((0.6 * (x ** 2 + z ** 2)) / bendingLength, "drop");
    const headY = finite(-(1 - candidate.growth) * stemLength - drop, "headY");
    return {
      observedSeconds: candidate.observedSeconds,
      bloom: candidate.bloom,
      growth: candidate.growth,
      ticks: candidate.ticks,
      simulatedSeconds: candidate.ticks / TICKS_PER_SECOND,
      paused: candidate.paused,
      spring: {
        x: {
          value: x,
          velocity: finite(candidate.x.velocity, "spring x velocity"),
        },
        z: {
          value: z,
          velocity: finite(candidate.z.velocity, "spring z velocity"),
        },
      },
      motion: { x, z, drop, headY },
    };
  }

  function publish(candidate: ReplayState): PlantSpringSnapshot {
    // Validate derived motion values before swapping any private state.
    const snapshot = snapshotOf(candidate);
    state = candidate;
    return snapshot;
  }

  return {
    advance(input) {
      const point = readPoint(input);
      const paused = flag(input.paused, "paused");
      const reducedMotion = flag(input.reducedMotion, "reducedMotion");
      const targetX = finite(input.targetX, "targetX");
      const targetZ = finite(input.targetZ, "targetZ");
      const elapsed = point.observedSeconds - state.observedSeconds;
      if (elapsed < 0)
        throw new RangeError("observedSeconds moved backward; use seek");
      if (paused) {
        return publish({
          ...state,
          observedSeconds: point.observedSeconds,
          carryTicks: 0,
          paused: true,
        });
      }

      let stepCount = 0;
      let carryTicks = state.carryTicks;
      if (state.paused) {
        // The first sample after pause rebases the clock, without an inferred
        // interval from the last time the host reported itself paused.
        carryTicks = 0;
      } else if (elapsed > MAX_ELAPSED + TICK_SLOP * STEP) {
        // Admit one bounded batch only. Neither stale wall time nor pre-gap
        // fractional carry is charged to a later update.
        stepCount = MAX_TICKS;
        carryTicks = 0;
      } else if (elapsed > 0) {
        // Cap admitted ticks below, not elapsed time. Clipping only positive
        // rounding at nominal 50 ms would slowly drain fractional carry.
        const available = carryTicks + elapsed * TICKS_PER_SECOND;
        stepCount = Math.min(MAX_TICKS, Math.floor(available + TICK_SLOP));
        carryTicks = Math.max(0, available - stepCount);
      }

      const ticks = state.ticks + stepCount;
      if (!Number.isSafeInteger(ticks))
        throw new RangeError("tick count overflow");
      const x = { ...state.x };
      const z = { ...state.z };
      for (let i = 0; i < stepCount; i++) {
        stepAxis(x, reducedMotion ? 0 : targetX, stiffness, damping);
        stepAxis(z, reducedMotion ? 0 : targetZ, stiffness, damping);
      }
      return publish({ ...point, ticks, carryTicks, paused: false, x, z });
    },
    seek(point) {
      return publish(initialState(readPoint(point)));
    },
    reset() {
      return publish(initialState(baseline));
    },
    snapshot() {
      return snapshotOf(state);
    },
  };
}
