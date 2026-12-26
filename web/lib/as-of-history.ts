/**
 * `history.json`: the dated records the "as of" date needs, trimmed from the
 * dataset. web/scripts/build-graph.mjs writes it; the client loads it only
 * when a reader picks a date and hands it to lib/as-of-state.ts.
 */
import type { ChamberPlan } from "./chamber-hall";

export const HISTORY_SCHEMA = "staatsgraaf.history/1";

export type SourceRef = { source: string; retrieved?: string | null } | null;

export type HistoryOrg = { id: string; slug: string; name: string; aliases?: string[]; established?: string; dissolved?: string };
export type HistoryPosition = { id: string; slug: string; title: string; organization: string; type: string };
export type HistoryTenure = { person: string; position: string; start: string | null; end: string | null; acting?: boolean; source: SourceRef };
export type HistoryMembership = {
  person: string;
  organization: string;
  fractie: string | null;
  start: string;
  end: string | null;
  source: SourceRef;
};
export type HistoryPerson = { id: string; slug: string; name: string; image: string | null };
export type HistoryCoalition = {
  id: string;
  government: string;
  name: string;
  parties?: string[];
  start: string;
  end: string | null;
  demissionairSince?: string | null;
  primeMinister?: string | null;
  source: SourceRef;
};
export type HistoryElection = { body: string; date: string; total: number; seats: [string, number][] };

export type History = {
  schema: string;
  organizations: HistoryOrg[];
  positions: HistoryPosition[];
  tenures: HistoryTenure[];
  memberships: HistoryMembership[];
  people: HistoryPerson[];
  coalitions: HistoryCoalition[];
  elections: HistoryElection[];
  plans: ChamberPlan[];
  sources: { id: string; url: string | null; title: string | null }[];
};

type Raw = {
  organizations: readonly (HistoryOrg & { established?: string | null; dissolved?: string | null })[];
  positions: readonly HistoryPosition[];
  tenures: readonly HistoryTenure[];
  memberships: readonly HistoryMembership[];
  people: readonly { id: string; slug: string; name: string }[];
  coalitions: readonly HistoryCoalition[];
  elections: readonly { body: string; date: string; seatsTotal: number; seats: readonly { party: string; seats: number | null }[] }[];
  plans: readonly ChamberPlan[];
  sources: readonly { id: string; url?: string | null; title?: string | null }[];
  portraitOf: (id: string) => string | null;
};

const CHAMBERS = new Set(["org:tweede-kamer", "org:eerste-kamer"]);

const ref = (source: SourceRef): SourceRef => (source ? { source: source.source, retrieved: source.retrieved ?? null } : null);

export function buildHistory(raw: Raw): History {
  const held = new Set(raw.tenures.map((tenure) => tenure.position));
  const positions = raw.positions
    .filter((position) => held.has(position.id))
    .map(({ id, slug, title, organization, type }) => ({ id, slug, title, organization, type }));
  const named = new Set([
    ...raw.tenures.map((tenure) => tenure.person),
    ...raw.memberships.map((membership) => membership.person),
    ...raw.plans.flatMap((plan) => plan.seats.map((seat) => seat.person)),
  ]);
  // Dated bodies, and the ones the cabinet and the halls are drawn from.
  const organizations = raw.organizations
    .filter(
      (org) => org.established || org.dissolved || CHAMBERS.has(org.id) || org.id === "org:regering" || org.id.startsWith("org:ministerie-"),
    )
    .map((org) => ({
      id: org.id,
      slug: org.slug,
      name: org.name,
      ...(org.aliases?.length ? { aliases: org.aliases } : {}),
      ...(org.established ? { established: org.established } : {}),
      ...(org.dissolved ? { dissolved: org.dissolved } : {}),
    }));
  const tenures = raw.tenures.map((tenure) => ({
    person: tenure.person,
    position: tenure.position,
    start: tenure.start ?? null,
    end: tenure.end ?? null,
    ...(tenure.acting ? { acting: true } : {}),
    source: ref(tenure.source),
  }));
  const memberships = raw.memberships.map((membership) => ({
    person: membership.person,
    organization: membership.organization,
    fractie: membership.fractie ?? null,
    start: membership.start,
    end: membership.end ?? null,
    source: ref(membership.source),
  }));
  const coalitions = raw.coalitions.map((entry) => ({
    id: entry.id,
    government: entry.government,
    name: entry.name,
    parties: entry.parties ?? [],
    start: entry.start,
    end: entry.end ?? null,
    demissionairSince: entry.demissionairSince ?? null,
    primeMinister: entry.primeMinister ?? null,
    source: ref(entry.source),
  }));
  const used = new Set(
    [...tenures, ...memberships, ...coalitions, ...raw.plans].map((entry) => entry.source?.source).filter(Boolean),
  );
  return {
    schema: HISTORY_SCHEMA,
    organizations,
    positions,
    tenures,
    memberships,
    people: raw.people.filter((person) => named.has(person.id)).map(({ id, slug, name }) => ({ id, slug, name, image: raw.portraitOf(id) })),
    coalitions,
    elections: raw.elections
      .filter((election) => CHAMBERS.has(election.body))
      .map((election) => ({
        body: election.body,
        date: election.date,
        total: election.seatsTotal,
        seats: election.seats.filter((entry) => entry.seats).map((entry) => [entry.party, entry.seats!] as [string, number]),
      })),
    plans: [...raw.plans],
    sources: raw.sources.filter((source) => used.has(source.id)).map((source) => ({ id: source.id, url: source.url ?? null, title: source.title ?? null })),
  };
}
