/**
 * Lettering for the wheel. A canvas can not set text on a curve, so each
 * letter is placed on its own; letter widths are measured once per font, near
 * the size they are used at (system fonts space small type wider).
 */
const REFERENCE = 12;
const TURN_STEP = 0.02;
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

/**
 * `text` along a circle, centred on the angle `mid`, its middle line on
 * radius `r` (all in CSS pixels). In the lower half it runs the other way, so
 * it reads upright. `ratio` is device pixels per CSS pixel.
 */
export function arcText(
  ctx: CanvasRenderingContext2D,
  ratio: number,
  text: string,
  { x, y, r, mid, size, weight, family, spacing = 0, halo = 0 }: { x: number; y: number; r: number; mid: number; size: number; weight: number; family: string; spacing?: number; halo?: number },
): void {
  const lower = Math.sin(mid) > 0.12;
  const letters = [...text];
  const total = textWidth(ctx, text, weight, family) * size + spacing * (letters.length - 1);
  const way = lower ? -1 : 1;
  let at = mid - (way * total) / 2 / r;
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const letter of letters) {
    const width = letterWidth(ctx, letter, weight, family) * size;
    const a = at + (way * width) / 2 / r;
    // Turned in steps too small to see: the browser keeps a drawn letter per angle, and every angle new in every
    // frame of a zoom is what makes text slow.
    const turned = Math.round(a / TURN_STEP) * TURN_STEP;
    const cos = Math.cos(turned);
    const sin = Math.sin(turned);
    // The letter's up points outward in the upper half and inward in the lower half.
    ctx.setTransform(-sin * way * ratio, cos * way * ratio, -cos * way * ratio, -sin * way * ratio, (x + Math.cos(a) * r) * ratio, (y + Math.sin(a) * r) * ratio);
    if (halo > 0) {
      ctx.lineWidth = halo;
      ctx.strokeText(letter, 0, 0);
    }
    if (halo <= 0) ctx.fillText(letter, 0, 0);
    at += (way * (width + spacing)) / r;
  }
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
