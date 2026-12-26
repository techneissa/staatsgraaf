/**
 * The wheel as things with a place: every body, seat, cell and group in polar
 * coordinates around the core, with what it looks like at rest. `buildScene`
 * is pure; the stage (components/graph/wheel-stage.ts) moves what it shows
 * toward the latest scene, matching by id, so any change in the set of bodies
 * (a family that opens, a layer switched off, another date) is a move, an
 * arrival or a departure and never a swap.
 */
import { GLYPH_BY_SUBTYPE, type GlyphClass, type GraphBundle } from "./graph";
import { chairColor, hallFit } from "./hall-fit";
import { cellMarks, OPEN_PITCH, OPEN_PITCH_THIN, REST_PITCH, tieScale, WHEEL_GUTTER, type WheelCell, type WheelItem, type WheelModel, type WheelPick } from "./wheel";

type Branch = WheelCell["branch"];

/** How loud a body is at rest: a member of a family, a body of its own, the head of a family. */
export type Rank = 0 | 1 | 2;

export type SceneBody = {
  id: string;
  name: string;
  label: string;
  subtype: WheelItem["subtype"];
  glyph: GlyphClass;
  branch: Branch;
  cell: string;
  rank: Rank;
  ties: number;
  /** On a past date: no dated record says it was there. An open shape. */
  unknown: boolean;
  a: number;
  r: number;
  size: number;
};

export type SeatPlace = "seat" | "chair" | "bench";

export type SceneSeat = {
  id: string;
  hall: string;
  /** Null for an empty seat, which cannot be picked. */
  person: string | null;
  where: SeatPlace;
  /** A chair's seat, or the desk: drawn a step larger with a ring. */
  chair: boolean;
  /** The fractie's sourced colour, or null where none is on record. */
  color: string | null;
  branch: Branch;
  a: number;
  r: number;
  size: number;
};

export type SceneCell = {
  id: string;
  title: string;
  count: number | null;
  branch: Branch;
  group: string;
  pick: WheelPick | null;
  r0: number;
  r1: number;
  a0: number;
  a1: number;
  /** Named along its outer edge; a cell that is a whole group is named by the group. */
  named: boolean;
  /** How far the name stands from the middle of the cell, to make room for the name of its group. */
  nameAt: number;
  hall: boolean;
  /** The head of the family, whose bodies come out of it and go back into it. */
  head: string | null;
};

export type SceneTitle = { id: string; text: string; branch: Branch | null; a0: number; a1: number; r: number; lane: number };

export type WheelScene = {
  /** Drawn for a past date: a body on record is solid. */
  past: boolean;
  bodies: SceneBody[];
  seats: SceneSeat[];
  cells: SceneCell[];
  titles: SceneTitle[];
  body: ReadonlyMap<string, SceneBody>;
  cell: ReadonlyMap<string, SceneCell>;
  /** Every place a person has in a hall; a bewindspersoon sits on the bench of both chambers. */
  spots: ReadonlyMap<string, SceneSeat[]>;
  /** Everything a tie can end at: the bodies and the chambers. */
  drawn: ReadonlySet<string>;
};

/** Room kept at a cell's outer edge for its curved name, when it has one. */
export const TITLE_BAND = 17;
/** The largest step between two marks, so sparse cells do not blow their shapes up. */
const MARK_PITCH = 24;
const HALF_GUTTER = WHEEL_GUTTER / 2;

/** The signed way from one angle to another, the short way round. */
export function turnTo(from: number, to: number): number {
  const full = Math.PI * 2;
  return ((((to - from + Math.PI) % full) + full) % full) - Math.PI;
}

/** The part of a cell marks may use: clear of the gutter on both sides (measured at its inner edge) and of the head band. */
function inside(cell: WheelCell, headBand: number): WheelCell {
  const r0 = cell.r0 + headBand;
  const shift = Math.asin(Math.min(0.95, (HALF_GUTTER + 1) / Math.max(r0, 1)));
  return { ...cell, r0, a0: cell.a0 + shift, a1: cell.a1 - shift };
}

