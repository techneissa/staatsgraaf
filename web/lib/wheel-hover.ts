/**
 * Hover focus for dense groups on the wheel.
 *
 * Instead of warping a wide area around the raw cursor (which makes items
 * flee from the pointer and breaks targeting), hover focus anchors on the
 * hovered mark itself:
 * - The hovered mark never moves (`0, 0`), and when small it smoothly blooms
 *   to a clear, legible visual radius.
 * - Only its immediate neighbors inside the same cell gently part outward by
 *   a few pixels — just enough to clear the enlarged hovered mark — while the
 *   rest of the cell stays completely still.
 * - Both the bloom curve and the neighbor parting curve are smooth and
 *   monotonic: hovered radius never dips as zoom changes, parting vanishes
 *   continuously with zero step jump, and no neighbor ever passes another.
 */

/** How far around a hovered small mark its immediate neighbors gently part, in CSS pixels. */
export const PART_RADIUS = 26;
/** Maximum distance any neighbor moves to make room for the hovered mark, in CSS pixels. */
export const MAX_PART_PX = 4.2;
/** Marks at or above this base radius (CSS pixels) need no extra hover bloom or neighbor parting. */
export const BLOOM_CEIL = 6.5;
const BLOOM_MAX_EXTRA = 3.4;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (low: number, high: number, value: number) => {
  const t = clamp01((value - low) / (high - low));
  return t * t * (3 - 2 * t);
};

/**
 * Extra radius (in CSS pixels) added to a small hovered mark beyond its normal
 * subtle hover lift (`1.14x`). Smoothly decays to `0` at `BLOOM_CEIL` with
 * derivative > `-1.14`, so total hovered radius is strictly increasing.
 */
export function hoverBloomExtra(baseRadius: number): number {
  const visible = smooth(0.4, 1.3, baseRadius);
  if (visible < 0.001 || baseRadius >= BLOOM_CEIL) return 0;
  const t = 1 - baseRadius / BLOOM_CEIL;
  return visible * BLOOM_MAX_EXTRA * t * t;
}

/**
 * Gentle radial displacement (in CSS pixels) for a neighbor at `(dx, dy)` from
 * the hovered mark's center. Continuously vanishes as `extraRadius -> 0` and
 * returns `null` outside `PART_RADIUS` or when the push is sub-pixel.
 */
export function neighborPartOffset(dx: number, dy: number, extraRadius: number): { x: number; y: number } | null {
  if (extraRadius <= 0.02) return null;
  const dist = Math.hypot(dx, dy);
  if (dist <= 0.5 || dist >= PART_RADIUS) return null;
  const u = dist / PART_RADIUS;
  const falloff = (1 - u) * (1 - u);
  const maxPush = Math.min(MAX_PART_PX, extraRadius * 1.9);
  const push = maxPush * falloff;
  if (push < 0.03) return null;
  return { x: (dx / dist) * push, y: (dy / dist) * push };
}
