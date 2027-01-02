import type { GlyphClass } from "@/lib/graph";
import { WHEEL_GUTTER, WHEEL_RINGS, type WheelCell } from "@/lib/wheel";
import { hoverBloomExtra } from "@/lib/wheel-hover";
import type { Point } from "@/lib/wheel-lanes";
import { TITLE_BAND, TITLE_INSET, turnTo } from "@/lib/wheel-scene";
import { glyphPath } from "./glyph";
import { graded, mixed, parseColor, rgb, rgba, type Rgb, type WheelPalette } from "./wheel-palette";
import { RIM, type Band, type Body, type Mark, type Seat, type WheelState } from "./wheel-state";
import { WHEEL_VOTERS } from "@/lib/wheel";
import { WHEEL_LINK_STYLE } from "./wheel-styles";
import { arcText, readsAt, textWidth } from "./wheel-text";

/** The view one frame is drawn in: the core's place and the scale, in CSS pixels. */
export type Frame = { ctx: CanvasRenderingContext2D; ratio: number; width: number; height: number; x: number; y: number; s: number; palette: WheelPalette };

export type CoreText = { title: string; sub: string; voters: string };

const HALF_GUTTER = WHEEL_GUTTER / 2;
/** Between two parts of one group: a hairline of ground instead of a drawn line. */
const PART_GAP = 1.4;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (low: number, high: number, value: number) => {
  const t = clamp01((value - low) / (high - low));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * A ring segment with rounded corners and sides that run parallel to the
 * radius they start on, so the gutter between two segments is as wide at the
 * rim as near the core. False when there is no room left between the sides.
 */
function tracePlate(ctx: CanvasPath, x: number, y: number, r0: number, r1: number, a0: number, a1: number, round: number, before: number, after: number): boolean {
  const shift = (inset: number, r: number) => Math.asin(Math.min(0.95, inset / r));
  const o0 = a0 + shift(before, r1);
  const o1 = a1 - shift(after, r1);
  const i0 = a0 + shift(before, r0);
  const i1 = a1 - shift(after, r0);
  if (o1 - o0 < 0.002 || i1 - i0 < 0.002 || r1 - r0 < 0.5) return false;
  const corner = Math.min(round, (r1 - r0) / 2, ((i1 - i0) * r0) / 2);
  const px = (r: number, a: number) => x + Math.cos(a) * r;
  const py = (r: number, a: number) => y + Math.sin(a) * r;
  const outer = corner / r1;
  const inner = corner / r0;
  const s0 = a0 + shift(before, r1 - corner);
  const s1 = a1 - shift(after, r1 - corner);
  const t0 = a0 + shift(before, r0 + corner);
  const t1 = a1 - shift(after, r0 + corner);
  ctx.moveTo(px(r1 - corner, s0), py(r1 - corner, s0));
  ctx.quadraticCurveTo(px(r1, o0), py(r1, o0), px(r1, o0 + outer), py(r1, o0 + outer));
  ctx.arc(x, y, r1, o0 + outer, Math.max(o0 + outer, o1 - outer));
  ctx.quadraticCurveTo(px(r1, o1), py(r1, o1), px(r1 - corner, s1), py(r1 - corner, s1));
  ctx.lineTo(px(r0 + corner, t1), py(r0 + corner, t1));
  ctx.quadraticCurveTo(px(r0, i1), py(r0, i1), px(r0, i1 - inner), py(r0, i1 - inner));
  ctx.arc(x, y, r0, i1 - inner, Math.min(i1 - inner, i0 + inner), true);
  ctx.quadraticCurveTo(px(r0, i0), py(r0, i0), px(r0 + corner, t0), py(r0 + corner, t0));
  ctx.closePath();
  return true;
}

type PlateShape = readonly [r0: number, r1: number, a0: number, a1: number, round: number, before: number, after: number];
type Plates = {
  groups: { shape: PlateShape; branch: WheelCell["branch"]; show: number; pick: number; hover: number }[];
  cells: Map<string, PlateShape>;
};

/** Where every plate is in this frame. A group's extent follows from its cells, so it opens and closes with them. */
function platesOf({ s }: Frame, state: WheelState): Plates {
  const spans = new Map<string, { a0: number; a1: number; r0: number; r1: number; show: number; pick: number; hover: number; branch: WheelCell["branch"]; parts: number }>();
  for (const cell of state.cells.values()) {
    const known = spans.get(cell.scene.group);
    const own = { a0: cell.a0.value, a1: cell.a1.value, r0: cell.r0.value, r1: cell.r1.value, show: cell.show.value, pick: cell.pick.value, hover: cell.hover.value };
    if (!known) spans.set(cell.scene.group, { ...own, branch: cell.scene.branch, parts: 1 });
    else {
      known.a0 = Math.min(known.a0, own.a0);
      known.a1 = Math.max(known.a1, own.a1);
      known.r0 = Math.min(known.r0, own.r0);
      known.r1 = Math.max(known.r1, own.r1);
      known.show = Math.max(known.show, own.show);
      known.pick = Math.min(known.pick, own.pick);
      known.hover = Math.max(known.hover, own.hover);
      known.parts += 1;
    }
  }
  const gutter = HALF_GUTTER * s;
  const cells = new Map<string, PlateShape>();
  for (const cell of state.cells.values()) {
    const group = spans.get(cell.scene.group)!;
    const before = cell.a0.value - group.a0 < 1e-4 ? gutter : PART_GAP * s;
    const after = group.a1 - cell.a1.value < 1e-4 ? gutter : PART_GAP * s;
    cells.set(cell.id, [cell.r0.value * s, cell.r1.value * s, cell.a0.value, cell.a1.value, (group.parts > 1 ? 6 : 9) * s, before, after]);
  }
  return {
    groups: [...spans.values()].map(({ r0, r1, a0, a1, branch, show, pick, hover }) => ({ shape: [r0 * s, r1 * s, a0, a1, 9 * s, gutter, gutter], branch, show, pick, hover })),
    cells,
  };
}

function plate({ ctx, x, y }: Frame, shape: PlateShape, dy = 0): boolean {
  ctx.beginPath();
  return tracePlate(ctx, x, y + dy, ...shape);
}

/**
 * Each plate is graded from its inner to its outer edge, from the lighter to
 * the deeper end of its own hue, and lies a little above the ground.
 */
function paintPlates(frame: Frame, state: WheelState, plates: Plates): void {
  const { ctx, x, y, palette } = frame;
  const { dark, ground } = palette;
  for (const { shape, branch, show } of plates.groups) {
    ctx.globalAlpha = show * (dark ? 0.55 : 0.16);
    ctx.fillStyle = dark ? "rgb(0 0 0)" : rgb(mixed(palette.branch[branch], [40, 30, 20], 0.5));
    if (plate(frame, shape, dark ? 2.5 : 2)) ctx.fill();
    ctx.globalAlpha = show;
    ctx.fillStyle = rgb(mixed(ground, palette.branch[branch], dark ? 0.1 : 0.14));
    if (plate(frame, shape)) ctx.fill();
  }
  for (const cell of state.cells.values()) {
    const show = cell.show.value;
    const shape = plates.cells.get(cell.id)!;
    if (show < 0.01 || !plate(frame, shape)) continue;
    const color = palette.branch[cell.scene.branch];
    const pick = Math.max(cell.pick.value, cell.reach.value * 0.55);
    const hover = cell.hover.value;
    const back = (1 - cell.light.value) * (1 - pick);
    const [r0, r1] = shape;
    const near = (dark ? 0.4 : 0.36) + hover * 0.12 + pick * 0.24 - back * (dark ? 0.2 : 0.17);
    const far = (dark ? 0.15 : 0.13) + hover * 0.08 + pick * 0.16 - back * (dark ? 0.06 : 0.05);
    const light = ctx.createRadialGradient(x, y, r0, x, y, r1);
    light.addColorStop(0, rgb(mixed(ground, graded(color, dark ? 10 : 8, dark ? 0.02 : 0), near)));
    light.addColorStop(0.45, rgb(mixed(ground, color, (near + far) / 2 - 0.02)));
    light.addColorStop(1, rgb(mixed(ground, graded(color, dark ? -16 : -12, dark ? -0.08 : 0), far)));
    ctx.globalAlpha = show;
    ctx.fillStyle = light;
    ctx.fill();
    const edge = ctx.createRadialGradient(x, y, r0, x, y, r1);
    const strength = clamp01((dark ? 0.62 : 0.55) + hover * 0.3 + pick * 0.4 - back * 0.4);
    edge.addColorStop(0, rgba(graded(color, 10, dark ? 0.22 : 0), strength));
    edge.addColorStop(1, rgba(graded(color, -14, 0), strength * (0.32 + pick * 0.6)));
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1 + cell.pick.value * 0.8;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** One light over everything that lies on the ground, from the upper left. */
function paintLight({ ctx, x, y, s, ratio, width, height, palette }: Frame, show: number): void {
  const r = RIM * s;
  const light = ctx.createLinearGradient(x - r * 0.7, y - r * 0.8, x + r * 0.7, y + r * 0.8);
  light.addColorStop(0, palette.dark ? "rgb(255 244 224 / 0.085)" : "rgb(255 255 255 / 0.3)");
  light.addColorStop(0.5, palette.dark ? "rgb(255 244 224 / 0)" : "rgb(255 255 255 / 0)");
  light.addColorStop(1, palette.dark ? "rgb(4 4 16 / 0.3)" : "rgb(70 50 20 / 0.07)");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.globalAlpha = show;
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}

function paintRim({ ctx, x, y, s, palette }: Frame, state: WheelState, show: number): void {
  ctx.globalAlpha = show;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(x, y, RIM * s, 0, Math.PI * 2);
  const strength = (palette.dark ? 0.8 : 0.85) - 0.3 * state.dim.value * (1 - state.rim.value);
  const around = ctx.createLinearGradient(x - RIM * s, y - RIM * s, x + RIM * s, y + RIM * s);
  around.addColorStop(0, rgba(graded(palette.voters, 14, 0.15), strength));
  around.addColorStop(1, rgba(graded(palette.voters, -14, -0.2), strength * 0.7));
  ctx.strokeStyle = around;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  if (state.rim.value > 0.01) {
    // The voters elect this body: the rim lights up where their tie leaves it.
    const half = 0.16 * state.rim.value;
    ctx.beginPath();
    ctx.arc(x, y, RIM * s, state.rimAngle.value - half, state.rimAngle.value + half);
    ctx.strokeStyle = rgba(palette.voters, state.rim.value);
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

const glyphs = new Map<GlyphClass, Path2D>();
const GLYPH_SCALE = 100;
function glyphOf(glyph: GlyphClass): Path2D {
  let path = glyphs.get(glyph);
  if (!path) glyphs.set(glyph, (path = new Path2D(glyphPath(glyph, GLYPH_SCALE))));
  return path;
}

/** Gradients in the glyph's own space, lit from above: one per colour, used by every shape of that colour. */
const faces = new Map<string, CanvasGradient>();
function face(ctx: CanvasRenderingContext2D, color: Rgb, lift: number, dark: boolean): CanvasGradient {
  const step = Math.round(lift * 8) / 8;
  const key = `${color.join()}|${step}|${dark}`;
  let found = faces.get(key);
  if (!found) {
    if (faces.size > 400) faces.clear();
    found = ctx.createLinearGradient(0, -GLYPH_SCALE, 0, GLYPH_SCALE);
    found.addColorStop(0, rgb(graded(color, 10, (dark ? 0.24 : 0.16) + step * (dark ? 0.35 : 0.1))));
    found.addColorStop(1, rgb(graded(color, -12, (dark ? -0.2 : -0.18) + step * (dark ? 0.25 : -0.1))));
    faces.set(key, found);
  }
  return found;
}

/** How strongly a body shows at rest, by rank, in each theme. */
const REST = { dark: [0.55, 0.8, 1], light: [0.6, 0.85, 1] } as const;

function paintBody({ ctx, ratio, palette }: Frame, body: Body, past: number, depth: number): void {
  const show = clamp01(body.show.value);
  const light = body.light.value;
  const { rank, branch } = body.scene;
  const pick = body.pick.value;
  // On a past date a body on record is solid whatever its rank, and one nothing dated speaks for is a pale open shape.
  const hollow = body.hollow.value * (1 - pick);
  const rest = lerp(lerp(REST[palette.dark ? "dark" : "light"][rank], 0.95, past), 0.5, hollow);
  const strength = light < 1 ? lerp(palette.dark ? 0.16 : 0.2, rest, light) : lerp(rest, lerp(1, 0.75, hollow), light - 1);
  const alpha = Math.max(strength, body.hover.value) * show;
  const size = body.ps;
  if (alpha < 0.01 || size < 0.2) return;
  const lift = Math.max(clamp01(light - 1) * 0.6, body.hover.value * 0.7, body.pick.value * 0.8);
  // Across its cell a group of bodies runs from the lighter to the deeper end of its hue.
  const own = palette.branch[branch];
  const color = rank === 0 && depth !== 0 ? graded(own, depth * -16, depth * -0.12) : own;
  // Small shapes are solid; larger ones open up into an outline with a tinted face.
  const open = smooth(5, 13, size) * (1 - past) * (1 - Math.max(body.pick.value, clamp01(light - 1) * 0.7, body.hover.value * 0.6));
  const k = (size / GLYPH_SCALE) * ratio;
  // A capsule lies along its ring; every other shape stands upright, as in the legend.
  const spin = body.scene.glyph === "capsule" ? body.a.value + Math.PI / 2 : 0;
  const cos = Math.cos(spin) * k;
  const sin = Math.sin(spin) * k;
  ctx.setTransform(cos, sin, -sin, cos, body.px * ratio, body.py * ratio);
  ctx.globalAlpha = alpha;
  const { glyph } = body.scene;
  if (open < 0.02 && hollow < 0.02 && (glyph === "dot" || glyph === "small-dot" || glyph === "capsule")) {
    // The many small ones, drawn with shapes a browser needs no outline for: it would build one anew at every scale.
    ctx.fillStyle = ctx.strokeStyle = size > 3 ? face(ctx, color, lift, palette.dark) : rgb(graded(color, 0, lift * (palette.dark ? 0.3 : -0.12)));
    ctx.beginPath();
    if (glyph === "capsule") {
      ctx.lineCap = "round";
      ctx.lineWidth = GLYPH_SCALE * 1.2;
      ctx.moveTo(-GLYPH_SCALE * 0.4, 0);
      ctx.lineTo(GLYPH_SCALE * 0.4, 0);
      ctx.stroke();
    } else {
      ctx.arc(0, 0, GLYPH_SCALE * (glyph === "dot" ? 1 : 0.68), 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  const path = glyphOf(glyph);
  if (open > 0.02 || hollow > 0.02 || body.light.value > 1.02) {
    // Opaque behind the face, so ties end at the shape and do not show through it.
    ctx.fillStyle = rgb(palette.ground);
    ctx.fill(path);
  }
  ctx.globalAlpha = alpha * (1 - open * 0.45) * (1 - hollow);
  ctx.fillStyle = face(ctx, color, lift, palette.dark);
  ctx.fill(path);
  ctx.globalAlpha = alpha;
  const line = Math.max(1.3 * open, Math.min(1.3, Math.max(0.7, size * 0.24)) * hollow);
  if (line > 0.03) {
    ctx.strokeStyle = rgb(color);
    ctx.lineWidth = (line * GLYPH_SCALE) / size;
    ctx.lineJoin = "round";
    ctx.stroke(path);
  }
}

const parsed = new Map<string, Rgb | null>();
function seatColor(value: string | null, seat: Seat, palette: WheelPalette): Rgb {
  if (seat.scene.where === "bench") return palette.voters;
  if (value === null) return palette.muted;
  let color = parsed.get(value);
  if (color === undefined) parsed.set(value, (color = parseColor(value)));
  return color ?? palette.muted;
}

/** A party's colour is drawn as it is on record; one that would sink into the plate gets a fine edge instead. */
function needsEdge(color: Rgb, dark: boolean): boolean {
  const bright = color[0] * 0.3 + color[1] * 0.59 + color[2] * 0.11;
  return dark ? bright < 62 : bright > 205;
}

function paintSeat({ ctx, ratio, palette }: Frame, seat: Seat): void {
  const size = seat.ps;
  const strength = lerp(0.16, 1, clamp01(seat.light.value));
  const alpha = Math.max(strength, seat.hover.value) * clamp01(seat.show.value);
  if (alpha < 0.01 || size < 0.15) return;
  const now = seatColor(seat.scene.color, seat, palette);
  const color = seat.tint.value < 0.999 ? mixed(seatColor(seat.was, seat, palette), now, clamp01(seat.tint.value)) : now;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(seat.px, seat.py, size, 0, Math.PI * 2);
  const hollow = seat.hollow.value;
  if (hollow > 0.01) {
    // Nobody to pick here, so it must not look like a seat that can be picked.
    ctx.strokeStyle = rgba(color, 0.7 * hollow);
    ctx.lineWidth = Math.max(0.6, size * 0.24);
    ctx.stroke();
  }
  if (hollow > 0.99) return;
  ctx.fillStyle = rgba(color, 1 - hollow);
  ctx.fill();
  if (!seat.scene.chair && hollow < 0.5 && size > 1 && needsEdge(color, palette.dark)) {
    ctx.strokeStyle = rgba(palette.ink, 0.27);
    ctx.lineWidth = Math.min(0.8, size * 0.22);
    ctx.stroke();
  }
  if (seat.scene.chair && size > 1.5) {
    ctx.strokeStyle = rgb(palette.ink);
    ctx.lineWidth = Math.max(0.7, size * 0.22);
    ctx.stroke();
  }
}

/** Soft radial glow behind a picked mark, drawn before ribbons so it never washes out arrows. */
function paintHaloGlow({ ctx, ratio, palette }: Frame, mark: Mark): void {
  const pick = mark.pick.value;
  if (pick < 0.01) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const radius = mark.ps + 4.5 - pick;
  ctx.globalAlpha = clamp01(pick) * clamp01(mark.show.value);
  const color = mark.kind === "seat" ? seatColor(mark.scene.color, mark, palette) : palette.branch[mark.scene.branch];
  const glow = ctx.createRadialGradient(mark.px, mark.py, radius * 0.6, mark.px, mark.py, radius * 2.8);
  glow.addColorStop(0, rgba(color, palette.dark ? 0.5 : 0.4));
  glow.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(mark.px, mark.py, radius * 2.8, 0, Math.PI * 2);
  ctx.fill();
}

/** Crisp selection ring around a picked mark, drawn in the foreground pass so ribbon casings never clip it. */
function paintHaloRing({ ctx, ratio, palette }: Frame, mark: Mark): void {
  const pick = mark.pick.value;
  if (pick < 0.01) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const radius = mark.ps + 4.5 - pick;
  ctx.globalAlpha = clamp01(pick) * clamp01(mark.show.value);
  ctx.beginPath();
  ctx.arc(mark.px, mark.py, radius, 0, Math.PI * 2);
  ctx.strokeStyle = rgb(palette.ink);
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

/** Crisp double-contrast ring around a hovered mark, so the active dot or seat reads cleanly in a dense group. */
function paintHoverRing({ ctx, ratio, palette }: Frame, mark: Mark): void {
  const hover = mark.hover.value * (1 - mark.pick.value);
  if (hover < 0.02 || mark.ps < 0.5) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const show = clamp01(mark.show.value);
  const radius = mark.ps + 1.9;
  ctx.beginPath();
  ctx.arc(mark.px, mark.py, radius, 0, Math.PI * 2);
  ctx.globalAlpha = hover * show * (palette.dark ? 0.86 : 0.92);
  ctx.strokeStyle = rgb(palette.ground);
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.globalAlpha = hover * show * 0.78;
  ctx.strokeStyle = rgb(palette.ink);
  ctx.lineWidth = 1.3;
  ctx.stroke();
}

/** The part of a line up to `grown` of its length, cut back by `start` and `end` pixels where it meets a shape. */
function stretch(line: readonly Point[], grown: number, start: number, end: number): Point[] {
  const at = [0];
  for (let index = 1; index < line.length; index += 1) at.push(at[index - 1] + Math.hypot(line[index].x - line[index - 1].x, line[index].y - line[index - 1].y));
  const whole = at[at.length - 1];
  const fit = Math.min(1, (whole * 0.7) / Math.max(0.001, start + end));
  const low = start * fit;
  const high = low + (whole - (start + end) * fit) * grown;
  const point = (distance: number): Point => {
    let index = 1;
    while (index < at.length - 1 && at[index] < distance) index += 1;
    const t = clamp01((distance - at[index - 1]) / (at[index] - at[index - 1] || 1));
    return { x: lerp(line[index - 1].x, line[index].x, t), y: lerp(line[index - 1].y, line[index].y, t) };
  };
  return [point(low), ...line.filter((_, index) => at[index] > low && at[index] < high), point(high)];
}

/** Cut `fromStart` / `fromEnd` CSS pixels off a polyline so a ribbon shaft meets its arrowhead cleanly without poking through. */
function trimPolyline(line: readonly Point[], fromStart: number, fromEnd: number): Point[] {
  if (line.length < 2 || (fromStart <= 0 && fromEnd <= 0)) return [...line];
  const at = [0];
  for (let index = 1; index < line.length; index += 1) at.push(at[index - 1] + Math.hypot(line[index].x - line[index - 1].x, line[index].y - line[index - 1].y));
  const whole = at[at.length - 1];
  if (whole <= fromStart + fromEnd + 0.5) return [];
  const low = Math.max(0, fromStart);
  const high = whole - Math.max(0, fromEnd);
  const point = (distance: number): Point => {
    let index = 1;
    while (index < at.length - 1 && at[index] < distance) index += 1;
    const t = clamp01((distance - at[index - 1]) / (at[index] - at[index - 1] || 1));
    return { x: lerp(line[index - 1].x, line[index].x, t), y: lerp(line[index - 1].y, line[index].y, t) };
  };
  return [point(low), ...line.filter((_, index) => at[index] > low && at[index] < high), point(high)];
}

/** A band along `line`, `wide` pixels at its first point and `thin` at its last. */
function traceRibbon(ctx: CanvasRenderingContext2D, line: readonly Point[], wide: number, thin: number): void {
  const left: Point[] = [];
  const right: Point[] = [];
  line.forEach((point, index) => {
    const a = line[Math.max(0, index - 1)];
    const b = line[Math.min(line.length - 1, index + 1)];
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const half = lerp(wide, thin, index / (line.length - 1)) / 2;
    const nx = (-(b.y - a.y) / length) * half;
    const ny = ((b.x - a.x) / length) * half;
    left.push({ x: point.x + nx, y: point.y + ny });
    right.push({ x: point.x - nx, y: point.y - ny });
  });
  ctx.beginPath();
  left.forEach((point, index) => (index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)));
  right.reverse().forEach((point) => ctx.lineTo(point.x, point.y));
  ctx.closePath();
}

type EndKind = (typeof WHEEL_LINK_STYLE)[keyof typeof WHEEL_LINK_STYLE]["end"];
/** How far back from the tip (in multiples of `headSize`) the ribbon shaft stops so nothing bleeds through hollow or double markers. */
const HEAD_TRIM: Record<EndKind, number> = { filled: 0.75, open: 0.98, double: 1.42, dot: 0.42, ring: 0.74 };
type Strand = {
  band: Band;
  line: Point[];
  shaft: Point[];
  wide: number;
  thin: number;
  headSize: number;
  ink: CanvasGradient;
  alpha: number;
  colors: [Rgb, Rgb];
  far: string;
  near: string;
};

/** Every ribbon of this frame, dimmest/broadest first so highlighted ties sit cleanly on top. */
function strandsOf(frame: Frame, state: WheelState): Strand[] {
  const { ctx, x, y, s, palette } = frame;
  const out: Strand[] = [];
  const branchOf = (id: string) => (id === WHEEL_VOTERS ? null : (state.mark(id)?.scene.branch ?? state.cells.get(id)?.scene.branch ?? null));
  // Narrower on a small wheel, never thinner than reads.
  const scale = Math.min(1.25, Math.max(0.78, s / 0.62));
  const headScale = Math.min(1.22, Math.max(0.86, s / 0.62));
  for (const band of state.bands.values()) {
    band.line = [];
    const grown = clamp01(band.grow.value);
    if (grown < 0.005) continue;
    const whole = state.lineOf(band).map((point) => ({ x: x + point.x * s, y: y + point.y * s }));
    if (whole.length < 2) continue;
    const { ribbon } = band;
    const clear = (id: string) => {
      const mark = state.mark(id);
      return mark ? mark.ps + 4 + mark.pick.value * 2.5 + mark.hover.value * 1.6 : 0;
    };
    const line = stretch(whole, grown, clear(ribbon.near), clear(ribbon.far));
    band.line = line;
    const count = ribbon.ties.length;
    const light = band.light.value;
    const focusLift = clamp01(light - 1);
    const hoverBoost = 1 + 0.18 * focusLift;
    const wide = (3.4 + Math.min(3.4, Math.sqrt(count - 1) * 0.8)) * scale * hoverBoost;
    const thin = (count > 1 ? 2.2 : 1.75) * scale * hoverBoost;
    // Broad where it comes from, fine where it goes.
    const [first, last] = ribbon.outgoing ? [wide, thin] : [thin, wide];
    const headSize = 8.4 * headScale * (1 + 0.16 * focusLift) * (ribbon.outgoing ? smooth(0.65, 1, grown) : smooth(0, 0.25, grown));
    const { end } = WHEEL_LINK_STYLE[ribbon.type];
    const headTrim = headSize > 0.5 ? headSize * HEAD_TRIM[end] : 0;
    const shaft = headTrim > 0 ? trimPolyline(line, ribbon.outgoing ? 0 : headTrim, ribbon.outgoing ? headTrim : 0) : line;
    // Deepen in light mode and brighten in dark mode so ribbons contrast clearly against tinted plates.
    const tone = palette.dark ? 0.18 + focusLift * 0.22 : -0.14 - focusLift * 0.18;
    const colors = [branchOf(ribbon.near), branchOf(ribbon.far)].map((branch) =>
      graded(branch === null ? palette.voters : palette.branch[branch], 0, tone),
    ) as [Rgb, Rgb];
    const ink = ctx.createLinearGradient(whole[0].x, whole[0].y, whole[whole.length - 1].x + 0.01, whole[whole.length - 1].y);
    ink.addColorStop(0.1, rgb(colors[0]));
    ink.addColorStop(0.9, rgb(colors[1]));
    const alpha = (light > 1 ? 1 : lerp(0, 0.92, light)) * Math.min(1, grown * 5) * lerp(1, 0.45, band.doubt.value);
    if (alpha < 0.01) continue;
    out.push({ band, line, shaft, wide: first, thin: lerp(first, last, grown), headSize, ink, alpha, colors, far: ribbon.far, near: ribbon.near });
  }
  return out.sort((a, b) => a.band.light.value - b.band.light.value || Math.max(b.wide, b.thin) - Math.max(a.wide, a.thin));
}

/**
 * The ribbons of the active ties, drawn above plates and background items with
 * a ground-colored casing so every tie stays continuous and cleanly separated
 * from plates, titles and neighboring marks.
 */
function paintStrands({ ctx, ratio, palette }: Frame, strands: readonly Strand[]): void {
  if (strands.length === 0) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const casing = rgb(palette.ground);
  const casingAlpha = palette.dark ? 0.8 : 0.88;
  for (const { shaft, wide, thin, ink, alpha } of strands) {
    if (shaft.length < 2) continue;
    ctx.globalAlpha = alpha * casingAlpha;
    ctx.fillStyle = casing;
    traceRibbon(ctx, shaft, wide + 2.4, thin + 2.4);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = ink;
    traceRibbon(ctx, shaft, wide, thin);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Draw one end marker (arrow, double arrow, dot or ring) with a crisp ground-colored casing behind it. */
function paintMarker(
  ctx: CanvasRenderingContext2D,
  palette: WheelPalette,
  tip: Point,
  ux: number,
  uy: number,
  size: number,
  end: EndKind,
  color: string,
  alpha: number,
): void {
  const ground = rgb(palette.ground);
  const casingAlpha = alpha * (palette.dark ? 0.88 : 0.94);
  ctx.lineJoin = "round";
  if (end === "dot" || end === "ring") {
    ctx.beginPath();
    ctx.arc(tip.x - ux * size * 0.35, tip.y - uy * size * 0.35, size * 0.42, 0, Math.PI * 2);
    ctx.globalAlpha = casingAlpha;
    ctx.strokeStyle = ground;
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = end === "ring" ? ground : color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();
    return;
  }
  const shifts = end === "double" ? [size * 0.68, 0] : [0];
  const trace = (shift: number) => {
    const tx = tip.x - ux * shift;
    const ty = tip.y - uy * shift;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - ux * size - uy * size * 0.56, ty - uy * size + ux * size * 0.56);
    ctx.lineTo(tx - ux * size + uy * size * 0.56, ty - uy * size - ux * size * 0.56);
    ctx.closePath();
  };
  // Draw rear chevron then front chevron, each with its own ground casing so double arrows separate crisply.
  for (const shift of shifts) {
    trace(shift);
    ctx.globalAlpha = casingAlpha;
    ctx.strokeStyle = ground;
    ctx.lineWidth = 3.6;
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = end === "open" ? ground : color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();
  }
}

/** The ends of the ties: arrowheads and cell-edge highlights, always drawn above marks so no arrow is hidden under items. */
function paintEnds(frame: Frame, state: WheelState, strands: readonly Strand[]): void {
  const { ctx, x, y, s, ratio, palette } = frame;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const ground = rgb(palette.ground);
  for (const { band, line, headSize, alpha, colors, far } of strands) {
    const grown = clamp01(band.grow.value);
    const { ribbon } = band;
    const cell = state.cells.get(far);
    const tail = line[line.length - 1];
    if (cell && ribbon.ties.length > 1) {
      // The edge of the far plate lights up along the bodies that are meant.
      const open = smooth(0.7, 1, grown);
      const mid = Math.atan2(tail.y - y, tail.x - x);
      const r = Math.hypot(tail.x - x, tail.y - y);
      let low = 0;
      let high = 0;
      for (const tie of ribbon.ties) {
        const mark = state.mark(tie.far);
        if (!mark) continue;
        const turn = turnTo(mid, mark.a.value);
        low = Math.min(low, turn - (mark.size.value * s) / r);
        high = Math.max(high, turn + (mark.size.value * s) / r);
      }
      if (open > 0.01) {
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(x, y, r, mid + low * open, mid + high * open);
        ctx.globalAlpha = alpha * (palette.dark ? 0.8 : 0.88);
        ctx.strokeStyle = ground;
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = rgb(colors[1]);
        ctx.lineWidth = 2.8;
        ctx.stroke();
      }
    }
    if (headSize < 0.5) continue;
    const { end } = WHEEL_LINK_STYLE[ribbon.type];
    const toward = ribbon.outgoing ? line : [...line].reverse();
    const tip = toward[toward.length - 1];
    let back = toward[toward.length - 2] ?? tip;
    for (let index = toward.length - 2; index >= 0 && Math.hypot(tip.x - back.x, tip.y - back.y) < headSize; index -= 1) back = toward[index];
    const length = Math.hypot(tip.x - back.x, tip.y - back.y) || 1;
    const ux = (tip.x - back.x) / length;
    const uy = (tip.y - back.y) / length;
    const color = rgb(ribbon.outgoing ? colors[1] : colors[0]);
    paintMarker(ctx, palette, tip, ux, uy, headSize, end, color, alpha);
  }
  // Only the tie that is pointed at shows its last stretch to one body of many.
  for (const { tie, grow } of state.branches.values()) {
    const mark = state.mark(tie.far);
    const g = clamp01(grow.value);
    if (!mark || g < 0.01) continue;
    const strand = strands.find(({ band }) => band.ribbon.ties.some((entry) => entry.key === tie.key));
    const pick = state.mark(tie.near);
    const from = strand ? strand.line[strand.line.length - 1] : pick ? { x: pick.px, y: pick.py } : null;
    if (!from) continue;
    const line = stretch([from, { x: mark.px, y: mark.py }], g, strand ? 0 : (pick?.ps ?? 0) + 5, mark.ps + 4 + mark.hover.value * 1.6);
    const color = rgb(graded(palette.branch[mark.scene.branch], 0, palette.dark ? 0.3 : -0.22));
    const dx = line[1].x - line[0].x;
    const dy = line[1].y - line[0].y;
    const len = Math.hypot(dx, dy);
    const end = WHEEL_LINK_STYLE[tie.type].end;
    const hasMarker = tie.outgoing && g > 0.25 && len > 4;
    const markerSize = 6.8 * g;
    const shaftEnd = hasMarker ? Math.max(0, len - markerSize * HEAD_TRIM[end]) : len;
    if (shaftEnd > 0.5 && len > 0.5) {
      const ex = line[0].x + (dx / len) * shaftEnd;
      const ey = line[0].y + (dy / len) * shaftEnd;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(line[0].x, line[0].y);
      ctx.lineTo(ex, ey);
      ctx.globalAlpha = g * (palette.dark ? 0.85 : 0.9);
      ctx.strokeStyle = ground;
      ctx.lineWidth = 4.6;
      ctx.stroke();
      ctx.globalAlpha = g;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    if (hasMarker) paintMarker(ctx, palette, line[1], dx / len, dy / len, markerSize, end, color, g);
  }
  ctx.globalAlpha = 1;
}

/** Curved names: on screen at one size, and there only while their lane has the room. They fade with it, they never pop. */
function paintTitles(frame: Frame, state: WheelState): void {
  const { ctx, x, y, s, ratio, palette } = frame;
  state.readable.clear();
  const draw = (id: string, text: string, count: number | null, { a0, a1, r, lane }: { a0: number; a1: number; r: number; lane: number }, base: number, weight: number, color: Rgb, alpha: number, spacing: number, aside = 0) => {
    const width = textWidth(ctx, text, weight, palette.font);
    const letters = [...text].length - 1;
    const length = (a1 - a0 - 2 * Math.abs(aside)) * r * s - 10;
    // The smallest size that still reads, up to the size asked for, in the room there is.
    const size = Math.round(Math.min(base, (lane * s) / 1.05, (length - letters * spacing) / width) * 4) / 4;
    const least = Math.min(base, 8.6);
    const fits = smooth(least * 0.96, least, size) * alpha;
    if (size >= least) state.readable.add(id);
    if (fits < 0.01) return;
    ctx.globalAlpha = fits;
    const mid = (a0 + a1) / 2 + aside;
    const at = { x, y, r: r * s, weight, family: palette.font, size, color: rgb(color) };
    if (count === null) return arcText(ctx, ratio, text, { ...at, mid, spacing });
    // The number joins in when there is room for it, and the name makes way.
    const tail = ` ${count}`;
    const extra = textWidth(ctx, tail, 500, palette.font) * size;
    const more = smooth(1, 1.03, length / (width * size + extra));
    // The number reads the way its name does, also where the two lie on either side of the turning point.
    const way = readsAt(mid);
    arcText(ctx, ratio, text, { ...at, way, mid: mid - (way * extra * more) / 2 / (r * s), spacing });
    if (more < 0.02) return;
    ctx.globalAlpha = fits * more * 0.65;
    arcText(ctx, ratio, tail, { ...at, way, weight: 500, mid: mid + (way * (width * size + extra * (1 - more))) / 2 / (r * s) });
  };
  for (const title of state.titles.values()) {
    const { scene } = title;
    const wedge = scene.branch === null;
    const color = scene.branch === null ? palette.muted : mixed(palette.branch[scene.branch], palette.muted, 0.55);
    const back = scene.branch === null ? 0.25 : 0.5;
    draw(scene.id, scene.text, null, { a0: title.a0.value, a1: title.a1.value, r: title.r.value, lane: scene.lane }, wedge ? 12 : 9.75, wedge ? 650 : 600, color, title.show.value * (1 - back * state.dim.value) * (1 - title.yields.value), wedge ? 0.3 : 0.1);
  }
  const reached = new Set<string>();
  for (const cell of state.cells.values()) if (cell.reach.target > 0) reached.add(cell.id);
  for (const cell of state.cells.values()) {
    if (!cell.scene.named) continue;
    const back = 1 - cell.light.value;
    const lit = Math.max(cell.pick.value, cell.hover.value, reached.has(cell.id) ? back : 0);
    const color = mixed(palette.branch[cell.scene.branch], palette.ink, 0.2 + 0.7 * (Math.round(lit * 6) / 6));
    draw(
      cell.id,
      cell.scene.title,
      cell.scene.count,
      { a0: cell.a0.value, a1: cell.a1.value, r: cell.r1.value - TITLE_INSET, lane: TITLE_BAND },
      10.5,
      650,
      color,
      cell.show.value * lerp(1, 0.5, back * (1 - lit)),
      0,
      cell.name.value,
    );
  }
  ctx.globalAlpha = 1;
}

function paintRimText(frame: Frame, text: string, show: number): void {
  const { ctx, x, y, s, ratio, palette } = frame;
  const size = 11;
  for (const mid of [-Math.PI / 2, Math.PI / 2]) {
    const at = { x, y, r: RIM * s, mid, size, weight: 700, family: palette.font, spacing: 0.4 };
    ctx.globalAlpha = show;
    arcText(ctx, ratio, text, { ...at, color: rgb(palette.ground), halo: 8 });
    arcText(ctx, ratio, text, { ...at, color: rgb(mixed(palette.voters, palette.ink, 0.45)) });
  }
  ctx.globalAlpha = 1;
}

function paintCoreGlow({ ctx, x, y, s, ratio, palette }: Frame, show: number): void {
  const r = WHEEL_RINGS.core * s;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.globalAlpha = show;
  const halo = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 1.35);
  halo.addColorStop(0, rgba(palette.voters, palette.dark ? 0.26 : 0.18));
  halo.addColorStop(1, rgba(palette.voters, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function paintCore({ ctx, x, y, s, ratio, palette }: Frame, text: CoreText, show: number): void {
  const r = WHEEL_RINGS.core * s;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.globalAlpha = show;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = rgb(palette.surface);
  ctx.fill();
  ctx.strokeStyle = rgba(palette.voters, 0.75);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  const size = Math.round(Math.min(17, (r * 1.62) / textWidth(ctx, text.title, 750, palette.font)) * 4) / 4;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const sub = smooth(6.5, 7.5, size);
  ctx.fillStyle = rgb(palette.ink);
  ctx.font = `750 ${size}px ${palette.font}`;
  ctx.fillText(text.title, x, y - size * 0.55 * sub);
  ctx.fillStyle = rgb(palette.muted);
  ctx.globalAlpha = show * sub;
  ctx.font = `450 ${size * 0.78}px ${palette.font}`;
  ctx.fillText(text.sub, x, y + size * 0.62);
  ctx.globalAlpha = 1;
}

/** Where a body is across its cell, from -0.5 at the inner edge to 0.5 at the outer, in steps. */
function depthOf(state: WheelState, { scene, r }: Body): number {
  const cell = state.cells.get(scene.cell);
  if (!cell) return 0;
  const t = (r.value - cell.r0.value) / (cell.r1.value - cell.r0.value || 1);
  return Math.round(clamp01(t) * 8) / 8 - 0.5;
}

/** A soft light behind a body the pick is tied to, so the far ends are the first thing seen. */
function paintGlow({ ctx, ratio, palette }: Frame, mark: Mark, few: number): void {
  const lit = clamp01(mark.light.value - 1) * (1 - mark.pick.value) * few;
  if (lit < 0.02 || mark.ps < 0.5) return;
  const color = mark.kind === "seat" ? seatColor(mark.scene.color, mark, palette) : palette.branch[mark.scene.branch];
  const r = mark.ps + 9;
  const glow = ctx.createRadialGradient(mark.px, mark.py, mark.ps * 0.5, mark.px, mark.py, r);
  glow.addColorStop(0, rgba(color, 0.7));
  glow.addColorStop(1, rgba(color, 0));
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.globalAlpha = lit * (palette.dark ? 1 : 0.45);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(mark.px, mark.py, r, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Apply a mark's gentle hover-parting offset while keeping it safely inside its
 * own cell and clear of its curved cell title.
 */
function applyParting(mark: Mark, state: WheelState, frame: Frame): void {
  const cell = state.cells.get(mark.kind === "body" ? mark.scene.cell : mark.scene.hall);
  if (!cell) {
    mark.px = mark.bx + mark.ox.value;
    mark.py = mark.by + mark.oy.value;
    return;
  }
  const rim = cell.r1.value - (cell.scene.named ? TITLE_BAND - 1 : 0);
  const baseX = mark.bx - frame.x;
  const baseY = mark.by - frame.y;
  const rBase = Math.hypot(baseX, baseY);
  const aBase = Math.atan2(baseY, baseX);
  const relX = baseX + mark.ox.value;
  const relY = baseY + mark.oy.value;
  const edge = mark.ps + 1.5;
  // Never pull a boundary mark inward past its own resting position, so clamping is identity at (0, 0).
  const minR = Math.min(rBase, cell.r0.value * frame.s + edge);
  const maxR = Math.max(rBase, rim * frame.s - edge);
  const r = Math.min(maxR, Math.max(minR, Math.hypot(relX, relY)));
  const mid = (cell.a0.value + cell.a1.value) / 2;
  const baseHalf = Math.abs(turnTo(mid, aBase));
  const half = Math.max(baseHalf, (cell.a1.value - cell.a0.value) / 2 - (edge + 1.5) / Math.max(1, r));
  const a = mid + Math.min(half, Math.max(-half, turnTo(mid, Math.atan2(relY, relX))));
  mark.px = frame.x + Math.cos(a) * r;
  mark.py = frame.y + Math.sin(a) * r;
}

/** One frame. `show` is the first appearance of what has no place in the scene: the rim and the core. */
export function paintWheel(frame: Frame, state: WheelState, text: CoreText, show: number): void {
  const { ctx, x, y, s, ratio, width, height } = frame;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  paintRim(frame, state, show);
  const plates = platesOf(frame, state);
  const front: Mark[] = [];
  // Where every mark is in this frame; off-screen ones keep their place but are not drawn.
  const visible = (mark: Mark) => mark.px > -30 && mark.py > -30 && mark.px < width + 30 && mark.py < height + 30;
  for (const map of [state.bodies, state.seats] as const) {
    for (const mark of map.values()) {
      const r = mark.r.value * s;
      mark.px = mark.bx = x + Math.cos(mark.a.value) * r;
      mark.py = mark.by = y + Math.sin(mark.a.value) * r;
      const chair = mark.kind === "seat" && mark.scene.chair ? 1.12 : 1;
      const basePs = mark.size.value * s * chair * clamp01(mark.show.value);
      const lift = 1 + 0.14 * mark.hover.value + 0.22 * mark.pick.value;
      mark.ps = basePs * lift + hoverBloomExtra(basePs) * mark.bloom.value;
      if (Math.abs(mark.ox.value) > 0.01 || Math.abs(mark.oy.value) > 0.01) applyParting(mark, state, frame);
    }
  }
  const strands = strandsOf(frame, state);
  const passiveStrands = strands.filter(({ band }) => band.light.value <= 1.05);
  const activeStrands = strands.filter(({ band }) => band.light.value > 1.05);

  paintPlates(frame, state, plates);
  paintLight(frame, show);
  paintCoreGlow(frame, show);
  paintRimText(frame, text.voters, show);
  paintTitles(frame, state);

  for (const map of [state.bodies, state.seats] as const) {
    for (const mark of map.values()) {
      if (!visible(mark)) continue;
      if (mark.light.value > 1.02 || mark.pick.value > 0.02 || mark.hover.value > 0.02) front.push(mark);
      else if (mark.kind === "body") paintBody(frame, mark, state.past.value, depthOf(state, mark));
      else paintSeat(frame, mark);
    }
  }
  front.sort((a, b) => a.pick.value - b.pick.value || a.hover.value - b.hover.value);
  const few = 1 - smooth(12, 60, state.focus.ties.length);
  for (const mark of front) paintGlow(frame, mark, few);
  for (const mark of front) paintHaloGlow(frame, mark);
  // Ties sit above plates, titles, dimmed items and glows so they are never buried.
  paintStrands(frame, passiveStrands);
  // Core disc sits crisp above nearby glows and inner-lane casings, while active ties and arrowheads stay on top.
  paintCore(frame, text, show);
  for (const mark of front) {
    paintHaloRing(frame, mark);
    if (mark.kind === "body") paintBody(frame, mark, state.past.value, depthOf(state, mark));
    else paintSeat(frame, mark);
    paintHoverRing(frame, mark);
  }
  // Hovered/followed ties and all arrowheads sit above every mark so direction is always legible.
  paintStrands(frame, activeStrands);
  paintEnds(frame, state, strands);
}
