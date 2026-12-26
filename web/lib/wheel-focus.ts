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
  /** Many ties of this kind run to the same cell: they go there as one stream. */
  gathered: boolean;
  /** On a past date: nothing dated says that it held. */
  unknown?: boolean;
  /** It grows once this tie has arrived: the steps of a route. */
  after?: string | null;
};

export type WheelFocus = {
  /** The picked body, hall or seat, by scene id. */
  self: string | null;
  /** The other end of a route. */
  goal?: string | null;
  /** What `self` picks: a body or person id. */
  id: string | null;
  ties: FocusTie[];
  /** Cells the pick stands for as a whole (a sector, a family). */
  cells: ReadonlySet<string>;
  /** The open family: its bodies stay as they are. */
  family: string | null;
  /** Per hall, the people whose seats stay bright; a hall without an entry stays as it is. */
  bright: ReadonlyMap<string, ReadonlySet<string>>;
  /** Everything the pick does not touch steps back. */
  dim: boolean;
};

export const NO_FOCUS: WheelFocus = { self: null, id: null, ties: [], cells: new Set(), family: null, bright: new Map(), dim: false };

/** This many ties of one kind into one cell run together. */
const GATHER = 5;

/** The place a person is drawn from: the hall they were picked in, else their own seat, else their first place. */
export function spotOf(scene: WheelScene, person: string, hall: string | null): SceneSeat | null {
  const list = scene.spots.get(person);
  if (!list) return null;
  return list.find((spot) => spot.hall === hall) ?? list.find((spot) => spot.where === "seat") ?? list[0];
}

export function tieKey(a: string, b: string, type: string): string {
  return a < b ? `${a}|${b}|${type}` : `${b}|${a}|${type}`;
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
    const group = `${spot?.hall ?? scene.body.get(far)?.cell ?? far}|${link.type}|${link.outgoing}`;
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
  for (const cell of scene.cells) if (picked && (cell.pick?.id === picked || cell.id === picked)) cells.add(cell.id);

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

  return { self, id, ties, cells, family: family && model.familyOf[family] ? family : null, bright, dim: self !== null };
}
