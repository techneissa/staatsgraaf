import { test } from "node:test";
import assert from "node:assert/strict";
import { chamberBlocks, electionOn, existenceOn, tenureHeldOn, UNKNOWN_FRACTIE } from "./as-of.ts";

test("a body is gone before it was founded and after it ended, and unknown without a date", () => {
  const body = { established: "2019-01-01", dissolved: "2023-01-01" };
  assert.deepEqual(
    ["2018-12-31", "2019-01-01", "2022-12-31", "2023-01-01"].map((date) => existenceOn(body, date)),
    ["gone", "there", "there", "gone"],
  );
  assert.equal(existenceOn({}, "2019-01-01"), "unknown");
  assert.equal(existenceOn({}, "2019-01-01", true), "there");
});

test("a holder counts from the first day up to the last, and never without a start", () => {
  const tenure = { start: "2024-07-02", end: "2026-02-23" };
  assert.deepEqual(
    ["2024-07-01", "2024-07-02", "2026-02-23", "2026-02-24"].map((date) => tenureHeldOn(tenure, date)),
    [false, true, true, false],
  );
  // The day a successor starts is theirs.
  assert.equal(tenureHeldOn(tenure, "2026-02-23", true), false);
  assert.equal(tenureHeldOn({ start: null, end: null }, "2026-02-23"), false);
});

test("between an election and the new chamber the previous result still sits", () => {
  const elections = [{ date: "2023-11-22" }, { date: "2025-10-29" }];
  const starts = ["2025-11-12", "2025-11-12", "2025-11-12"];
  assert.equal(electionOn(elections, starts, "2025-11-11")?.date, "2023-11-22");
  assert.equal(electionOn(elections, starts, "2025-11-12")?.date, "2025-10-29");
  // Without that day on record, the data does not say which chamber sat.
  assert.equal(electionOn(elections, [], "2025-11-12"), null);
  assert.equal(electionOn(elections, [], "2023-11-01"), null);
});

test("a fractie the election does not have leaves the other empty seats unknown", () => {
  const result = new Map([["A", 3], ["B", 2]]);
  const seats = (known) => chamberBlocks(result, known, 5, (name) => name).map((block) => [block.fractie, block.known.length, block.seats]);
  assert.deepEqual(seats([{ person: "p1", fractie: "A" }]), [["A", 1, 3], ["B", 0, 2]]);
  assert.deepEqual(seats([{ person: "p1", fractie: "A" }, { person: "p2", fractie: "Split" }]), [
    ["A", 1, 1],
    ["Split", 1, 1],
    [UNKNOWN_FRACTIE, 0, 3],
  ]);
});
