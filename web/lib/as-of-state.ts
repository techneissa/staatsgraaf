/**
 * The state as the dataset knows it on one past day, built in the browser from
 * `history.json` and the graph bundle, with the same code the build runs for
 * today (lib/hierarchy.ts, lib/graph-people.ts). The rules for what a day
 * knows are in lib/as-of.ts.
 *
 * Nothing is removed from the bundle's bodies and relations: they are flagged,
 * so the wheel keeps every body in its place and the reader can compare.
 */
import {
  chamberBlocks,
  coalitionOn,
  electionOn,
  existenceOn,
  membershipHeldOn,
  presentOnly,
  tenureHeldOn,
  UNKNOWN_FRACTIE,
  type Block,
} from "./as-of";
import type { History, HistoryCoalition, HistoryElection, HistoryMembership, HistoryPosition, HistoryTenure } from "./as-of-history";
import { buildChambers, chamberShapesOf, hallPeopleAndTies } from "./graph-people";
import { edgeAlive, type GraphBundle, type PowerMapBundle } from "./graph";
import { buildHierarchy, type HierarchyBundle } from "./hierarchy";
import { partyByDataset, partyKeyForDataset } from "./parties";
import { isCabinetPost, scoreConnections } from "./power-connections";
import { seatOrder } from "./seats";

const CHAMBERS = ["org:tweede-kamer", "org:eerste-kamer"] as const;
/** The seats of a chamber when no election result says: today's numbers. */
const SEATS: Record<string, number> = { "org:tweede-kamer": 150, "org:eerste-kamer": 75 };
/** Stands in for the member of a seat nobody is on record for; never a person id. */
const NOBODY = "zz-unknown:";

export type ChamberOnDate = { id: string; total: number; named: number; election: string | null };

export type AsOfState = {
  date: string;
  /** For the wheel: bodies and relations flagged, chambers and halls as on the day. */
  bundle: GraphBundle;
  /** The same without what was not there, for lists and panels. */
  present: GraphBundle;
  hierarchy: HierarchyBundle;
  cabinet: { name: string; parties: string[]; demissionary: boolean } | null;
  chambers: ChamberOnDate[];
  /** Bewindspersonen on record for the day. */
  ministers: number;
  /** Bodies not there yet or no longer, and bodies no dated record speaks for. */
  gone: number;
  unknown: number;
  /** Tenures that hold on the day. */
  tenures: HistoryTenure[];
  memberships: HistoryMembership[];
  /** Today's holders whose tenure has no start date, by organisation id and by person id. */
  undatedHolders: ReadonlyMap<string, number>;
};

function heldTenures(history: History, positions: ReadonlyMap<string, HistoryPosition>, date: string): HistoryTenure[] {
  // Positions one person holds at a time: a successor who starts on a day takes it that day.
  const startsToday = new Set(history.tenures.filter((tenure) => tenure.start === date).map((tenure) => tenure.position));
  return history.tenures.filter((tenure) =>
    tenureHeldOn(tenure, date, positions.get(tenure.position)?.type !== "commission" && startsToday.has(tenure.position)),
  );
}

function chamberOn(history: History, chamberId: string, date: string) {
  const memberships = history.memberships.filter((membership) => membership.organization === chamberId);
  const election = electionOn<HistoryElection>(
    history.elections.filter((entry) => entry.body === chamberId),
    memberships.map((membership) => membership.start),
    date,
  );
  const held = memberships.filter((membership) => membershipHeldOn(membership, date));
  const total = Math.max(election?.total ?? SEATS[chamberId], held.length);
  const keyOf = (fractie: string) => partyKeyForDataset(fractie) ?? fractie;
  const blocks = chamberBlocks(
    election ? new Map(election.seats) : null,
    held.map((membership) => ({ person: membership.person, fractie: membership.fractie ?? "" })),
    total,
    keyOf,
  );
  return { election, held, total, blocks };
}