/** The place a name's middle line has inside the outer edge of its cell. */
export const TITLE_INSET = TITLE_BAND / 2 + 1.5;
/** Room one letter takes along its circle, in wheel units, on a wheel of the size of its column: in a cell's name and in a group's. */
const LETTER = 9;
const GROUP_LETTER = 8.2;

/**
 * Where on its arc a group's name stands: where it is least beside the names
 * of the cells next to its lane, and else near the middle.
 */
function freeArc(group: { a0: number; a1: number }, title: string, r: number, cells: SceneCell[]): { a0: number; a1: number } {
  const half = (title.length * GROUP_LETTER) / r / 2 + 0.015;
  const mid = (group.a0 + group.a1) / 2;
  if (half * 2 >= group.a1 - group.a0) return { a0: group.a0, a1: group.a1 };
  const names = cells
    .filter((cell) => cell.named && Math.abs(cell.r1 - TITLE_INSET - r) < 26)
    .flatMap((cell) => {
      const at = cell.r1 - TITLE_INSET;
      const text = `${cell.title} ${cell.count ?? ""}`;
      const own = (text.length * LETTER) / at / 2;
      // A cell too small for its name shows none.
      return (cell.title.length * LETTER * 0.85) / at > cell.a1 - cell.a0 ? [] : [{ cell, a: (cell.a0 + cell.a1) / 2, half: own, spare: Math.max(0, (cell.a1 - cell.a0) / 2 - own - 0.045) }];
    });
  let best = { a: mid, cost: Infinity };
  for (let a = group.a0 + half; a <= group.a1 - half; a += 0.01) {
    let cost = Math.abs(a - mid) * 0.02;
    for (const name of names) cost += Math.max(0, half + name.half + 0.02 - name.spare - Math.abs(turnTo(name.a, a)));
    if (cost < best.cost) best = { a, cost };
  }
  // A name beside it steps aside in its own cell, as far as there is room.
  for (const { cell, a, half: own, spare } of names) {
    const turn = turnTo(best.a, a);
    const short = half + own + 0.02 - Math.abs(turn);
    if (short > 0) cell.nameAt = Math.sign(turn || 1) * Math.min(spare, short);
  }
  return { a0: best.a - half, a1: best.a + half };
}

