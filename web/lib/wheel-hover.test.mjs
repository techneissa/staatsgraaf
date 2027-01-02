import { test } from "node:test";
import assert from "node:assert/strict";

import { BLOOM_CEIL, hoverBloomExtra, MAX_PART_PX, neighborPartOffset, PART_RADIUS } from "./wheel-hover.ts";

test("small marks bloom cleanly while large marks stay unmagnified", () => {
  const tiny = hoverBloomExtra(2.2);
  assert.ok(tiny > 1.2 && tiny < 2.2, `expected modest bloom for tiny mark, got ${tiny}`);
  const total = 2.2 * 1.14 + tiny;
  assert.ok(total >= 3.8 && total <= 4.6, `expected clear hovered radius, got ${total}`);

  assert.equal(hoverBloomExtra(BLOOM_CEIL), 0);
  assert.equal(hoverBloomExtra(12), 0);
  assert.equal(hoverBloomExtra(0.2), 0);
});

test("total hovered radius increases monotonically with base radius (no zoom dip)", () => {
  let prev = 0;
  for (let r = 0.5; r <= 10; r += 0.1) {
    const total = r * 1.14 + hoverBloomExtra(r);
    assert.ok(total > prev, `hovered radius dipped at r=${r.toFixed(1)}: ${total} <= ${prev}`);
    prev = total;
  }
});

test("neighbor parting stays tight, bounded, continuous and zero outside PART_RADIUS", () => {
  const extra = hoverBloomExtra(2.4);
  const close = neighborPartOffset(5.5, 0, extra);
  assert.ok(close !== null);
  assert.ok(close.x > 0 && close.x <= MAX_PART_PX, `expected gentle push, got ${close.x}`);
  assert.equal(close.y, 0);

  // Continuous approach to zero as extraRadius vanishes (no step jump).
  const tinyPush = neighborPartOffset(5.5, 0, 0.05);
  assert.ok(tinyPush !== null && tinyPush.x < 0.1, `expected vanishing push near threshold, got ${tinyPush?.x}`);
  assert.equal(neighborPartOffset(5.5, 0, 0.01), null);

  // Zero displacement at the hovered mark itself and beyond PART_RADIUS.
  assert.equal(neighborPartOffset(0, 0, extra), null);
  assert.equal(neighborPartOffset(PART_RADIUS, 0, extra), null);
  assert.equal(neighborPartOffset(PART_RADIUS + 10, 0, extra), null);

  // Large marks trigger no neighbor parting at all.
  assert.equal(neighborPartOffset(6, 0, hoverBloomExtra(9)), null);
});

test("parting preserves radial order so neighbors never cross or collide", () => {
  const extra = hoverBloomExtra(2.0);
  let prev = 0;
  for (let d = 1; d <= PART_RADIUS + 4; d += 0.5) {
    const offset = neighborPartOffset(d, 0, extra);
    const next = d + (offset ? offset.x : 0);
    assert.ok(next > prev, `order inverted at d=${d}: ${next} <= ${prev}`);
    prev = next;
  }
});
