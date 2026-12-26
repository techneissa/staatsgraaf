import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { buildWheel, WHEEL_VOTERS, wheelLinks } from "./wheel.ts";
import { linkIndex, MAX_STEPS, routeBetween } from "./wheel-route.ts";

const bundle = JSON.parse(readFileSync(new URL("../public/graph.json", import.meta.url), "utf8"));
const drawn = new Set(buildWheel(bundle).cells.flatMap((cell) => [cell.id, ...cell.items.map((item) => item.id), ...(cell.head ? [cell.head.id] : [])]));

test("the routes are searched in the same ties a pick draws", () => {
  const index = linkIndex(bundle, drawn);
  const plain = (links) => links.map(({ other, type, outgoing }) => `${other} ${type} ${outgoing}`).sort();
  for (const id of drawn) assert.deepEqual(plain(index.get(id) ?? []), plain(wheelLinks(bundle, id, drawn).links), id);
});

test("a route is a short, unbroken chain from one body to the other, and the voters are the last resort", () => {
  const route = (from, to) => {
    const steps = routeBetween(bundle, from, to, drawn);
    assert.ok(steps.length > 0 && steps.length <= MAX_STEPS, `${from} to ${to}`);
    assert.equal(steps[0].from, from);
    assert.equal(steps.at(-1).to, to);
    for (let index = 1; index < steps.length; index += 1) assert.equal(steps[index].from, steps[index - 1].to);
    return steps;
  };
  assert.ok(route("org:gemeente-utrecht", "org:gemeente-amersfoort").every((step) => step.to !== WHEEL_VOTERS));
  const [board, chamber] = [bundle.nodes.find((node) => node.subtype === "waterschap").id, "org:tweede-kamer"];
  assert.deepEqual(route(board, chamber).map((step) => step.to), [WHEEL_VOTERS, chamber]);
});
