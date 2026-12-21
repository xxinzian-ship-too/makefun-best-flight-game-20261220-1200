// Hand-written flight model helpers for Skyring Canyon (dec21 revision).
// Pure functions: no DOM, no network, deterministic for testing.

export interface Vec2 { x: number; y: number }
export interface PlaneState {
  pos: Vec2;
  vel: Vec2;
  heading: number; // radians, 0 = east
  speed: number;
  throttle: number; // 0..1
  bank: number; // -1..1
}
export interface Ring { center: Vec2; radius: number; passed: boolean }

export const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;

export const lerp = (a: number, b: number, t: number): number =>
  a + (b - a) * clamp(t, 0, 1);

export function wrapAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function turnToward(current: number, target: number, maxStep: number): number {
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

export function distance(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

export function bearing(from: Vec2, to: Vec2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

export const MIN_SPEED = 60;
export const MAX_SPEED = 320;
export const STALL_SPEED = 55;
export const GRAVITY = 140;
export const LIFT_COEFF = 0.0042;
export const DRAG_COEFF = 0.00035;
export const TURN_RATE = 1.9; // tuned dec21: responsive but not twitchy

export function liftFor(speed: number, bank: number): number {
  const base = LIFT_COEFF * speed * speed;
  const bankLoss = 1 - 0.35 * Math.abs(bank);
  return base * bankLoss;
}

export function dragFor(speed: number, throttle: number): number {
  const parasite = DRAG_COEFF * speed * speed;
  const idle = throttle < 0.05 ? 6 : 0;
  return parasite + idle;
}

export function thrustFor(throttle: number): number {
  return clamp(throttle, 0, 1) * 190;
}

export function stepPlane(state: PlaneState, dt: number): PlaneState {
  const step = clamp(dt, 0, 0.05);
  const heading = state.heading + state.bank * TURN_RATE * step;
  const thrust = thrustFor(state.throttle);
  const drag = dragFor(state.speed, state.throttle);
  let speed = state.speed + (thrust - drag) * step;
  speed = clamp(speed, 0, MAX_SPEED);
  const lift = liftFor(speed, state.bank);
  const sink = speed < STALL_SPEED ? (STALL_SPEED - speed) * 2.4 : 0;
  const vx = Math.cos(heading) * speed;
  const vy = Math.sin(heading) * speed + lift - GRAVITY - sink;
  return {
    pos: { x: state.pos.x + vx * step, y: state.pos.y + vy * step },
    vel: { x: vx, y: vy },
    heading,
    speed,
    throttle: state.throttle,
    bank: state.bank,
  };
}

export function applyInput(
  state: PlaneState,
  input: { throttleDelta: number; bankTarget: number },
  dt: number,
): PlaneState {
  const throttle = clamp(state.throttle + input.throttleDelta * dt, 0, 1);
  const bank = lerp(state.bank, clamp(input.bankTarget, -1, 1), dt * 6);
  return { ...state, throttle, bank };
}

export function ringPassed(plane: Vec2, ring: Ring): boolean {
  return distance(plane, ring.center) <= ring.radius;
}

export function nextRing(rings: Ring[]): Ring | undefined {
  return rings.find((r) => !r.passed);
}

export function scoreFor(elapsed: number, ringsPassed: number, totalRings: number): number {
  const ringPoints = ringsPassed * 250;
  const completion = ringsPassed === totalRings ? 1000 : 0;
  const timeBonus = Math.max(0, Math.round(3000 - elapsed * 18));
  return ringPoints + completion + timeBonus;
}

export function windAt(pos: Vec2, time: number): Vec2 {
  const gust = Math.sin(time * 0.7 + pos.x * 0.002) * 12;
  const thermal = Math.max(0, Math.sin(pos.x * 0.004 + time * 0.3)) * 22;
  return { x: gust, y: thermal };
}

export function canyonHalfWidth(x: number): number {
  return 260 + Math.sin(x * 0.0016) * 70 + Math.sin(x * 0.005) * 24;
}

export function insideCanyon(pos: Vec2): boolean {
  return Math.abs(pos.y) <= canyonHalfWidth(pos.x);
}

export function altitudeBand(y: number): string {
  if (y < -180) return "floor";
  if (y < -60) return "low";
  if (y < 80) return "cruise";
  if (y < 200) return "high";
  return "rim";
}

export function speedLabel(speed: number): string {
  if (speed < STALL_SPEED) return "stall";
  if (speed < 120) return "slow";
  if (speed < 230) return "cruise";
  return "fast";
}

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const tenth = Math.floor((seconds % 1) * 10);
  return `${m}:${String(s).padStart(2, "0")}.${tenth}`;
}

export function makeRings(count: number, spacing: number): Ring[] {
  const rings: Ring[] = [];
  for (let i = 0; i < count; i += 1) {
    const x = 500 + i * spacing;
    const y = Math.sin(i * 1.35) * 130;
    rings.push({ center: { x, y }, radius: 64, passed: false });
  }
  return rings;
}

export function updateRings(plane: Vec2, rings: Ring[]): number {
  let newly = 0;
  for (const ring of rings) {
    if (!ring.passed && ringPassed(plane, ring)) {
      ring.passed = true;
      newly += 1;
    }
  }
  return newly;
}

export function initialPlane(): PlaneState {
  return {
    pos: { x: 0, y: 0 },
    vel: { x: 140, y: 0 },
    heading: 0,
    speed: 140,
    throttle: 0.55,
    bank: 0,
  };
}
