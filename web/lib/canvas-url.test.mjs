import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyCanvasState,
  isCalendarDay,
  layerParam,
  parseCanvasUrl,
  parseSelection,
  serializeSelection,
  shownLayersFor,
  validAsOf,
  withParams,
} from "./canvas-url.ts";

const layers = ["regering", "staten-generaal", "decentraal-lokaal"];
const today = "2026-10-05";

test("a selection survives a round trip through the URL", () => {
  const picks = [
    { kind: "org", id: "org:ministerie-van-financien", surface: "graph" },
    { kind: "cluster", id: "cluster:uitvoering:org:ministerie-van-financien", surface: "graph" },
    { kind: "sector", id: "gemeenten", surface: "graph" },
    { kind: "fractie", chamberId: "org:tweede-kamer", index: 3, surface: "graph" },
    { kind: "news", id: "news:abc123", surface: "power" },
    { kind: "topic", id: "topic:zorg", surface: "power" },
  ];
  for (const pick of picks) assert.deepEqual(parseSelection(serializeSelection(pick)), pick);
  assert.deepEqual(parseSelection(serializeSelection({ kind: "person", id: "person:rob-jetten", surface: "graph" })), {
    kind: "person",
    id: "person:rob-jetten",
    surface: "power",
  });
});

test("invalid values are ignored, never trusted", () => {
  assert.equal(parseSelection("<script>"), null);
  assert.equal(parseSelection("org:"), null);
  assert.equal(parseSelection("unknown:thing"), null);
  assert.equal(parseSelection("fractie:org:tweede-kamer#x"), null);
  assert.equal(parseSelection("sector:Not A Sector"), null);
  assert.equal(parseSelection("org:" + "a".repeat(300)), null);
  assert.equal(parseSelection(null), null);
  assert.deepEqual(parseCanvasUrl("?view=hologram&layer=nope&date=2026-02-30&sel=%3Cb%3E", layers, today), {});
});

test("dates must be real days between 1945 and today", () => {
  assert.equal(isCalendarDay("2024-02-29"), true);
  assert.equal(isCalendarDay("2023-02-29"), false);
  assert.equal(validAsOf("1944-12-31", today), false);
  assert.equal(validAsOf("2026-10-06", today), false);
  assert.equal(validAsOf("2026-10-05", today), true);
  assert.equal(validAsOf("1950-01-01", today), true);
});

test("a full state parses back out of the query string", () => {
  const search = "?view=power&layer=regering,decentraal-lokaal&date=2020-01-01&sel=org:ministerie-van-financien";
  assert.deepEqual(parseCanvasUrl(search, layers, today), {
    view: "power",
    shownLayers: ["regering", "decentraal-lokaal"],
    asOf: "2020-01-01",
    sel: { kind: "org", id: "org:ministerie-van-financien", surface: "graph" },
  });
});

test("only known layers count, and an empty list is ignored", () => {
  assert.deepEqual(parseCanvasUrl("?layer=regering,bestaatniet", layers, today).shownLayers, ["regering"]);
  assert.equal(parseCanvasUrl("?layer=bestaatniet", layers, today).shownLayers, undefined);
});

test("the plain page keeps its plain URL, and foreign parameters stay", () => {
  const plain = { view: "graph", shownLayers: null, asOf: null, sel: null };
  assert.equal(applyCanvasState("", plain, layers), "");
  assert.equal(applyCanvasState("?utm=x&sel=org:old", plain, layers), "?utm=x");
  const state = { view: "power", shownLayers: ["regering"], asOf: "2020-01-01", sel: { kind: "org", id: "org:a", surface: "graph" } };
  const out = applyCanvasState("?utm=x", state, layers);
  assert.equal(out, "?utm=x&view=power&layer=regering&date=2020-01-01&sel=org:a");
  assert.deepEqual(parseCanvasUrl(out, layers, today).shownLayers, ["regering"]);
});

test("all layers on is no layer parameter", () => {
  const state = { view: "graph", shownLayers: layers, asOf: null, sel: null };
  assert.equal(applyCanvasState("", state, layers), "");
  assert.equal(shownLayersFor(layers, new Set()), null);
  assert.deepEqual(shownLayersFor(layers, new Set(["regering"])), ["staten-generaal", "decentraal-lokaal"]);
});

test("withParams sets and removes only what it is told to", () => {
  assert.equal(withParams("?utm=x&sel=org:a", { sel: "org:b" }), "?utm=x&sel=org:b");
  assert.equal(withParams("?utm=x&sel=org:a", { sel: null }), "?utm=x");
  assert.equal(withParams("", { view: "power", layer: "regering,staten-generaal" }), "?view=power&layer=regering,staten-generaal");
  assert.equal(withParams("?view=power", { sel: null }), "?view=power");
  assert.equal(withParams("", { sel: null }), "");
});

test("a layer left off is the short form, a few left on is the long one", () => {
  const many = ["a", "b", "c", "d", "e"];
  assert.equal(layerParam(many, ["a", "b", "c", "d"]), "-e");
  assert.equal(layerParam(many, ["a"]), "a");
  assert.deepEqual(parseCanvasUrl("?layer=-e", many, today).shownLayers, ["a", "b", "c", "d"]);
  assert.deepEqual(parseCanvasUrl("?layer=-e,-nope", many, today).shownLayers, ["a", "b", "c", "d"]);
  assert.equal(parseCanvasUrl("?layer=-nope", many, today).shownLayers, undefined);
  assert.equal(parseCanvasUrl("?layer=-a,-b,-c,-d,-e", many, today).shownLayers, undefined);
  assert.equal(applyCanvasState("", { view: "graph", shownLayers: ["a", "b", "c", "d"], asOf: null, sel: null }, many), "?layer=-e");
});

test("today's date is no date, also from a shared link", () => {
  assert.equal(parseCanvasUrl("?date=2026-09-24", [], "2026-09-24").asOf, undefined);
  assert.equal(parseCanvasUrl("?date=2026-09-23", [], "2026-09-24").asOf, "2026-09-23");
});

test("a shared link with a picked fractie keeps the date", () => {
  const sel = { kind: "fractie", chamberId: "org:tweede-kamer", index: 2, surface: "graph" };
  const search = applyCanvasState("", { view: "graph", shownLayers: null, asOf: "2025-10-01", sel }, []);
  const read = parseCanvasUrl(new URL(`https://example.org/${search}`).search, [], "2026-09-24");
  assert.deepEqual([read.sel, read.asOf], [sel, "2025-10-01"]);
});
