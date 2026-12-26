import type { GlyphClass } from "@/lib/graph";
import { WHEEL_GUTTER, WHEEL_RINGS, type WheelCell } from "@/lib/wheel";
import { firstPart, pointOn, tieCurve, trimmed, type Curve } from "@/lib/wheel-curve";
import { TITLE_BAND, turnTo } from "@/lib/wheel-scene";
import { glyphPath } from "./glyph";
import { mixed, parseColor, rgb, rgba, type Rgb, type WheelPalette } from "./wheel-palette";
import { RIM, type Body, type Mark, type Seat, type Tie, type WheelState } from "./wheel-state";
import { WHEEL_LINK_STYLE } from "./wheel-styles";
import { arcText, textWidth } from "./wheel-text";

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
function tracePlate(ctx: CanvasRenderingContext2D, x: number, y: number, r0: number, r1: number, a0: number, a1: number, round: number, before: number, after: number): boolean {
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
  ctx.beginPath();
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

function paintPlates({ ctx, x, y, s, palette }: Frame, state: WheelState): void {
  const { dark } = palette;
  // A group's extent follows from its cells, so it opens and closes with them.
  const groups = new Map<string, { a0: number; a1: number; r0: number; r1: number; show: number; hover: number; pick: number; branch: WheelCell["branch"]; parts: number }>();
  for (const cell of state.cells.values()) {
    const known = groups.get(cell.scene.group);
    const a0 = cell.a0.value;
    const a1 = cell.a1.value;
    if (!known) {
      groups.set(cell.scene.group, { a0, a1, r0: cell.r0.value, r1: cell.r1.value, show: cell.show.value, hover: cell.hover.value, pick: cell.pick.value, branch: cell.scene.branch, parts: 1 });
      continue;
    }
    known.a0 = Math.min(known.a0, a0);
    known.a1 = Math.max(known.a1, a1);
    known.r0 = Math.min(known.r0, cell.r0.value);
    known.r1 = Math.max(known.r1, cell.r1.value);
    known.show = Math.max(known.show, cell.show.value);
    known.hover = Math.max(known.hover, cell.hover.value);
    known.pick = Math.min(known.pick, cell.pick.value);
    known.parts += 1;
  }
  for (const group of groups.values()) {
    if (group.parts === 1) continue;
    const color = palette.branch[group.branch];
    if (!tracePlate(ctx, x, y, group.r0 * s, group.r1 * s, group.a0, group.a1, 9 * s, HALF_GUTTER * s, HALF_GUTTER * s)) continue;
    ctx.globalAlpha = group.show;
    ctx.fillStyle = rgba(color, dark ? 0.07 : 0.09);
    ctx.fill();
  }
  for (const cell of state.cells.values()) {
    const show = cell.show.value;
    const group = groups.get(cell.scene.group)!;
    if (show < 0.01) continue;
    const color = palette.branch[cell.scene.branch];
    const before = cell.a0.value - group.a0 < 1e-4 ? HALF_GUTTER : PART_GAP;
    const after = group.a1 - cell.a1.value < 1e-4 ? HALF_GUTTER : PART_GAP;
    const r0 = cell.r0.value * s;
    const r1 = cell.r1.value * s;
    if (!tracePlate(ctx, x, y, r0, r1, cell.a0.value, cell.a1.value, (group.parts > 1 ? 6 : 9) * s, before * s, after * s)) continue;
    const hover = cell.hover.value;
    const pick = cell.pick.value;
    const back = 1 - cell.light.value;
    // Lit from its inner edge, the same in every ring: depth, and no ring louder than another.
    const base = (dark ? 0.13 : 0.15) + hover * 0.09 + pick * 0.13 - back * 0.035 * (1 - pick);
    const light = ctx.createRadialGradient(x, y, r0, x, y, r1);
    light.addColorStop(0, rgba(color, base * 1.45));
    light.addColorStop(1, rgba(color, base * 0.62));
    ctx.globalAlpha = show;
    ctx.fillStyle = light;
    ctx.fill();
    const edge = clamp01((dark ? 0.2 : 0.28) + hover * 0.35 + pick * 0.65 - back * 0.08);
    ctx.strokeStyle = rgba(color, edge);
    ctx.lineWidth = 1 + pick * 0.8;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function paintRim({ ctx, x, y, s, palette }: Frame, state: WheelState, show: number): void {
  ctx.globalAlpha = show;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(x, y, RIM * s, 0, Math.PI * 2);
  ctx.strokeStyle = rgba(palette.voters, 0.55 - 0.2 * state.dim.value * (1 - state.rim.value));
  ctx.lineWidth = 1.2;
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

/** How strongly a body shows at rest, by rank, in each theme. */
const REST = { dark: [0.55, 0.8, 1], light: [0.6, 0.85, 1] } as const;

function paintBody({ ctx, ratio, palette }: Frame, body: Body, past: number): void {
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
  const color = palette.branch[branch];
  const lift = Math.max(clamp01(light - 1) * 0.35, body.hover.value * 0.5, body.pick.value * 0.6);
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
    ctx.fillStyle = ctx.strokeStyle = rgb(mixed(color, palette.dark ? [255, 255, 255] : [0, 0, 0], lift * 0.35));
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
  ctx.fillStyle = rgba(mixed(color, palette.dark ? [255, 255, 255] : [0, 0, 0], lift * 0.35), (1 - open * 0.62) * (1 - hollow));
  ctx.fill(path);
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
  // A party colour too close to the ground gets some light, so its seats can be seen.
  if (!color) return palette.muted;
  const bright = color[0] * 0.3 + color[1] * 0.59 + color[2] * 0.11;
  if (palette.dark && bright < 70) return mixed(color, [255, 255, 255], ((70 - bright) / 70) * 0.45);
  if (!palette.dark && bright > 200) return mixed(color, [0, 0, 0], ((bright - 200) / 55) * 0.3);
  return color;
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
  if (seat.scene.chair && size > 1.5) {
    ctx.strokeStyle = rgb(palette.ink);
    ctx.lineWidth = Math.max(0.7, size * 0.22);
    ctx.stroke();
  }
}

function paintHalo({ ctx, ratio, palette }: Frame, mark: Mark): void {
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
  ctx.beginPath();
  ctx.arc(mark.px, mark.py, radius, 0, Math.PI * 2);
  ctx.strokeStyle = rgb(palette.ink);
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

/** The curve of a tie as things stand now, in wheel units, from the end it grows from. */
export function curveOf(state: WheelState, { tie }: Tie): { curve: Curve; branch: [WheelCell["branch"] | null, WheelCell["branch"] | null] } | null {
  const near = state.end(tie.near, state.middle(tie.far, tie.near));
  const far = near && state.end(tie.far, near);
  if (!near || !far) return null;
  const cell = state.cells.get(state.bodies.get(tie.far)?.scene.cell ?? "");
  const same = cell !== undefined && cell.id === state.bodies.get(tie.near)?.scene.cell;
  const curve = tieCurve(near, far, WHEEL_RINGS.core, tie.gathered && cell && !same ? (cell.a0.value + cell.a1.value) / 2 : null, same ? Math.min(near.r, far.r) : undefined);
  return { curve: trimmed(curve, near.size, far.size), branch: [near.branch, far.branch] };
}

const SAMPLES = 22;

function paintTie(frame: Frame, state: WheelState, tie: Tie, many: number): void {
  const { ctx, x, y, s, ratio, palette } = frame;
  const grown = clamp01(tie.grow.value);
  tie.line = [];
  if (grown < 0.005) return;
  const found = curveOf(state, tie);
  if (!found) return;
  const { curve, branch } = found;
  const part = grown > 0.997 ? curve : firstPart(curve, grown);
  const px = (point: { x: number; y: number }) => ({ x: x + point.x * s, y: y + point.y * s });
  const [p0, p1, p2, p3] = part.map(px);
  for (let index = 0; index <= SAMPLES; index += 1) tie.line.push(px(pointOn(part, index / SAMPLES)));
  const style = WHEEL_LINK_STYLE[tie.tie.type];
  const colors = branch.map((entry) => (entry === null ? palette.voters : palette.branch[entry])) as [Rgb, Rgb];
  const light = tie.light.value;
  // Inside its own family a tie is short and says the obvious: it stays quiet.
  const groupOf = (id: string) => state.cells.get(state.bodies.get(id)?.scene.cell ?? id)?.scene.group;
  const near = tie.tie.gathered && groupOf(tie.tie.near) === groupOf(tie.tie.far);
  // Many ties at once are each quieter, so a fan reads as one shape.
  const alpha = (light > 1 ? lerp(many, 1, light - 1) : many * lerp(0.05, 1, light)) * Math.min(1, grown * 4) * (near && light <= 1 ? 0.7 : 1) * lerp(1, 0.4, tie.doubt.value);
  const whole = [px(curve[0]), px(curve[3])];
  const ink = ctx.createLinearGradient(whole[0].x, whole[0].y, whole[1].x + 0.01, whole[1].y);
  const lift = Math.max(0, light - 1) * 0.35;
  const toward: Rgb = palette.dark ? [255, 255, 255] : [0, 0, 0];
  ink.addColorStop(0, rgb(mixed(colors[0], toward, lift)));
  ink.addColorStop(1, rgb(mixed(colors[1], toward, lift)));
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = ink;
  ctx.lineCap = "round";
  ctx.lineWidth = (near ? 1 : 1.5) + Math.max(0, light - 1) * 1.3;
  ctx.setLineDash(style.dash ? style.dash.split(" ").map((length) => Number(length) * 1.2) : []);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
  ctx.stroke();
  ctx.setLineDash([]);
  if (!style.arrow) return;
  // The head sits at the end the tie points to: with the start of a tie that comes in, with the arrival of one that goes out.
  const incoming = tie.tie.to === tie.tie.near;
  const span = Math.hypot(whole[1].x - whole[0].x, whole[1].y - whole[0].y);
  const size = Math.min(5.5, 2 + span * 0.05) * (incoming ? smooth(0, 0.25, grown) : smooth(0.7, 1, grown)) * (many < 0.5 ? 0.8 : 1);
  if (size < 0.5) return;
  const tip = incoming ? p0 : p3;
  const back = incoming ? p1 : p2;
  const length = Math.hypot(tip.x - back.x, tip.y - back.y) || 1;
  const ux = (tip.x - back.x) / length;
  const uy = (tip.y - back.y) / length;
  const color = mixed(incoming ? colors[0] : colors[1], toward, lift);
  for (const shift of style.arrow === "double" ? [0, size * 0.75] : [0]) {
    const tx = tip.x - ux * shift;
    const ty = tip.y - uy * shift;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - ux * size - uy * size * 0.55, ty - uy * size + ux * size * 0.55);
    ctx.lineTo(tx - ux * size + uy * size * 0.55, ty - uy * size - ux * size * 0.55);
    ctx.closePath();
    ctx.fillStyle = style.arrow === "open" ? rgb(palette.ground) : rgb(color);
    ctx.fill();
    ctx.strokeStyle = rgb(color);
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
}

/** Curved names: on screen at one size, and there only while their lane has the room. They fade with it, they never pop. */
function paintTitles(frame: Frame, state: WheelState): void {
  const { ctx, x, y, s, ratio, palette } = frame;
  state.readable.clear();
  const draw = (id: string, text: string, count: number | null, { a0, a1, r, lane }: { a0: number; a1: number; r: number; lane: number }, base: number, weight: number, color: Rgb, alpha: number, spacing: number) => {
    const width = textWidth(ctx, text, weight, palette.font);
    const letters = [...text].length - 1;
    const length = (a1 - a0) * r * s - 10;
    // The smallest size that still reads, up to the size asked for, in the room there is.
    const size = Math.round(Math.min(base, (lane * s) / 1.05, (length - letters * spacing) / width) * 4) / 4;
    const least = Math.min(base, 8.6);
    const fits = smooth(least * 0.96, least, size) * alpha;
    if (size >= least) state.readable.add(id);
    if (fits < 0.01) return;
    ctx.globalAlpha = fits;
    const mid = (a0 + a1) / 2;
    const at = { x, y, r: r * s, weight, family: palette.font, size, color: rgb(color) };
    if (count === null) return arcText(ctx, ratio, text, { ...at, mid, spacing });
    // The number joins in when there is room for it, and the name makes way.
    const tail = ` ${count}`;
    const extra = textWidth(ctx, tail, 500, palette.font) * size;
    const more = smooth(1, 1.03, length / (width * size + extra));
    const way = Math.sin(mid) > 0.12 ? -1 : 1;
    arcText(ctx, ratio, text, { ...at, mid: mid - (way * extra * more) / 2 / (r * s), spacing });
    if (more < 0.02) return;
    ctx.globalAlpha = fits * more * 0.65;
    arcText(ctx, ratio, tail, { ...at, weight: 500, mid: mid + (way * (width * size + extra * (1 - more))) / 2 / (r * s) });
  };
  for (const title of state.titles.values()) {
    const { scene } = title;
    const wedge = scene.branch === null;
    const color = scene.branch === null ? palette.muted : mixed(palette.branch[scene.branch], palette.ink, 0.25);
    const back = scene.branch === null ? 0.25 : 0.5;
    draw(scene.id, scene.text, null, { a0: title.a0.value, a1: title.a1.value, r: title.r.value, lane: scene.lane }, wedge ? 12 : 10.5, wedge ? 650 : 600, color, title.show.value * (1 - back * state.dim.value), wedge ? 0.3 : 0.1);
  }
  const reached = new Set<string>();
  for (const tie of state.ties.values()) if (!tie.gone) reached.add(state.bodies.get(tie.tie.far)?.scene.cell ?? tie.tie.far);
  for (const cell of state.cells.values()) {
    if (!cell.scene.named) continue;
    const back = 1 - cell.light.value;
    const lit = Math.max(cell.pick.value, cell.hover.value, reached.has(cell.id) ? back : 0);
    const color = mixed(palette.branch[cell.scene.branch], palette.ink, 0.2 + 0.7 * (Math.round(lit * 6) / 6));
    draw(
      cell.id,
      cell.scene.title,
      cell.scene.count,
      { a0: cell.a0.value, a1: cell.a1.value, r: cell.r1.value - TITLE_BAND / 2 - 1, lane: TITLE_BAND },
      10.5,
      650,
      color,
      cell.show.value * lerp(1, 0.5, back * (1 - lit)),
      0,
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
    arcText(ctx, ratio, text, { ...at, color: rgb(palette.ground), halo: 9 });
    arcText(ctx, ratio, text, { ...at, color: rgb(mixed(palette.voters, palette.ink, 0.45)) });
  }
  ctx.globalAlpha = 1;
}

function paintCore({ ctx, x, y, s, ratio, palette }: Frame, text: CoreText, show: number): void {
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

/** The magnifier: how far it reaches, and how much it opens the smallest shapes, in CSS pixels. */
const LENS = 52;
const LENS_POWER = 1.25;

/**
 * Small shapes near the mouse make room and grow. The mouse is the one point
 * that does not move, and nothing passes anything else, so what is aimed at
 * stays under the pointer. Larger shapes need no help and stay put.
 */
function magnify(mark: Mark, state: WheelState, frame: Frame): void {
  const cell = state.cells.get(mark.kind === "body" ? mark.scene.cell : mark.scene.hall);
  if (!cell || !state.lens || cell.lens.value < 0.01) return;
  const dx = mark.bx - state.lens.x;
  const dy = mark.by - state.lens.y;
  const distance = Math.hypot(dx, dy);
  const power = LENS_POWER * cell.lens.value * smooth(9, 4, mark.ps);
  if (distance >= LENS || distance < 0.01 || power < 0.01) {
    if (distance < 0.01) mark.ps *= 1 + power * 0.7;
    return;
  }
  const near = distance / LENS;
  const spread = (power + 1) / (power * near + 1);
  mark.ps *= Math.min(1.9, 1 + (((power + 1) / (power * near + 1) ** 2 - 1) * (1 - near)) * 0.75);
  // No shape leaves its own cell or covers its name.
  const rim = cell.r1.value - (cell.scene.named ? TITLE_BAND - 1 : 0);
  const x = state.lens.x + dx * spread - frame.x;
  const y = state.lens.y + dy * spread - frame.y;
  const edge = mark.ps + 1.5;
  const r = Math.min(rim * frame.s - edge, Math.max(cell.r0.value * frame.s + edge, Math.hypot(x, y)));
  const mid = (cell.a0.value + cell.a1.value) / 2;
  const half = Math.max(0, (cell.a1.value - cell.a0.value) / 2 - (edge + 1.5) / r);
  const a = mid + Math.min(half, Math.max(-half, turnTo(mid, Math.atan2(y, x))));
  mark.px = frame.x + Math.cos(a) * r;
  mark.py = frame.y + Math.sin(a) * r;
}

/** One frame. `show` is the first appearance of what has no place in the scene: the rim and the core. */
export function paintWheel(frame: Frame, state: WheelState, text: CoreText, show: number): void {
  const { ctx, x, y, s, ratio, width, height } = frame;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  paintRim(frame, state, show);
  paintRimText(frame, text.voters, show);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  paintPlates(frame, state);
  paintTitles(frame, state);

  // Where every mark is in this frame; off-screen ones keep their place but are not drawn.
  const front: Mark[] = [];
  const visible = (mark: Mark) => mark.px > -30 && mark.py > -30 && mark.px < width + 30 && mark.py < height + 30;
  for (const map of [state.bodies, state.seats] as const) {
    for (const mark of map.values()) {
      const r = mark.r.value * s;
      mark.px = mark.bx = x + Math.cos(mark.a.value) * r;
      mark.py = mark.by = y + Math.sin(mark.a.value) * r;
      const chair = mark.kind === "seat" && mark.scene.chair ? 1.12 : 1;
      mark.ps = mark.size.value * s * chair * clamp01(mark.show.value) * (1 + 0.22 * mark.hover.value + 0.25 * mark.pick.value);
      if (!visible(mark)) continue;
      magnify(mark, state, frame);
      if (mark.light.value > 1.02 || mark.pick.value > 0.02 || mark.hover.value > 0.02) front.push(mark);
      else if (mark.kind === "body") paintBody(frame, mark, state.past.value);
      else paintSeat(frame, mark);
    }
  }
  let count = 0;
  for (const tie of state.ties.values()) if (!tie.gone) count += 1;
  const many = lerp(0.95, 0.42, smooth(8, 45, count));
  const ties = [...state.ties.values()].sort((a, b) => a.light.value - b.light.value);
  for (const tie of ties) paintTie(frame, state, tie, many);
  for (const mark of front) {
    paintHalo(frame, mark);
    if (mark.kind === "body") paintBody(frame, mark, state.past.value);
    else paintSeat(frame, mark);
  }
  paintCore(frame, text, show);
}
