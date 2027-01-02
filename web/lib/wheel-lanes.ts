/**
 * The way a tie takes: through the lanes between the rings and the gutters
 * between the groups, so it avoids unrelated groups whenever a clean lane is
 * nearby. Where no gutter is near, it bridges straight across a ring with a
 * subtle casing so it remains continuous and legible.
 *
 * `planWay` chooses the lanes once, for where things are going. `wayPoints`
 * draws that way for where things are in this frame, so the line moves with
 * its ends and never hops to another lane on the way.
 */
import { WHEEL_LANES, WHEEL_RINGS } from "./wheel";
import { turnTo, type WheelScene } from "./wheel-scene";

export type Point = { x: number; y: number };
export type Polar = { a: number; r: number };
type Ring = { r0: number; r1: number };

/**
 * One end of a tie: a body in its cell, a whole cell (its near edge is where
 * the tie ends), or the voters, who are all around.
 */
export type WayEnd = { kind: "body"; a: number; r: number; cell: Ring } | { kind: "cell"; a: number; cell: Ring } | { kind: "rim"; a: number; r: number };

/** An angle a way can change lanes at: a fixed gutter, the side of a cell, or straight above an end. */
type Gate = { at: "fixed"; a: number } | { at: "cell"; id: string } | { at: "start" } | { at: "end" };
export type Way = { lanes: number[]; gates: Gate[] } | null;

const { core, national, decentraal, koninkrijk } = WHEEL_RINGS;
/** The middle of each lane, from the core out. Beside the branch names it runs along the outer edge, clear of the letters. */
export const LANES = [(core + national[0][0]) / 2, WHEEL_LANES.inner.r, decentraal[0] - 3.2, WHEEL_LANES.outer.r, koninkrijk[1] + 7] as const;

/** Crossing an unrelated plate is penalized so ties prefer open lanes and gutters when nearby. */
const CROSS = 3.0;
/** A way with fewer turns is easier to follow. */
const TURN = 45;

const angleOf = (gate: Gate, start: number, end: number, cellAngle: (id: string) => number) => (gate.at === "fixed" ? gate.a : gate.at === "cell" ? cellAngle(gate.id) : gate.at === "start" ? start : end);

/** The openings between lane i and the next one. */
function gatesOf(scene: WheelScene): Gate[][] {
  // The four branches share their sides with every group inside them.
  const fixed = scene.titles.filter((title) => title.branch === null).map(({ a0 }): Gate => ({ at: "fixed", a: a0 }));
  // In the ring of the decentrale overheden the sides of its groups; in the Koninkrijk the seam where it closes.
  const sides = scene.cells.filter((cell, index, all) => cell.r0 === decentraal[0] && all.every((other) => other === cell || other.group !== cell.group || other.a0 > cell.a0));
  const kingdom = scene.cells.filter((cell) => cell.r0 === koninkrijk[0]);
  const seam = kingdom.length > 0 ? [{ at: "fixed", a: Math.min(...kingdom.map((cell) => cell.a0)) - 0.026 } as Gate] : [];
  return [fixed, fixed, sides.map((cell): Gate => ({ at: "cell", id: cell.id })), seam];
}

/** The lanes on both sides of an end. */
function beside(end: WayEnd): number[] {
  if (end.kind === "rim") return [LANES.length - 1];
  const inside = LANES.findLastIndex((r) => r <= end.cell.r0);
  const outside = LANES.findIndex((r) => r >= end.cell.r1);
  return [inside, outside].filter((lane) => lane >= 0);
}