export function buildScene(
  model: WheelModel,
  bundle: Pick<GraphBundle, "chamberShapes" | "asOf">,
  hiddenBranches: ReadonlySet<string>,
  lanes: typeof import("./wheel").WHEEL_LANES,
): WheelScene {
  const bodies: SceneBody[] = [];
  const seats: SceneSeat[] = [];
  const cells: SceneCell[] = [];
  const spots = new Map<string, SceneSeat[]>();
  const drawn = new Set<string>();
  const groups = new Map(model.groups.map((group) => [group.id, group]));

  for (const cell of model.cells) {
    const group = groups.get(cell.group)!;
    // Beside the core there is no lane for a name, so a group there is named inside, like a part of a larger one.
    const named = group.cells.length > 1 || cell.r1 < lanes.inner.r;
    const mid = (cell.a0 + cell.a1) / 2;
    // Angles continue from the cell's own middle, so a body never takes the long way round.
    const polar = (x: number, y: number) => ({ a: mid + turnTo(mid, Math.atan2(y, x)), r: Math.hypot(x, y) });
    // A layer switched off in the legend keeps its cells but not its bodies.
    const shape = hiddenBranches.has(cell.branch) ? null : (bundle.chamberShapes?.[cell.id] ?? null);
    cells.push({
      id: cell.id,
      title: cell.title,
      count: cell.count,
      branch: cell.branch,
      group: cell.group,
      pick: cell.pick,
      r0: cell.r0,
      r1: cell.r1,
      a0: cell.a0,
      a1: cell.a1,
      named,
      nameAt: 0,
      hall: shape !== null,
      head: cell.head?.id ?? null,
    });

    if (shape) {
      drawn.add(cell.id);
      const fit = hallFit(shape, cell, named ? TITLE_BAND : 0);
      const seat = (id: string, x: number, y: number, size: number, person: string | null, color: string | null, where: SeatPlace, chair: boolean) => {
        const entry: SceneSeat = { id: `${cell.id}#${id}`, hall: cell.id, person, where, chair, color, branch: cell.branch, ...polar(...fit.toWheel(x, y)), size: size * fit.scale };
        seats.push(entry);
        if (person) spots.set(person, [...(spots.get(person) ?? []), entry]);
      };
      shape.seats.forEach(([x, y, colorIndex, chair], index) => {
        const person = shape.people?.[index] ?? null;
        // In the Tweede Kamer the chair's own fractie seat stays empty while they sit at the desk: an empty seat, not a chair.
        seat(`s${index}`, x, y, shape.r, person, shape.colors[colorIndex] ?? null, "seat", Boolean(chair) && person !== null);
      });
      if (shape.chair) seat("chair", shape.chair[0], shape.chair[1], shape.r, shape.chair[3], chairColor(shape), "chair", true);
      shape.bench?.seats.forEach(([x, y, person], index) => seat(`b${index}`, x, y, shape.bench!.r, person, null, "bench", false));
      continue;
    }

    const headBand = cell.head ? (cell.headBand ?? 0) : 0;
    const add = (entry: WheelItem, a: number, r: number, size: number, rank: Rank) => {
      // A body that was not there on a past date leaves its place empty.
      if (hiddenBranches.has(entry.branch) || entry.absent) return;
      drawn.add(entry.id);
      bodies.push({
        id: entry.id,
        name: entry.name,
        label: entry.label,
        subtype: entry.subtype,
        glyph: GLYPH_BY_SUBTYPE[entry.subtype] ?? "dot",
        branch: entry.branch,
        cell: cell.id,
        rank,
        ties: entry.ties,
        unknown: Boolean(entry.unknown),
        a,
        r,
        size,
      });
    };
    if (cell.head) {
      // The head sits at the inner edge in the middle of its cell, never wider than the cell leaves room for there.
      const radius = cell.r0 + headBand / 2 + 2;
      const room = radius * Math.sin((cell.a1 - cell.a0) / 2) - HALF_GUTTER - 2.5;
      add(cell.head, mid, radius, Math.max(4, Math.min((headBand - 6) * 0.4 * tieScale(cell.head.ties, true), room, (headBand - 6) / 2)), 2);
    }
    const byId = new Map(cell.items.map((entry) => [entry.id, entry]));
    const family = Boolean(cell.head) || cell.id.startsWith("cluster:") || cell.id.startsWith("commissies-") || cell.group === "koninkrijk";
    const marks = cellMarks(
      inside(cell, headBand),
      cell.items.map((entry) => entry.id),
      named ? TITLE_BAND : 3,
      cell.head ? (cell.open ? (cell.group === "gemeenten" ? OPEN_PITCH_THIN : OPEN_PITCH) : REST_PITCH) : MARK_PITCH,
      { spread: !cell.head, byAngle: cell.byAngle },
    );
    for (const mark of marks) {
      const entry = byId.get(mark.id)!;
      const { a, r } = polar(mark.x, mark.y);
      add(entry, a, r, mark.r * 0.92 * tieScale(entry.ties), family ? 0 : 1);
    }
  }

  const titles: SceneTitle[] = model.wedges.map((wedge) => ({ id: `wedge:${wedge.id}`, text: wedge.title, branch: null, a0: wedge.a0, a1: wedge.a1, ...lanes.wedge }));
  for (const group of model.groups) {
    // One name for one thing: a wedge that is one group carries its name, and so does a cell that is named inside.
    const alone = group.cells.length === 1 && (group.r1 < lanes.inner.r || model.wedges.some((wedge) => wedge.a0 === group.a0 && wedge.a1 === group.a1 && group.r1 - group.r0 > lanes.wedge.r / 2));
    if (alone || model.cells.some((cell) => cell.group === group.id && group.cells.length > 1 && cell.title === group.title)) continue;
    const lane = group.label === "inner" ? lanes.inner : lanes.outer;
    titles.push({ id: `group:${group.id}`, text: group.title, branch: group.branch, ...freeArc(group, group.title, lane.r, cells), ...lane });
  }

  return { past: bundle.asOf !== undefined, bodies, seats, cells, titles, spots, drawn, body: new Map(bodies.map((body) => [body.id, body])), cell: new Map(cells.map((cell) => [cell.id, cell])) };
}
