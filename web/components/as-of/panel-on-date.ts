/**
 * A panel record as it reads on a past date: office holders, roles and seats
 * from the records that cover the day; news, changes and figures from after it
 * or without a date are left out. The structure (relations, fracties) comes
 * from the graph bundle of the same day.
 */
import type { AsOfState } from "@/lib/as-of-state";
import type { History } from "@/lib/as-of-history";
import { positionEn } from "@/lib/name-gloss";
import type { PanelOrg, PanelPerson, PanelPersonRecord, PanelRecord } from "@/components/panels/panel-data";

/** The colour of the fractie a person is on record in that day, with its name. */
function fractieOfPerson(state: AsOfState, person: string) {
  for (const [chamberId, chamber] of Object.entries(state.bundle.chambers)) {
    const entry = chamber.entries.find((candidate) => candidate.members?.includes(person));
    if (entry) return { chamberId, entry };
  }
  return null;
}

export function recordOnDate(record: PanelRecord, state: AsOfState, history: History): PanelRecord {
  if (record.kind !== "org" && record.kind !== "person") return record;
  const { date } = state;
  const positions = new Map(history.positions.map((position) => [position.id, position]));
  const positionRef = (id: string) => {
    const position = positions.get(id)!;
    return { id, name: position.title, href: `/posities/${position.slug}/`, gloss: positionEn(position.title) };
  };
  const changes = record.changes.filter((change) => change.date <= date);
  const body = (id: string) => state.bundle.nodes.find((node) => node.id === id);

  if (record.kind === "org") {
    const people = new Map(history.people.map((person) => [person.id, person]));
    const holders: PanelOrg["holders"] = state.tenures
      .filter((tenure) => positions.get(tenure.position)?.organization === record.id)
      .flatMap((tenure) => {
        const person = people.get(tenure.person);
        if (!person) return [];
        const fractie = fractieOfPerson(state, person.id);
        const shown: PanelPerson = {
          id: person.id,
          name: person.name,
          href: `/personen/${person.slug}/`,
          portrait: person.image,
          color: fractie?.entry.color ?? null,
          party: fractie?.entry.label ?? null,
        };
        return [{ position: positionRef(tenure.position), person: shown, acting: Boolean(tenure.acting), start: tenure.start }];
      })
      .sort((a, b) => a.position.name.localeCompare(b.position.name, "nl"));
    return {
      ...record,
      holders,
      holderCount: holders.length,
      memberCount: state.memberships.filter((membership) => membership.organization === record.id).length,
      positionCount: 0,
      budget: record.budget?.fiscalYear === Number(date.slice(0, 4)) ? record.budget : null,
      news: [],
      newsCount: 0,
      inTheNews: [],
      changes,
    };
  }

  const roles: PanelPersonRecord["roles"] = state.tenures
    .filter((tenure) => tenure.person === record.id && positions.has(tenure.position))
    .map((tenure) => {
      const organization = body(positions.get(tenure.position)!.organization);
      return {
        position: positionRef(tenure.position),
        organization: organization ? { id: organization.id, name: organization.name, href: `/organisaties/${organization.slug}/` } : null,
        acting: Boolean(tenure.acting),
        start: tenure.start,
      };
    });
  const memberships: PanelPersonRecord["memberships"] = state.memberships
    .filter((membership) => membership.person === record.id)
    .flatMap((membership) => {
      const organization = body(membership.organization);
      if (!organization) return [];
      const fractie = fractieOfPerson(state, record.id);
      const own = fractie?.chamberId === membership.organization ? fractie.entry : null;
      return [
        {
          organization: { id: organization.id, name: organization.name, href: `/organisaties/${organization.slug}/` },
          fractie: own?.label ?? null,
          fractieKey: own?.key ?? null,
          start: membership.start,
        },
      ];
    });
  return {
    ...record,
    // A person's party is today's and has no date; the fractie of the day is under the seats.
    party: null,
    partyKey: null,
    color: fractieOfPerson(state, record.id)?.entry.color ?? null,
    roles,
    memberships,
    news: [],
    newsCount: 0,
    coMentioned: [],
    changes,
  };
}
