import type { GraphBundle } from "./graph";
import { WHEEL_GUTTER, type WheelCell } from "./wheel";

/** Half the gutter between groups, taken off each side of a background. */
const HALF_GUTTER = WHEEL_GUTTER / 2;

/** Room kept between a hall and its cell's edges, in wheel units. */
const HALL_PAD = 5;

export type HallFit = ReturnType<typeof fitHall>;

/**
 * Where a chamber's hall sits in its cell: its top facing outward so the dome
 * opens to the core, as large as it can be with every seat, the chair's desk
 * and the kabinet bench inside the ring segment, clear of the gutters, the
 * inner edge and the cell's title. A rectangle cannot follow a ring segment,
 * so the fit tests the seats themselves: a binary search on the scale, and at
 * each scale a scan of the radius the hall's middle can sit at.
 * `toWheel` maps a point in the hall's seat pitches to wheel units.
 */
const hallFits = new WeakMap<object, Map<string, HallFit>>();

/** `fitHall`, remembered per hall and cell geometry: a family opening elsewhere rebuilds the wheel, not the halls. */
export function hallFit(shape: NonNullable<GraphBundle["chamberShapes"]>[string], cell: WheelCell, titleBand: number): HallFit {
  const key = `${cell.r0}|${cell.r1}|${cell.a0}|${cell.a1}|${titleBand}`;
  let byGeometry = hallFits.get(shape);
  if (!byGeometry) hallFits.set(shape, (byGeometry = new Map()));
  let fit = byGeometry.get(key);
  if (!fit) byGeometry.set(key, (fit = fitHall(shape, cell, titleBand)));
  return fit;
}

function fitHall(shape: NonNullable<GraphBundle["chamberShapes"]>[string], cell: WheelCell, titleBand: number) {
  const mid = (cell.a0 + cell.a1) / 2;
  const points: [number, number, number][] = [
    ...shape.seats.map(([x, y]) => [x, y, shape.r] as [number, number, number]),
    ...(shape.chair ? [[shape.chair[0], shape.chair[1], shape.chair[2]] as [number, number, number]] : []),
    ...(shape.bench?.seats ?? []).map(([x, y]) => [x, y, shape.bench!.r] as [number, number, number]),
  ];
  const box = {
    x0: Math.min(...points.map(([x, , r]) => x - r)),
    x1: Math.max(...points.map(([x, , r]) => x + r)),
    y0: Math.min(...points.map(([, y, r]) => y - r)),
    y1: Math.max(...points.map(([, y, r]) => y + r)),
  };
  const hx = (box.x0 + box.x1) / 2;
  const hy = (box.y0 + box.y1) / 2;
  const r0 = cell.r0 + HALL_PAD;
  const r1 = cell.r1 - titleBand - HALL_PAD;
  const half = (cell.a1 - cell.a0) / 2;
  // Local +x runs along the ring, local +y toward the core.
  const fits = (scale: number, rm: number) => {
    for (const [x, y, r] of points) {
      const along = (x - hx) * scale;
      const radial = rm - (y - hy) * scale;
      const size = r * scale;
      const distance = Math.hypot(along, radial);
      if (distance - size < r0 || distance + size > r1) return false;
      const side = Math.asin(Math.min(0.95, (HALF_GUTTER + HALL_PAD) / distance));
      if (Math.abs(Math.atan2(along, radial)) + Math.asin(Math.min(1, size / distance)) > half - side) return false;
    }
    return true;
  };
  const STEPS = 48;
  const place = (scale: number): number | null => {
    const ok: number[] = [];
    for (let step = 0; step <= STEPS; step += 1) {
      const rm = r0 + ((r1 - r0) * step) / STEPS;
      if (fits(scale, rm)) ok.push(rm);
    }
    return ok.length > 0 ? (ok[0] + ok[ok.length - 1]) / 2 : null;
  };
  let low = 0;
  let high = (r1 - r0) / (box.y1 - box.y0);
  let rm = (r0 + r1) / 2;
  for (let round = 0; round < 22; round += 1) {
    const scale = (low + high) / 2;
    const at = place(scale);
    if (at === null) high = scale;
    else {
      low = scale;
      rm = at;
    }
  }
  const scale = low;
  const angle = mid + Math.PI / 2;
  const cx = Math.cos(mid) * rm;
  const cy = Math.sin(mid) * rm;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    scale,
    toWheel: (x: number, y: number): [number, number] => {
      const lx = (x - hx) * scale;
      const ly = (y - hy) * scale;
      return [cx + lx * cos - ly * sin, cy + lx * sin + ly * cos];
    },
  };
}

/** The colour of the chair at the desk: their fractie's, from the empty chair seat in the benches. */
export function chairColor(shape: NonNullable<GraphBundle["chamberShapes"]>[string]): string | null {
  const index = shape.seats.findIndex(([, , , chair], seat) => chair && !shape.people?.[seat]);
  return (index >= 0 ? shape.colors[shape.seats[index][2]] : null) ?? null;
}
