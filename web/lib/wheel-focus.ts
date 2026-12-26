/**
 * What a pick lights up on the wheel, by the ids of the scene: the picked
 * body, hall or seat, its ties, the cells it stands for and the seats that
 * stay bright. Pure; the stage animates from one focus to the next.
 */
import type { GraphBundle } from "./graph";
import type { SeatRef } from "./seats";
import type { Selection } from "./selection";
import { bodySeatLinks, seatLinks, WHEEL_VOTERS, wheelLinks, type WheelLinkType, type WheelModel } from "./wheel";
import type { SceneSeat, WheelScene } from "./wheel-scene";

export type FocusTie = {
  /** The pair and the kind, whichever end is picked: following a tie keeps it on screen. */
  key: string;
  type: WheelLinkType;
  /** Scene ids: a body, a hall, a seat or the voters. The tie points from `from` to `to`. */
  from: string;
  to: string;
  /** The end it grows from, and the other. */
  near: string;
  far: string;
  /** What the two ends pick: a body or person id, or the voters. */
  other: string;
  own: string;
  outgoing: boolean;
  /** One of several ties of this kind to the same cell: they are one ribbon, and lit shapes. */
  gathered: boolean;
  /** On a past date: nothing dated says that it held. */
  unknown?: boolean;
  /** It grows once this tie has arrived: the steps of a route. */
  after?: string | null;
};

/**
 * What is drawn for the ties: one ribbon for a single tie, or for all ties of
 * one kind to one cell. Several ties inside the pick's own cell have none: the
 * bodies stand beside each other and light up.
 */
export type Ribbon = {
  key: string;
  type: WheelLinkType;
  /** It points away from `near`. */
  outgoing: boolean;
  near: string;
  /** The body at the other end, or the cell the bodies are in. */
  far: string;
  /** Both ends lie in one cell: a short line there. */
  inside: boolean;
  ties: FocusTie[];
  unknown: boolean;
  after: string | null;
};

export type WheelFocus = {
  /** The picked body, hall or seat, by scene id. */
  self: string | null;
  /** The other end of a route. */
  goal?: string | null;
  /** What `self` picks: a body or person id. */
  id: string | null;
  ties: FocusTie[];
  ribbons: Ribbon[];
  /** Cells the pick stands for as a whole (a sector, a family). */
  cells: ReadonlySet<string>;
  /** The open family: its bodies stay as they are. */
  family: string | null;
  /** Per hall, the people whose seats stay bright; a hall without an entry stays as it is. */
  bright: ReadonlyMap<string, ReadonlySet<string>>;
  /** Everything the pick does not touch steps back. */
  dim: boolean;
};

export const NO_FOCUS: WheelFocus = { self: null, id: null, ties: [], ribbons: [], cells: new Set(), family: null, bright: new Map(), dim: false };

/** This many ties of one kind into one cell are one ribbon. */
const GATHER = 2;

/** The place a person is drawn from: the hall they were picked in, else their own seat, else their first place. */
export function spotOf(scene: WheelScene, person: string, hall: string | null): SceneSeat | null {
  const list = scene.spots.get(person);
  if (!list) return null;
  return list.find((spot) => spot.hall === hall) ?? list.find((spot) => spot.where === "seat") ?? list[0];
}

export function tieKey(a: string, b: string, type: string): string {
  return a < b ? `${a}|${b}|${type}` : `${b}|${a}|${type}`;
}

const cellOf = (scene: WheelScene, id: string) => scene.body.get(id)?.cell ?? (id.includes("#") ? id.slice(0, id.indexOf("#")) : id);

export function ribbonsOf(scene: WheelScene, ties: readonly FocusTie[]): Ribbon[] {
  const ribbons = new Map<string, Ribbon>();
  for (const tie of ties) {
    const cell = cellOf(scene, tie.far);
    const inside = cell === cellOf(scene, tie.near);
    if (tie.gathered && inside) continue;
    const key = tie.gathered ? `${tie.near}|${cell}|${tie.type}|${tie.outgoing}` : tie.key;
    const known = ribbons.get(key);
    if (known) {
      known.ties.push(tie);
      known.unknown &&= Boolean(tie.unknown);
    } else ribbons.set(key, { key, type: tie.type, outgoing: tie.outgoing, near: tie.near, far: tie.gathered ? cell : tie.far, inside, ties: [tie], unknown: Boolean(tie.unknown), after: tie.after ?? null });
  }
  return [...ribbons.values()];
}

