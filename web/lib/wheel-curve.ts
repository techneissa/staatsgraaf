/**
 * The line of a tie. It leaves a body toward the core, runs past the
 * Grondwet instead of through it, and comes out again at the other end, so a
 * bundle of ties reads as one stream that fans out where it arrives.
 */
import { turnTo } from "./wheel-scene";

export type Point = { x: number; y: number };
export type Polar = { a: number; r: number };
/** A cubic: start, two control points, end. */
export type Curve = [Point, Point, Point, Point];

const at = (a: number, r: number): Point => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/**
 * From one place to another. `gather` is the angle the far end's neighbours
 * share (the middle of their cell), given when many ties go there together.
 * `floor` is how near the core it may come: two bodies of one cell stay in
 * their own ring.
 */
export function tieCurve(from: Polar, to: Polar, core: number, gather: number | null = null, floor = core * 1.55): Curve {
  const turn = turnTo(from.a, to.a);
  const far = Math.abs(turn) / Math.PI;
  const start = at(from.a, from.r);
  const end = at(from.a + turn, to.r);
  // Near in angle the line is almost straight; farther apart it dips toward the core, down to a clear way round it.
  const dip = Math.max(floor, Math.min(from.r, to.r) * mix(0.92, 0.3, smooth(far * 1.3)));
  const bend = smooth(far * 5);
  const lean = mix(0.16, 0.3, far);
  const r1 = mix(mix(from.r, to.r, 0.35), dip, bend);
  const r2 = mix(mix(from.r, to.r, 0.65), dip, bend);
  const a1 = from.a + turn * mix(0.35, lean, bend);
  let a2 = from.a + turn * (1 - mix(0.35, lean, bend));
  if (gather !== null) a2 = mix(a2, from.a + turnTo(from.a, gather), 0.7);
  return [start, at(a1, r1), at(a2, r2), end];
}

export function pointOn([p0, p1, p2, p3]: Curve, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y };
}

/** The first part of a curve, up to `t`, as a curve of its own. */
export function firstPart([p0, p1, p2, p3]: Curve, t: number): Curve {
  const between = (a: Point, b: Point): Point => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });
  const a = between(p0, p1);
  const b = between(p1, p2);
  const c = between(p2, p3);
  const d = between(a, b);
  const e = between(b, c);
  return [p0, a, d, between(d, e)];
}

/** The curve cut back by `start` and `end` units, so it stops at the edge of the bodies it joins. */
export function trimmed(curve: Curve, start: number, end: number): Curve {
  const [p0, p1, p2, p3] = curve;
  const span = Math.hypot(p3.x - p0.x, p3.y - p0.y);
  // Two bodies that nearly touch keep a stub between them.
  const fit = Math.min(1, (span * 0.7) / Math.max(0.001, start + end));
  const toward = (from: Point, to: Point, by: number): Point => {
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: from.x + ((to.x - from.x) / length) * by, y: from.y + ((to.y - from.y) / length) * by };
  };
  return [toward(p0, p1, start * fit), p1, p2, toward(p3, p2, end * fit)];
}

/** Where a tie meets a cell: the point on its edge nearest the other end, clear of the corners. */
export function cellPort(cell: { r0: number; r1: number; a0: number; a1: number }, other: Polar, pad: number): Polar {
  const mid = (cell.a0 + cell.a1) / 2;
  const half = Math.max(0, (cell.a1 - cell.a0) / 2 - pad / cell.r0);
  const offset = Math.min(half, Math.max(-half, turnTo(mid, other.a)));
  const outward = other.r > cell.r1 && Math.abs(turnTo(mid, other.a)) < half + 0.35;
  return { a: mid + offset, r: outward ? cell.r1 - pad : cell.r0 + pad };
}
