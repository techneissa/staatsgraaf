/**
 * The order the arrow keys walk the wheel in: the two Kamers, the national
 * bodies clockwise from the start of the Wetgevende macht, then the
 * decentrale overheden, then the Koninkrijk; and, per hall, its seats in
 * order, then the chair's desk and the bench.
 */
import { WHEEL_RINGS } from "./wheel";
import type { WheelScene } from "./wheel-scene";

export type WheelWalk = { bodies: string[]; seats: ReadonlyMap<string, string[]> };

export function buildWalk(scene: WheelScene, start: number): WheelWalk {
  const from = (a: number) => (a - start + 4 * Math.PI + 1e-6) % (2 * Math.PI);
  const band = (r1: number) => (r1 <= WHEEL_RINGS.national[2][1] + 1 ? 0 : r1 <= WHEEL_RINGS.decentraal[1] + 1 ? 1 : 2);
  const inCell = new Map<string, WheelScene["bodies"]>();
  for (const body of scene.bodies) inCell.set(body.cell, [...(inCell.get(body.cell) ?? []), body]);
  const cells = [...scene.cells].sort(
    (a, b) => band(a.r1) - band(b.r1) || Number(b.hall) - Number(a.hall) || from((a.a0 + a.a1) / 2) - from((b.a0 + b.a1) / 2) || a.r0 - b.r0,
  );
  const bodies = new Set<string>();
  for (const cell of cells) {
    if (cell.hall) bodies.add(cell.id);
    const own = [...(inCell.get(cell.id) ?? [])].sort((a, b) => Number(b.id === cell.head) - Number(a.id === cell.head) || a.r - b.r || from(a.a) - from(b.a));
    for (const body of own) bodies.add(body.id);
  }
  const seats = new Map<string, string[]>();
  for (const seat of scene.seats) {
    if (!seat.person) continue;
    const list = seats.get(seat.hall) ?? [];
    if (!list.includes(seat.person)) list.push(seat.person);
    seats.set(seat.hall, list);
  }
  return { bodies: [...bodies], seats };
}