export function stateOn(history: History, today: GraphBundle, date: string, unknownLabel: string): AsOfState {
  const positions = new Map(history.positions.map((position) => [position.id, position]));
  const people = new Map(history.people.map((person) => [person.id, person]));
  const portraitOf = (id: string) => people.get(id)?.image ?? null;
  const tenures = heldTenures(history, positions, date);
  const coalition = coalitionOn<HistoryCoalition>(history.coalitions, "org:regering", date);

  // The chambers: blocks per fractie, then one membership per seat, a stand-in where nobody is on record.
  const seated: HistoryMembership[] = [];
  const onDate: ChamberOnDate[] = [];
  /** By chamber and party: the colour of the name a block's members are recorded under, for a party with none. */
  const colors = new Map<string, string>();
  const colorKey = (chamberId: string, name: string) => `${chamberId}|${partyByDataset(name)?.abbrev ?? name}`;
  let empty = 0;
  for (const chamberId of CHAMBERS) {
    const { election, held, total, blocks } = chamberOn(history, chamberId, date);
    const byPerson = new Map(held.map((membership) => [membership.person, membership]));
    for (const block of blocks) {
      const name = blockName(block, unknownLabel);
      const recorded = block.known.map((seat) => partyByDataset(seat.fractie)?.color).find(Boolean);
      if (recorded && block.fractie !== UNKNOWN_FRACTIE) colors.set(colorKey(chamberId, name), recorded);
      for (const seat of block.known) seated.push({ ...byPerson.get(seat.person)!, fractie: name, end: null });
      for (let i = block.known.length; i < block.seats; i += 1) {
        empty += 1;
        seated.push({ person: `${NOBODY}${empty}`, organization: chamberId, fractie: name, start: "", end: null, source: null });
      }
    }
    onDate.push({ id: chamberId, total, named: held.length, election: election?.date ?? null });
  }

  const current = tenures.map((tenure) => ({ ...tenure, end: null }));
  const hierarchy = buildHierarchy({
    snapshot: date,
    organizations: history.organizations,
    // A person's party is today's and undated, so a past day does not show it.
    people: history.people.map(({ id, slug, name }) => ({ id, slug, name })),
    positions: history.positions,
    tenures: current,
    memberships: seated.map((membership) => ({ ...membership, start: membership.start || null })),
    coalitions: coalition ? [{ ...coalition, end: null }] : [],
    sources: history.sources,
    portraitOf,
    partyOf: (name) => partyByDataset(name),
    seatOrder,
    plans: history.plans,
  });
  const realPerson = (id: string | null | undefined) => (id && !id.startsWith(NOBODY) ? id : null);
  for (const tree of hierarchy.trees) {
    for (const hub of tree.hubs) hub.color ||= colors.get(colorKey(tree.org, hub.name)) ?? null;
    const hall = tree.hall;
    if (!hall) continue;
    // Seats of the plan beyond that day's chamber are not drawn; a stand-in is an empty seat.
    hall.seats = hall.seats.filter((seat) => seat.person !== null || seat.chair);
    for (const seat of hall.seats) seat.person = realPerson(seat.person);
    hall.basis = "date";
    hall.asOf = date;
  }

  const built = buildChambers(seated, people, portraitOf);
  for (const [chamberId, chamber] of Object.entries(built.chambers)) {
    for (const entry of chamber.entries) {
      entry.members = (entry.members ?? []).filter((id) => realPerson(id));
      entry.color ??= colors.get(colorKey(chamberId, entry.label)) ?? null;
    }
    // The seats of no known fractie close the row.
    chamber.entries.sort((a, b) => Number(a.label === unknownLabel) - Number(b.label === unknownLabel));
  }
  const { hallPeople, seatTies } = hallPeopleAndTies(hierarchy, tenures, positions, people, built.seatPeople, portraitOf);

  // Which bodies and relations were there.
  const covers = (edge: { validFrom?: string | null; validTo?: string | null }) =>
    Boolean(edge.validFrom && edge.validFrom <= date && (!edge.validTo || date < edge.validTo));
  const proven = new Set<string>();
  for (const tenure of tenures) proven.add(positions.get(tenure.position)?.organization ?? "");
  for (const membership of history.memberships) if (membershipHeldOn(membership, date)) proven.add(membership.organization);
  for (const edge of today.edges) if (covers(edge)) proven.add(edge.from).add(edge.to);
  if (coalition) proven.add(coalition.government);
  for (const chamber of onDate) if (chamber.election) proven.add(chamber.id);
  const dated = new Map(history.organizations.map((org) => [org.id, org]));
  let gone = 0;
  let unknown = 0;
  const nodes = today.nodes.map((node) => {
    if (node.sector === "frame") return node;
    const existence = existenceOn(dated.get(node.id) ?? {}, date, proven.has(node.id));
    if (existence === "gone") {
      gone += 1;
      return { ...node, absent: true };
    }
    if (existence === "unknown") {
      unknown += 1;
      return { ...node, unknown: true };
    }
    return node;
  });
  const absent = new Set(nodes.filter((node) => node.absent).map((node) => node.id));
  const edges = today.edges.map((edge) => {
    if (!edgeAlive(edge, date) || absent.has(edge.from) || absent.has(edge.to)) return { ...edge, gone: true };
    return edge.validFrom ? edge : { ...edge, unknown: true };
  });

  const bundle: GraphBundle = {
    ...today,
    asOf: date,
    nodes,
    edges,
    chambers: built.chambers,
    seatPeople: built.seatPeople,
    chamberShapes: chamberShapesOf(hierarchy),
    hallPeople,
    seatTies,
  };

  const undatedHolders = new Map<string, number>();
  for (const tenure of history.tenures) {
    if (tenure.start || tenure.end) continue;
    for (const id of [positions.get(tenure.position)?.organization, tenure.person]) {
      if (id) undatedHolders.set(id, (undatedHolders.get(id) ?? 0) + 1);
    }
  }
  const ministers = new Set(
    tenures.filter((tenure) => {
      const position = positions.get(tenure.position);
      return position && isCabinetPost(position);
    }).map((tenure) => tenure.person),
  );
  return {
    date,
    bundle,
    present: presentOnly(bundle),
    hierarchy,
    cabinet: coalition
      ? {
          name: coalition.name,
          parties: coalition.parties ?? [],
          demissionary: Boolean(coalition.demissionairSince && coalition.demissionairSince <= date),
        }
      : null,
    chambers: onDate,
    ministers: ministers.size,
    gone,
    unknown,
    tenures,
    memberships: history.memberships.filter((membership) => membershipHeldOn(membership, date)),
    undatedHolders,
  };
}