export function buildFocus({
  scene,
  model,
  bundle,
  current,
  hall,
  family,
  seats,
}: {
  scene: WheelScene;
  model: WheelModel;
  bundle: GraphBundle;
  current: Selection | null;
  /** The hall the picked person was picked in. */
  hall: string | null;
  family: string | null;
  seats: ReadonlyMap<string, Pick<SeatRef, "chamberId" | "fractieIndex">>;
}): WheelFocus {
  if (!current) return NO_FOCUS;
  const picked = "id" in current ? current.id : null;
  const person = current.kind === "person" ? current.id : null;
  const seat = person ? spotOf(scene, person, hall) : null;
  const drawn = scene.drawn;

  let self: string | null = null;
  let id: string | null = null;
  let links: { other: string; type: WheelLinkType; outgoing: boolean; unknown?: boolean }[] = [];
  if (person && seat) {
    self = seat.id;
    id = person;
    links = seatLinks(bundle, person, seat.hall, drawn, seat.where !== "bench");
  } else if (picked) {
    const found = wheelLinks(bundle, picked, drawn);
    if (found.self && drawn.has(found.self)) {
      self = found.self;
      id = found.self;
      // The people whose seats and posts land here are the other end of the ties drawn from a seat.
      links = [...found.links, ...bodySeatLinks(bundle, found.self, drawn).filter((link) => scene.spots.has(link.other))];
    }
  }

  const perCell = new Map<string, number>();
  const placed = links.flatMap((link) => {
    const spot = drawn.has(link.other) || link.other === WHEEL_VOTERS ? null : spotOf(scene, link.other, null);
    const far = spot ? spot.id : link.other;
    if (!spot && link.other !== WHEEL_VOTERS && !drawn.has(link.other)) return [];
    const group = `${cellOf(scene, far)}|${link.type}|${link.outgoing}`;
    perCell.set(group, (perCell.get(group) ?? 0) + 1);
    return [{ link, far, group }];
  });
  const ties: FocusTie[] = placed.map(({ link, far, group }) => ({
    key: tieKey(self!, far, link.type),
    type: link.type,
    from: link.outgoing ? self! : far,
    to: link.outgoing ? far : self!,
    near: self!,
    far,
    other: link.other,
    own: id!,
    outgoing: link.outgoing,
    unknown: link.unknown,
    gathered: perCell.get(group)! >= GATHER,
  }));

  const cells = new Set<string>();
  // A picked chamber is its hall; the commissies beneath it light up as what they are, its ties.
  if (picked && scene.cell.has(picked)) cells.add(picked);
  else for (const cell of scene.cells) if (picked && cell.pick?.id === picked) cells.add(cell.id);

  const bright = new Map<string, Set<string>>();
  const block =
    current.kind === "fractie"
      ? { chamberId: current.chamberId, index: current.index }
      : person && seats.has(person)
        ? { chamberId: seats.get(person)!.chamberId, index: seats.get(person)!.fractieIndex }
        : null;
  if (block) bright.set(block.chamberId, new Set(bundle.chambers?.[block.chamberId]?.entries[block.index]?.members ?? []));
  else if (seat?.where === "bench") bright.set(seat.hall, new Set((bundle.chamberShapes?.[seat.hall]?.bench?.seats ?? []).map(([, , who]) => who)));
  else if (!person) {
    // The people a picked body is tied to; a hall with none of them is left alone.
    for (const { link } of placed) {
      const spot = drawn.has(link.other) ? null : spotOf(scene, link.other, null);
      if (spot) bright.set(spot.hall, (bright.get(spot.hall) ?? new Set<string>()).add(link.other));
    }
  }

  return { self, id, ties, ribbons: ribbonsOf(scene, ties), cells, family: family && model.familyOf[family] ? family : null, bright, dim: self !== null };
}
