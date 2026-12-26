/**
 * What the dataset knows about one day. The one rule behind all of them: an
 * unknown date is never treated as a known one. A record only counts for a day
 * it is dated to cover; what it cannot settle stays "unknown", which is not
 * the same as "no".
 *
 * Days are ISO strings (YYYY-MM-DD), so they compare as text.
 */

/** "there": on record that day. "gone": on record that it was not yet, or no longer. "unknown": nothing dated says. */
export type Existence = "there" | "gone" | "unknown";

/**
 * Whether a body existed on `date`. Its founding and end dates settle it; a
 * body without a founding date is there when a dated record (a seat, a post, a
 * relation) covers the day (`proven`), and unknown otherwise.
 */
export function existenceOn(
  body: { established?: string | null; dissolved?: string | null },
  date: string,
  proven = false,
): Existence {
  if (body.established && date < body.established) return "gone";
  if (body.dissolved && date >= body.dissolved) return "gone";
  return body.established || proven ? "there" : "unknown";
}

/**
 * Whether a tenure was held on `date`. A tenure without a start date is never
 * known for a past day. The records write the end as the last day or as the
 * day of the handover, so the end day counts unless a successor starts on it
 * (`successorStarts`).
 */
export function tenureHeldOn(
  tenure: { start?: string | null; end?: string | null },
  date: string,
  successorStarts = false,
): boolean {
  if (!tenure.start || date < tenure.start) return false;
  if (!tenure.end || date < tenure.end) return true;
  return date === tenure.end && !successorStarts;
}

/** Whether a seat in a chamber was held on `date`; the Kamers give the end as the last day. */
export function membershipHeldOn(membership: { start?: string | null; end?: string | null }, date: string): boolean {
  if (!membership.start || date < membership.start) return false;
  return !membership.end || date <= membership.end;
}

/** The cabinet of a government on `date`; on the day of a handover, the new one. */
export function coalitionOn<T extends { government: string; start: string; end?: string | null }>(
  coalitions: readonly T[],
  government: string,
  date: string,
): T | null {
  return coalitions.find((entry) => entry.government === government && entry.start <= date && (!entry.end || date < entry.end)) ?? null;
}

/** A day as the site writes it, dd-MM-yyyy. */
export const writeDay = (iso: string) => iso.split("-").reverse().join("-");

const DAY = 86_400_000;
const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);

/** A new chamber sits within this many days of its election. */
const INSTALL_DAYS = 40;
/** No chamber sits longer than this on one result; an older result means one is missing from the data. */
const TERM_DAYS = 4.5 * 365;
/** Members that start on one day after an election mark the day the new chamber sat. */
const INSTALL_MEMBERS = 3;

/**
 * The election whose result the chamber sat on at `date`, or null when the
 * data does not say: before the first one, or in the weeks between an election
 * and a new chamber whose first day is not on record. `starts` are the start
 * dates of the chamber's memberships.
 */
export function electionOn<T extends { date: string }>(elections: readonly T[], starts: readonly string[], date: string): T | null {
  const past = elections.filter((entry) => entry.date < date).sort((a, b) => a.date.localeCompare(b.date));
  const latest = past.at(-1);
  if (!latest) return null;
  const since = dayNumber(date) - dayNumber(latest.date);
  if (since > TERM_DAYS) return null;
  if (since > INSTALL_DAYS) return latest;
  const counts = new Map<string, number>();
  for (const start of starts) {
    const after = dayNumber(start) - dayNumber(latest.date);
    if (after > 0 && after <= INSTALL_DAYS) counts.set(start, (counts.get(start) ?? 0) + 1);
  }
  const [sat] = [...counts].filter(([, n]) => n >= INSTALL_MEMBERS).sort((a, b) => b[1] - a[1]);
  if (!sat) return null;
  return date >= sat[0] ? latest : (past.at(-2) ?? null);
}

/** A seat of which the data names neither the member nor the fractie. */
export const UNKNOWN_FRACTIE = "__unknown__";

/**
 * Fracties that are on record under a later name. The members keep their
 * membership when the fractie is renamed, so the record of a past day still
 * carries today's name.
 */
export const RENAMED: Record<string, string> = { PRO: "GL-PvdA" };

export type KnownSeat = { person: string; fractie: string };
export type Block = { fractie: string; known: KnownSeat[]; seats: number };

/**
 * The fracties of a chamber on a day: the seats of the election the chamber
 * sat on, with the members on record for the day in them. When a member sits
 * in a fractie the election does not have (a split), the data cannot say which
 * other seats that changed, so every seat without a member on record is then
 * of an unknown fractie.
 *
 * `result` maps a fractie key to its seats; `keyOf` turns a recorded fractie
 * name into such a key.
 */
export function chamberBlocks(
  election: ReadonlyMap<string, number> | null,
  known: readonly KnownSeat[],
  total: number,
  keyOf: (fractie: string) => string,
): Block[] {
  // Every seat on record: the members say it all.
  let result = known.length >= total ? null : election;
  if (result?.has("GL") && result.has("PvdA")) {
    // As many renamed members as both old names had seats together: they sat as one fractie.
    const both = result.get("GL")! + result.get("PvdA")!;
    if (known.filter((seat) => RENAMED[keyOf(seat.fractie)]).length === both) {
      result = new Map([...result].filter(([key]) => key !== "GL" && key !== "PvdA").concat([["GL-PvdA", both]]));
    }
  }
  const blocks = new Map<string, Block>();
  const block = (fractie: string) => {
    let entry = blocks.get(fractie);
    if (!entry) blocks.set(fractie, (entry = { fractie, known: [], seats: 0 }));
    return entry;
  };
  let split = result === null;
  const unplaced: KnownSeat[] = [];
  for (const seat of known) {
    const own = keyOf(seat.fractie);
    const renamed = RENAMED[own];
    if (result?.has(own)) block(own).known.push(seat);
    else if (renamed && result?.has(renamed)) block(renamed).known.push(seat);
    // Renamed, but the election had other names still (GL and PvdA apart): which one is not on record.
    else if (renamed && result) unplaced.push(seat);
    else {
      block(own).known.push(seat);
      split = true;
    }
  }
  for (const entry of blocks.values()) entry.seats = entry.known.length;
  if (result) {
    for (const [fractie, seats] of result) {
      const size = blocks.get(fractie)?.known.length ?? 0;
      if (size > seats) split = true;
    }
  }
  if (result && !split) {
    for (const [fractie, seats] of result) block(fractie).seats = seats;
  }
  const taken = [...blocks.values()].reduce((sum, entry) => sum + entry.seats, 0);
  // Without a split, a renamed member who fits no one block is inside the old names' seats, unnamed.
  const open = total - taken;
  if (open > 0) blocks.set(UNKNOWN_FRACTIE, { fractie: UNKNOWN_FRACTIE, known: split ? unplaced : [], seats: open });
  return [...blocks.values()];
}

/** A bundle without the bodies and relations flagged as not there on its date. */
export function presentOnly<T extends { nodes: readonly { absent?: boolean }[]; edges: readonly { gone?: boolean }[] }>(bundle: T): T {
  return { ...bundle, nodes: bundle.nodes.filter((node) => !node.absent), edges: bundle.edges.filter((edge) => !edge.gone) };
}