export function planWay(scene: WheelScene, start: WayEnd, end: WayEnd): Way {
  const openings = gatesOf(scene);
  const cellAngle = (id: string) => scene.cell.get(id)?.a0 ?? 0;
  const gates: Gate[] = [{ at: "start" }, { at: "end" }, ...openings.flat()];
  const angles = gates.map((gate) => angleOf(gate, start.a, end.a, cellAngle));
  const open = (lane: number, a: number) => openings[lane].some((gate) => Math.abs(turnTo(angleOf(gate, 0, 0, cellAngle), a)) < 0.004);
  const wide = scene.cells.filter((cell) => cell.r0 < LANES[1] && cell.r1 > LANES[1]);
  const node = (lane: number, gate: number) => lane * gates.length + gate;
  const size = LANES.length * gates.length;
  const cost = new Array<number>(size).fill(Infinity);
  const from = new Array<number>(size).fill(-1);
  const done = new Array<boolean>(size).fill(false);
  const reach = (end: WayEnd, lane: number) => (end.kind === "body" ? Math.abs(end.r - LANES[lane]) : 8);

  for (const lane of beside(start)) {
    if (start.kind === "rim") gates.forEach((gate, index) => gate.at !== "end" && (cost[node(lane, index)] = gate.at === "start" ? 0 : 20));
    else cost[node(lane, 0)] = reach(start, lane);
  }
  const last = beside(end);
  let best = { node: -1, cost: Infinity };
  for (;;) {
    let at = -1;
    for (let index = 0; index < size; index += 1) if (!done[index] && cost[index] < Infinity && (at < 0 || cost[index] < cost[at])) at = index;
    if (at < 0 || cost[at] >= best.cost) break;
    done[at] = true;
    const lane = Math.floor(at / gates.length);
    const gate = at % gates.length;
    if (last.includes(lane) && (end.kind === "rim" ? gates[gate].at !== "start" : gate === 1)) {
      const total = cost[at] + reach(end, lane);
      if (total < best.cost) best = { node: at, cost: total };
    }
    const step = (to: number, by: number) => {
      if (cost[at] + by >= cost[to]) return;
      cost[to] = cost[at] + by;
      from[to] = at;
    };
    for (let other = 0; other < gates.length; other += 1) {
      if (other === gate) continue;
      const turn = turnTo(angles[gate], angles[other]);
      // A cell that spans the lane (the advisory bodies) lies over it.
      const covered = lane === 1 && wide.some((cell) => [0.15, 0.5, 0.85].some((t) => Math.abs(turnTo((cell.a0 + cell.a1) / 2, angles[gate] + turn * t)) < (cell.a1 - cell.a0) / 2));
      step(node(lane, other), LANES[lane] * Math.abs(turn) * (covered ? CROSS : 1));
    }
    for (const next of [lane - 1, lane + 1]) {
      if (next < 0 || next >= LANES.length) continue;
      step(node(next, gate), Math.abs(LANES[next] - LANES[lane]) * (open(Math.min(lane, next), angles[gate]) ? 1 : CROSS) + TURN);
    }
  }
  if (best.node < 0) return null;
  const path: number[] = [];
  for (let at = best.node; at >= 0; at = from[at]) path.unshift(at);
  // The gate a way comes in by, the gate of every change of lane, and the gate it goes out by.
  const place = (at: number) => ({ lane: Math.floor(at / gates.length), gate: gates[at % gates.length] });
  const first = place(path[0]);
  const lanes = [first.lane];
  const used = [first.gate];
  for (const at of path) {
    const { lane, gate } = place(at);
    if (lane === lanes[lanes.length - 1]) continue;
    lanes.push(lane);
    used.push(gate);
  }
  used.push(place(path[path.length - 1]).gate);
  return { lanes, gates: used };
}

/** Distance between two points of a drawn way, in wheel units. */
const STEP = 4;

/** The way as points an even step apart, its corners rounded, from the edge of one end to the edge of the other. */
export function wayPoints(way: Way, start: WayEnd, end: WayEnd, cellAngle: (id: string) => number): Point[] {
  const corners: Polar[] = [];
  const edge = (one: WayEnd, lane: number) => (one.kind === "cell" ? (lane <= one.cell.r0 ? one.cell.r0 : one.cell.r1) : one.r);
  if (!way) {
    if (start.kind !== "body" || end.kind !== "body") return [];
    corners.push({ a: start.a, r: start.r }, { a: end.a, r: end.r });
    const line: Point[] = [];
    const [a, b] = corners.map(({ a, r }) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r }));
    const count = Math.max(4, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / STEP));
    for (let index = 0; index <= count; index += 1) line.push({ x: a.x + ((b.x - a.x) * index) / count, y: a.y + ((b.y - a.y) * index) / count });
    return line;
  }
  const { lanes, gates } = way;
  const angle = (index: number) => angleOf(gates[index], start.a, end.a, cellAngle);
  corners.push({ a: angle(0), r: edge(start, LANES[lanes[0]]) });
  lanes.forEach((lane, index) => {
    corners.push({ a: angle(index), r: LANES[lane] }, { a: angle(index + 1), r: LANES[lane] });
  });
  corners.push({ a: angle(lanes.length), r: edge(end, LANES[lanes[lanes.length - 1]]) });

  const points: Point[] = [];
  let a = corners[0].a;
  for (let index = 1; index < corners.length; index += 1) {
    const from = { a, r: corners[index - 1].r };
    const turn = turnTo(a, corners[index].a);
    const rise = corners[index].r - from.r;
    const count = Math.ceil(Math.max(Math.abs(rise), Math.abs(turn) * from.r) / STEP);
    for (let step = index === 1 ? 0 : 1; step <= count; step += 1) {
      const t = count === 0 ? 0 : step / count;
      points.push({ x: Math.cos(a + turn * t) * (from.r + rise * t), y: Math.sin(a + turn * t) * (from.r + rise * t) });
    }
    a += turn;
  }
  // Every point goes to the mean of its neighbours: straight stretches stay, corners round off, the ends hold.
  let line = points;
  for (let pass = 0; pass < 3; pass += 1) {
    line = line.map((point, index) => {
      const reach = Math.min(2, index, line.length - 1 - index);
      if (reach === 0) return point;
      let x = 0;
      let y = 0;
      for (let near = -reach; near <= reach; near += 1) {
        x += line[index + near].x;
        y += line[index + near].y;
      }
      return { x: x / (reach * 2 + 1), y: y / (reach * 2 + 1) };
    });
  }
  return line;
}
