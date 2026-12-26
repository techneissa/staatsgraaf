/**
 * The people part of the graph bundle: the seat blocks of the chambers, their
 * halls, and each seated person's posts elsewhere. web/scripts/build-graph.mjs
 * runs it for today; lib/as-of-state.ts runs it again for a past date.
 * Pure and deterministic.
 */
import type { ChamberSeats, GraphBundle } from "./graph";
import type { HierarchyBundle } from "./hierarchy";
import { isSplinterGroup, partyByDataset } from "./parties";
import { seatOrder, type SeatPerson } from "./seats";

export type PeopleMembership = { person: string; organization: string; fractie?: string | null };
export type PeopleTenure = { person: string; position: string };
export type PeoplePosition = { organization?: string | null; type?: string };
export type PeopleLookup = ReadonlyMap<string, { id: string; name: string; slug: string }>;

/**
 * Seat blocks per chamber from memberships and the sourced party registry, so
 * the canvas can draw the chambers without loading the dataset. Blocks are
 * sorted largest first, then by label.
 *
 * Each block carries its members in seat order. Named gap (workstream S):
 * neither chamber publishes a seat per member, `seatNumber` is null on every
 * membership, so a member gets one of their fractie's seats in the stable
 * order of lib/seats.ts (by surname), never a real chair.
 */
export function buildChambers(
  memberships: readonly PeopleMembership[],
  people: PeopleLookup,
  portraitOf: (id: string) => string | null,
): { chambers: Record<string, ChamberSeats>; seatPeople: Record<string, SeatPerson> } {
  const chambers: Record<string, ChamberSeats> = {};
  const seatPeople: Record<string, SeatPerson> = {};
  const byOrg = new Map<string, PeopleMembership[]>();
  for (const membership of memberships) {
    const list = byOrg.get(membership.organization) ?? [];
    list.push(membership);
    byOrg.set(membership.organization, list);
  }
  for (const [orgId, list] of byOrg) {
    const grouped = new Map<
      string,
      { key: string | null; label: string; color: string | null; splinter: boolean; seats: number; people: { id: string; name: string }[] }
    >();
    for (const membership of list) {
      const fractie = typeof membership.fractie === "string" ? membership.fractie : null;
      const party = fractie !== null ? partyByDataset(fractie) : null;
      const key = party?.key ?? fractie ?? "__none__";
      const entry = grouped.get(key) ?? {
        key: party?.key ?? null,
        label: party?.abbrev ?? fractie ?? "",
        color: party?.color ?? null,
        splinter: fractie !== null && isSplinterGroup(fractie),
        seats: 0,
        people: [],
      };
      entry.seats += 1;
      const person = people.get(membership.person);
      entry.people.push({ id: membership.person, name: person?.name ?? membership.person });
      if (person) seatPeople[person.id] = { name: person.name, slug: person.slug, image: portraitOf(person.id) };
      grouped.set(key, entry);
    }
    const entries = [...grouped.values()]
      .sort((a, b) => b.seats - a.seats || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))
      .map(({ people: members, ...entry }) => ({ ...entry, members: seatOrder(members).map((member) => member.id) }));
    chambers[orgId] = { total: list.length, majority: Math.floor(list.length / 2) + 1, entries };
  }
  return { chambers, seatPeople: Object.fromEntries(Object.keys(seatPeople).sort().map((id) => [id, seatPeople[id]])) };
}

/**
 * The chambers' halls, compact, for the wheel: seat positions in seat pitches
 * as the sourced floor plans lay them out (lib/chamber-hall.ts), the fractie
 * colour of each seat and the person in it.
 */
export function chamberShapesOf(hierarchy: HierarchyBundle): NonNullable<GraphBundle["chamberShapes"]> {
  return Object.fromEntries(
    hierarchy.trees
      .filter((tree) => tree.hall)
      .map((tree) => {
        const hall = tree.hall!;
        const colorOf = new Map(tree.hubs.map((hub) => [hub.id, hub.color ?? null]));
        const colors = [...new Set(hall.seats.map((seat) => colorOf.get(seat.hub) ?? null))];
        return [
          tree.org,
          {
            width: hall.width,
            height: hall.height,
            r: hall.r,
            colors,
            seats: hall.seats.map(
              (seat) => [seat.x, seat.y, colors.indexOf(colorOf.get(seat.hub) ?? null), seat.chair ? 1 : 0] as [number, number, number, number],
            ),
            // Who sits in each seat, in the same order, so the wheel can pick a member by their seat.
            people: hall.seats.map((seat) => seat.person ?? null),
            // The chair at the desk (Tweede Kamer) and the kabinet bench, as the floor plan places them.
            chair: hall.chair ? ([hall.chair.x, hall.chair.y, hall.chair.r, hall.chair.person ?? null] as [number, number, number, string | null]) : null,
            bench: { r: hall.cabinet.r, seats: hall.cabinet.seats.map((seat) => [seat.x, seat.y, seat.person] as [number, number, string]) },
          },
        ];
      }),
  );
}

/**
 * Each person in a hall's posts outside that chamber (a commissie seat, a
 * commissie chair, a post such as burgemeester or minister), so the wheel
 * draws a picked person's ties from their own seat. A commission position is a
 * seat on that body; every other position is a post there. The people on the
 * bench and at the chair's desk who are not seated members get their name and
 * portrait in `hallPeople`.
 */
export function hallPeopleAndTies(
  hierarchy: HierarchyBundle,
  tenures: readonly PeopleTenure[],
  positions: ReadonlyMap<string, PeoplePosition>,
  people: PeopleLookup,
  seatPeople: Readonly<Record<string, SeatPerson>>,
  portraitOf: (id: string) => string | null,
): { hallPeople: Record<string, SeatPerson>; seatTies: Record<string, [string, "member" | "post"][]> } {
  const seatedIn = new Map<string, string>();
  const hallPeople: Record<string, SeatPerson> = {};
  for (const tree of hierarchy.trees) {
    if (!tree.hall) continue;
    for (const seat of tree.hall.seats) if (seat.person) seatedIn.set(seat.person, tree.org);
    const others = [...tree.hall.cabinet.seats.map((seat) => seat.person), tree.hall.chair?.person].filter((id): id is string => Boolean(id));
    for (const id of others) {
      if (!seatedIn.has(id)) seatedIn.set(id, tree.org);
      const person = people.get(id);
      if (person && !seatPeople[id]) hallPeople[id] = { name: person.name, slug: person.slug, image: portraitOf(id) };
    }
  }
  const seatTies: Record<string, [string, "member" | "post"][]> = {};
  for (const tenure of tenures) {
    if (!seatedIn.has(tenure.person)) continue;
    const position = positions.get(tenure.position);
    if (!position?.organization || position.organization === seatedIn.get(tenure.person)) continue;
    const kind = position.type === "commission" ? "member" : "post";
    const ties = (seatTies[tenure.person] ??= []);
    const same = ties.find(([organization]) => organization === position.organization);
    // A chair of a commissie is also a member of it: the post wins.
    if (same) same[1] = same[1] === "post" || kind === "post" ? "post" : "member";
    else ties.push([position.organization, kind]);
  }
  for (const ties of Object.values(seatTies)) ties.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const sorted = <T>(record: Record<string, T>) => Object.fromEntries(Object.keys(record).sort().map((id) => [id, record[id]]));
  return { hallPeople: sorted(hallPeople), seatTies: sorted(seatTies) };
}
