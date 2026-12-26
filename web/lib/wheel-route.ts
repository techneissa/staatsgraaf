/**
 * How two bodies are connected: the shortest chain of ties in the data from
 * one to the other. It says that the chain exists, not that anyone has a say
 * over anyone along it.
 */
import type { GraphBundle } from "./graph";
import { ribbonsOf, tieKey, type FocusTie, type WheelFocus } from "./wheel-focus";
import type { WheelScene } from "./wheel-scene";
import { WHEEL_VOTERS, wheelResolver, type WheelLink, type WheelLinkType } from "./wheel";

export type RouteStep = { from: string; to: string; type: WheelLinkType; /** The tie points from `from` to `to`. */ outgoing: boolean; unknown?: boolean };

/** Between chains of one length, the ties that say most about the state's structure go first. */
const RANK: WheelLinkType[] = ["part_of", "oversees", "accountable_to", "elects", "appoints", "confirms", "advises", "joint_arrangement_member", "member_of", "holds_post"];

/** A longer chain exists between almost any two bodies and explains nothing. */
export const MAX_STEPS = 4;

type Links = ReadonlyMap<string, readonly WheelLink[]>;
const indexes = new WeakMap<ReadonlySet<string>, { edges: object; links: Links }>();

/** Every drawn body's ties, by the rules of `wheelLinks`: one tie per pair, the first the data gives. */
export function linkIndex(bundle: Pick<GraphBundle, "nodes" | "edges" | "asOf">, drawn: ReadonlySet<string>): Links {
  const known = indexes.get(drawn);
  if (known?.edges === bundle.edges) return known.links;
  const resolve = wheelResolver(new Map(bundle.nodes.map((node) => [node.id, node])), drawn);
  const found = new Map<string, Map<string, WheelLink>>();
  const add = (id: string | null, other: string | null, type: WheelLinkType, outgoing: boolean, unknown?: boolean) => {
    if (!id || !other || id === other) return;
    let links = found.get(id);
    if (!links) found.set(id, (links = new Map()));
    const known = links.get(other);
    if (known && !(known.unknown && !unknown)) return;
    links.set(other, { other, type, outgoing, ...(unknown ? { unknown: true } : {}) });
  };
  for (const edge of bundle.edges) {
    if (edge.gone) continue;
    const whole = edge.type === "consists_of";
    const type = (whole ? "part_of" : edge.type) as WheelLinkType;
    if (!RANK.includes(type)) continue;
    const from = resolve(edge.from);
    const to = resolve(edge.to);
    add(from, to, type, !whole, edge.unknown);
    add(to, from, type, whole, edge.unknown);
  }
  const undated = bundle.asOf !== undefined;
  const absent = new Set(bundle.nodes.filter((node) => node.absent).map((node) => node.id));
  for (const node of bundle.nodes) if (node.parent && drawn.has(node.id) && !absent.has(node.parent)) add(node.id, resolve(node.parent), "part_of", true, undated);
  for (const node of bundle.nodes) if (node.parent && drawn.has(node.parent) && !node.absent) add(node.parent, resolve(node.id), "part_of", false, undated);
  const links = new Map(
    [...found].map(([id, own]) => [id, [...own.values()].sort((a, b) => Number(Boolean(a.unknown)) - Number(Boolean(b.unknown)) || RANK.indexOf(a.type) - RANK.indexOf(b.type) || (a.other < b.other ? -1 : 1))] as const),
  );
  indexes.set(drawn, { edges: bundle.edges, links });
  return links;
}

/** The steps from one drawn body to another; empty when the data holds no short chain. */
export function routeBetween(bundle: Pick<GraphBundle, "nodes" | "edges" | "asOf">, from: string, to: string, drawn: ReadonlySet<string>): RouteStep[] {
  if (from === to) return [];
  const links = linkIndex(bundle, drawn);
  const search = (voters: boolean): RouteStep[] | null => {
    const came = new Map<string, RouteStep | null>([[from, null]]);
    let edge = [from];
    for (let length = 0; length < MAX_STEPS && edge.length > 0 && !came.has(to); length += 1) {
      const next: string[] = [];
      for (const id of edge) {
        for (const { other, type, outgoing, unknown } of links.get(id) ?? []) {
          if (came.has(other) || (other === WHEEL_VOTERS && !voters)) continue;
          came.set(other, { from: id, to: other, type, outgoing, ...(unknown ? { unknown } : {}) });
          next.push(other);
        }
      }
      edge = next;
    }
    if (!came.has(to)) return null;
    const steps: RouteStep[] = [];
    for (let step = came.get(to); step; step = came.get(step.from)) steps.unshift(step);
    return steps;
  };
  // The same voters elect hundreds of bodies: that two are elected by them is the last thing to say, not the first.
  return search(false) ?? search(true) ?? [];
}

/** The route as a focus: its bodies light up one after the other, from the pick on. */
export function routeFocus(scene: WheelScene, focus: WheelFocus, steps: readonly RouteStep[], goal: string): WheelFocus {
  const ties: FocusTie[] = steps.map(({ from, to, type, outgoing, unknown }, index) => ({
    key: tieKey(from, to, type),
    type,
    from: outgoing ? from : to,
    to: outgoing ? to : from,
    near: from,
    far: to,
    other: to,
    own: from,
    outgoing,
    unknown,
    gathered: false,
    after: index > 0 ? tieKey(steps[index - 1].from, steps[index - 1].to, steps[index - 1].type) : null,
  }));
  return { ...focus, ties, ribbons: ribbonsOf(scene, ties), goal, bright: new Map(), dim: true };
}