/** The name a block goes by: as its members are recorded, else the party's short name. */
function blockName(block: Block, unknownLabel: string): string {
  if (block.fractie === UNKNOWN_FRACTIE) return unknownLabel;
  return block.known.find((seat) => partyKeyForDataset(seat.fractie) === block.fractie)?.fractie ?? block.fractie;
}

/**
 * The connections bundle for a past day: the ties from the posts, seats and
 * news on record up to that day, instead of today's.
 */
export function connectionsOn(state: AsOfState, history: History, power: PowerMapBundle): PowerMapBundle {
  const { date } = state;
  const positions = new Map(history.positions.map((position) => [position.id, position]));
  const people: PowerMapBundle["people"] = {};
  const jobs = new Map<string, string>();
  for (const tenure of state.tenures) {
    const title = positions.get(tenure.position)?.title;
    if (title && !jobs.has(tenure.person)) jobs.set(tenure.person, title);
  }
  for (const person of history.people) {
    people[person.id] = { name: person.name, slug: person.slug, job: jobs.get(person.id) ?? null, party: null, image: person.image };
  }
  for (const [id, person] of Object.entries(power.people)) people[id] ??= { ...person, job: null, party: null };
  const bodies: PowerMapBundle["bodies"] = { ...power.bodies };
  for (const node of state.present.nodes) bodies[node.id] = { name: node.name, slug: node.slug, branch: node.branch };

  const tenures = state.tenures.map((tenure, index) => ({ ...tenure, id: `t${index}`, end: null }));
  const memberships = state.memberships.map((membership, index) => ({ ...membership, id: `m${index}`, end: null }));
  const anchors = new Set<string>(memberships.map((membership) => membership.person));
  for (const tenure of tenures) {
    const position = positions.get(tenure.position);
    if (position && isCabinetPost(position)) anchors.add(tenure.person);
  }
  const news = power.news.filter((item) => item.date !== null && item.date <= date);
  for (const item of news) for (const id of item.people) anchors.add(id);
  const links = scoreConnections({
    anchors,
    news: news.map((item) => ({ id: item.id, published: item.date, entities: [...item.people, ...item.bodies] })),
    memberships,
    tenures,
    positions,
    asOf: date,
  });
  const coalition = coalitionOn(history.coalitions, "org:regering", date);
  return {
    ...power,
    powerMap: { ...power.powerMap, people: [], sources: [], since: null },
    people,
    bodies,
    news,
    links,
    kabinet: coalition ? { id: coalition.id, name: coalition.name, start: coalition.start } : null,
  };
}
