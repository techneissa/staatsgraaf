/**
 * Lettering for the wheel. A canvas can not set text on a curve, so each
 * letter is placed on its own; letter widths are measured once per font, near
 * the size they are used at (system fonts space small type wider).
 */
const REFERENCE = 12;
const widths = new Map<string, Map<string, number>>();

/** Width of `text` at 1 px of type, from the sum of its letters. */
export function textWidth(ctx: CanvasRenderingContext2D, text: string, weight: number, family: string): number {
  let total = 0;
  for (const letter of text) total += letterWidth(ctx, letter, weight, family);
  return total;
}

function letterWidth(ctx: CanvasRenderingContext2D, letter: string, weight: number, family: string): number {
  const font = `${weight}|${family}`;
  let known = widths.get(font);
  if (!known) widths.set(font, (known = new Map()));
  let width = known.get(letter);
  if (width === undefined) {
    const before = ctx.font;
    ctx.font = `${weight} ${REFERENCE}px ${family}`;
    width = ctx.measureText(letter).width / REFERENCE;
    ctx.font = before;
    known.set(letter, width);
  }
  return width;
}

type Strip = { image: HTMLCanvasElement; /** The middle of each letter in the image, and its half width there. */ slots: { x: number; half: number }[]; scale: number };
const strips = new Map<string, Strip>();
/** Letters are drawn at twice their size, so they stay sharp when they are turned. */
const OVERSAMPLE = 2;
const MAX_STRIPS = 500;

/**
 * The letters of one text side by side in a picture of their own, drawn once.
 * A browser draws a letter anew for every angle it is turned to, and in a zoom
 * every angle is new in every frame; turning a picture costs next to nothing.
 */
function stripOf(ctx: CanvasRenderingContext2D, ratio: number, letters: readonly string[], size: number, weight: number, family: string, color: string, halo: number): Strip {
  const key = `${letters.join("")}|${size}|${weight}|${color}|${halo}|${ratio}|${family}`;
  const known = strips.get(key);
  if (known) return known;
  if (strips.size >= MAX_STRIPS) strips.clear();
  const scale = ratio * OVERSAMPLE;
  const air = size * 0.3 + halo;
  let at = 0;
  const slots = letters.map((letter) => {
    const half = letterWidth(ctx, letter, weight, family) * size / 2 + air;
    at += half * 2;
    return { x: (at - half) * scale, half: half * scale };
  });
  const image = document.createElement("canvas");
  image.width = Math.ceil(at * scale);
  image.height = Math.ceil((size * 1.5 + halo * 2) * scale);
  const pen = image.getContext("2d")!;
  pen.font = `${weight} ${size * scale}px ${family}`;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.lineJoin = "round";
  pen.fillStyle = pen.strokeStyle = color;
  pen.lineWidth = halo * scale;
  letters.forEach((letter, index) => {
    if (halo > 0) pen.strokeText(letter, slots[index].x, image.height / 2);
    else pen.fillText(letter, slots[index].x, image.height / 2);
  });
  const strip = { image, slots, scale };
  strips.set(key, strip);
  return strip;
}

/** Which way text at an angle runs so that it reads upright: clockwise in the upper half, back in the lower. */
export const readsAt = (mid: number): 1 | -1 => (Math.sin(mid) > 0.12 ? -1 : 1);

/**
 * `text` along a circle, centred on the angle `mid`, its middle line on
 * radius `r` (all in CSS pixels). In the lower half it runs the other way, so
 * it reads upright. `ratio` is device pixels per CSS pixel; with a `halo` only
 * the outline is drawn, that wide.
 */
export function arcText(
  ctx: CanvasRenderingContext2D,
  ratio: number,
  text: string,
  { x, y, r, mid, size, weight, family, color, spacing = 0, halo = 0, way = readsAt(mid) }: { x: number; y: number; r: number; mid: number; size: number; weight: number; family: string; color: string; spacing?: number; halo?: number; way?: 1 | -1 },
): void {
  const letters = [...text];
  const total = textWidth(ctx, text, weight, family) * size + spacing * (letters.length - 1);
  const { image, slots, scale } = stripOf(ctx, ratio, letters, size, weight, family, color, halo);
  const height = image.height / scale;
  let at = mid - (way * total) / 2 / r;
  letters.forEach((letter, index) => {
    const width = letterWidth(ctx, letter, weight, family) * size;
    const a = at + (way * width) / 2 / r;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    // The letter's up points outward in the upper half and inward in the lower half.
    ctx.setTransform(-sin * way * ratio, cos * way * ratio, -cos * way * ratio, -sin * way * ratio, (x + cos * r) * ratio, (y + sin * r) * ratio);
    const slot = slots[index];
    if (letter !== " ") ctx.drawImage(image, slot.x - slot.half, 0, slot.half * 2, image.height, -slot.half / scale, -height / 2, (slot.half * 2) / scale, height);
    at += (way * (width + spacing)) / r;
  });
}

/** `text` in lines of at most `max` ems; a word longer than that keeps its own line. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, weight: number, family: string, max: number): { lines: string[]; width: number } {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(ctx, next, weight, family) > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return { lines, width: Math.max(...lines.map((entry) => textWidth(ctx, entry, weight, family))) };
}
