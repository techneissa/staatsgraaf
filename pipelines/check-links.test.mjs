import { expect, test } from "bun:test";
import { classify } from "../scripts/check-links.mjs";

// A dead source is a FAIL unless its record has an archived copy; then the fact
// keeps its source and the check only warns. A wrong rule here either hides a
// source that died with no copy, or fails the weekly check on every archived one.
test.each([
  ["404 without archive", { status: 404, error: null }, null, "FAIL"],
  ["404 with archive", { status: 404, error: null }, "https://web.archive.org/web/2026/x", "WARN"],
  ["410 with archive", { status: 410, error: null }, "https://web.archive.org/web/2026/x", "WARN"],
  ["DNS failure without archive", { status: 0, error: "ENOTFOUND" }, null, "FAIL"],
  ["DNS failure with archive", { status: 0, error: "ENOTFOUND" }, "https://web.archive.org/web/2026/x", "WARN"],
])("%s", (_name, result, archiveUrl, level) => {
  const rec = { url: "https://example.nl/a", host: "example.nl", ids: ["src:x"], archiveUrl };
  expect(classify(rec, result).level).toBe(level);
});
