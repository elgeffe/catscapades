/**
 * Scalar helpers shared by simulation, animation and tooling.
 *
 * Everything here is framerate independent and allocation free, because most
 * of it runs inside the fixed-step loop for every bone of every creature.
 */

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export function clamp(value: number, minimum: number, maximum: number): number {
  return value < minimum ? minimum : value > maximum ? maximum : value;
}

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function inverseLerp(a: number, b: number, value: number): number {
  return a === b ? 0 : (value - a) / (b - a);
}

/** Maps `value` from one range onto another, clamped to the output range. */
export function remap(value: number, inMin: number, inMax: number, outMin: number, outMax: number): number {
  return lerp(outMin, outMax, clamp01(inverseLerp(inMin, inMax, value)));
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0 || 1e-9));
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0 || 1e-9));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Exponential approach that behaves identically at any timestep. */
export function damp(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

/** Signed shortest rotation from `from` to `to`, in radians, in (-PI, PI]. */
export function angleDelta(from: number, to: number): number {
  let delta = (to - from) % TAU;
  if (delta > Math.PI) delta -= TAU;
  else if (delta <= -Math.PI) delta += TAU;
  return delta;
}

export function dampAngle(current: number, target: number, rate: number, dt: number): number {
  return current + angleDelta(current, target) * (1 - Math.exp(-rate * dt));
}

export function wrapAngle(angle: number): number {
  return angleDelta(0, angle);
}

/** Wraps a phase into [0, 1). */
export function wrap01(value: number): number {
  return value - Math.floor(value);
}

/** Shortest signed difference between two phases in [0,1), in (-0.5, 0.5]. */
export function phaseDelta(from: number, to: number): number {
  let delta = (to - from) % 1;
  if (delta > 0.5) delta -= 1;
  else if (delta <= -0.5) delta += 1;
  return delta;
}

export function moveToward(current: number, target: number, maxDelta: number): number {
  const delta = target - current;
  if (Math.abs(delta) <= maxDelta) return target;
  return current + Math.sign(delta) * maxDelta;
}

/** Soft limit: linear near zero, saturating smoothly at +/- `limit`. */
export function softClamp(value: number, limit: number): number {
  if (limit <= 0) return 0;
  return limit * Math.tanh(value / limit);
}

/**
 * Second-order tracker (mass on a spring-damper) integrated semi-implicitly.
 *
 * This is the workhorse of every bit of follow-through in the game: ride
 * height, soft tissue, ears, whiskers. `frequency` is the undamped natural
 * frequency in Hz and `damping` the damping ratio (1 = critical).
 */
export class Spring {
  value: number;
  velocity = 0;

  constructor(initial = 0) {
    this.value = initial;
  }

  reset(value: number): void {
    this.value = value;
    this.velocity = 0;
  }

  step(target: number, frequency: number, damping: number, dt: number, targetVelocity = 0): number {
    const omega = TAU * frequency;
    // Implicit integration of the damping term keeps stiff, heavily damped
    // springs stable at the 60 Hz fixed step.
    const acceleration = omega * omega * (target - this.value) - 2 * damping * omega * (this.velocity - targetVelocity);
    this.velocity = (this.velocity + acceleration * dt) / (1 + 2 * damping * omega * dt * 0.5 + omega * omega * dt * dt * 0.25);
    this.value += this.velocity * dt;
    return this.value;
  }
}

/** Small, fast, seedable PRNG (mulberry32). Deterministic across platforms. */
export class Random {
  private state: number;

  constructor(seed = 0x9e3779b9) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(minimum: number, maximum: number): number {
    return minimum + (maximum - minimum) * this.next();
  }

  /** Symmetric value in [-1, 1). */
  signed(): number {
    return this.next() * 2 - 1;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length) % items.length] as T;
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }
}

/** Integer hash to [0,1). Used for stable per-cell randomness in procedural textures. */
export function hash3(x: number, y: number, z: number, seed = 0): number {
  let h = Math.imul(x | 0, 0x8da6b343) ^ Math.imul(y | 0, 0xd8163841) ^ Math.imul(z | 0, 0xcb1ab31f) ^ Math.imul(seed | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Trilinear value noise in [0,1]. */
export function valueNoise3(x: number, y: number, z: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = fade(x - xi);
  const yf = fade(y - yi);
  const zf = fade(z - zi);
  const c000 = hash3(xi, yi, zi, seed);
  const c100 = hash3(xi + 1, yi, zi, seed);
  const c010 = hash3(xi, yi + 1, zi, seed);
  const c110 = hash3(xi + 1, yi + 1, zi, seed);
  const c001 = hash3(xi, yi, zi + 1, seed);
  const c101 = hash3(xi + 1, yi, zi + 1, seed);
  const c011 = hash3(xi, yi + 1, zi + 1, seed);
  const c111 = hash3(xi + 1, yi + 1, zi + 1, seed);
  const x00 = c000 + (c100 - c000) * xf;
  const x10 = c010 + (c110 - c010) * xf;
  const x01 = c001 + (c101 - c001) * xf;
  const x11 = c011 + (c111 - c011) * xf;
  const y0 = x00 + (x10 - x00) * yf;
  const y1 = x01 + (x11 - x01) * yf;
  return y0 + (y1 - y0) * zf;
}

/** Fractal value noise in roughly [0,1]. */
export function fbm3(x: number, y: number, z: number, octaves = 4, seed = 0): number {
  let amplitude = 0.5;
  let frequency = 1;
  let total = 0;
  let norm = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    total += valueNoise3(x * frequency, y * frequency, z * frequency, seed + octave * 17) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return total / norm;
}

/**
 * Smooth, never-repeating scalar signal in [-1, 1] for idle life: ear flicks,
 * weight shifts, tail drift. Cheaper than noise and good enough for one axis.
 */
export function drift(time: number, seed: number): number {
  return (
    Math.sin(time * 1.13 + seed * 12.9898) * 0.5
    + Math.sin(time * 0.47 + seed * 78.233) * 0.32
    + Math.sin(time * 2.71 + seed * 37.719) * 0.18
  );
}
