/**
 * What the data says behind one drawn tie. The wheel draws a gemeenteraad's
 * tie at its gemeente and provinciale staten's at the provincie; a sentence
 * about the tie names the bodies the source names, never their stand-ins.
 */
import type { GraphBundle } from "./graph";
import { WHEEL_VOTERS, wheelResolver, type WheelLinkType } from "./wheel";

export type TieFact = { from: string; to: string; type: WheelLinkType; since: string | null };

/** `near` and `other` are drawn bodies or persons; the tie points from `near` when `outgoing`. */
export function tieFact(
  bundle: Pick<GraphBundle, "nodes" | "edges" | "seatTies">,
  { near, other, type, outgoing }: { near: string; other: string; type: WheelLinkType; outgoing: boolean },
  drawn: ReadonlySet<string>,
): TieFact {
  const resolve = wheelResolver(new Map(bundle.nodes.map((node) => [node.id, node])), drawn);
  const [from, to] = outgoing ? [near, other] : [other, near];
  const seat = bundle.seatTies?.[from]?.find(([organization, kind]) => resolve(organization) === to && (kind === "post") === (type === "holds_post"));
  if (seat) return { from, to: seat[0], type, since: null };
  for (const edge of bundle.edges) {
    if (edge.gone) continue;
    // consists_of runs from the whole to its part, and is drawn as the part's part_of.
    const whole = edge.type === "consists_of";
    if ((whole ? "part_of" : edge.type) !== type) continue;
    const [a, b] = whole ? [edge.to, edge.from] : [edge.from, edge.to];
    if (resolve(a) === from && resolve(b) === to) return { from: a, to: b, type, since: edge.validFrom ?? null };
  }
  return { from: from === WHEEL_VOTERS ? near : from, to, type, since: null };
}
