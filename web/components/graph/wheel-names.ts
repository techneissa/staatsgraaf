import { follow, OMEGA, place, track, type Track } from "@/lib/motion";
import { WHEEL_RINGS } from "@/lib/wheel";
import { TITLE_BAND } from "@/lib/wheel-scene";
import type { WheelCamera } from "./wheel-camera";
import { rgb, rgba, type WheelPalette } from "./wheel-palette";
import type { Mark, WheelState } from "./wheel-state";
import { textWidth, wrapText } from "./wheel-text";

type Side = 0 | 1 | 2 | 3;
type Box = { x0: number; y0: number; x1: number; y1: number };
type Role = "self" | "tied" | "near";
type Name = { mark: Mark; role: Role; lines: string[]; width: number; height: number; size: number; side: Side; dx: Track; dy: Track; show: Track; gone: boolean };

const SIZE: Record<Role, number> = { self: 13, tied: 11.5, near: 10.5 };
const WEIGHT: Record<Role, number> = { self: 700, tied: 600, near: 500 };
const LINE = 1.22;
/** A body carries its own name once the reader came closer and it is this large on the screen. */
const NEAR_RADIUS = 8.5;
const NEAR_ZOOM = 1.7;

const hits = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Upright names beside the bodies: the pick, the bodies it is tied to, and,
 * from close by, every body with room for its name. Places are chosen for
 * where things are going, not where they are, and a name keeps its side for
 * as long as that is free: it moves with its body and never hops around it.
 */
export class WheelNames {
  private names = new Map<string, Name>();
  dirty = true;

  constructor(private readonly nameOf: (person: string) => string) {}

  private text(mark: Mark, role: Role): string {
    if (mark.kind === "seat") return mark.scene.person ? this.nameOf(mark.scene.person) : "";
    // From close by the short form; for a pick and its ties the full name, unless it would take a paragraph.
    return role === "near" || (role === "tied" && mark.scene.name.length > 36) ? mark.scene.label : mark.scene.name;
  }

  arrange(ctx: CanvasRenderingContext2D, state: WheelState, camera: WheelCamera, palette: WheelPalette, width: number, height: number): void {
    this.dirty = false;
    const zoom = camera.fit.target * camera.k.target;
    const ox = camera.cx.target + camera.x.target * camera.fit.target;
    const oy = camera.cy.target + camera.y.target * camera.fit.target;
    const spot = (mark: Mark) => ({ x: ox + Math.cos(mark.a.target) * mark.r.target * zoom, y: oy + Math.sin(mark.a.target) * mark.r.target * zoom, r: mark.size.target * zoom });
    const inView = (at: { x: number; y: number }) => at.x > 4 && at.x < width - 4 && at.y > 4 && at.y < height - 4;

    const wanted: { mark: Mark; role: Role }[] = [];
    const { focus } = state;
    const self = focus.self ? state.mark(focus.self) : undefined;
    // The head of a family is already named along its cell, which lights up with it.
    for (const end of [self, focus.goal ? state.mark(focus.goal) : undefined]) if (end && !(end.kind === "body" && end.scene.rank === 2)) wanted.push({ mark: end, role: "self" });
    // While one tie is pointed at, the tip names its far end.
    const far = focus.ties
      .filter((tie) => state.followed === null && (state.only === null || state.only.has(tie.key)))
      .sort((a, b) => Number(a.gathered) - Number(b.gathered));
    let room = width < 480 ? 7 : 16;
    for (const tie of far) {
      const mark = state.mark(tie.far);
      if (!mark || room <= 0 || wanted.some((entry) => entry.mark === mark)) continue;
      // A stream of many bodies is named by its cell; close by, its bodies carry their own names like any other.
      if (tie.gathered) continue;
      wanted.push({ mark, role: "tied" });
      room -= 1;
    }
    const seen = new Set(wanted.map((entry) => entry.mark.id));
    const marks: { mark: Mark; at: ReturnType<typeof spot> }[] = [];
    for (const map of [state.bodies, state.seats] as const) {
      for (const mark of map.values()) {
        if (mark.gone) continue;
        const at = spot(mark);
        if (inView(at)) marks.push({ mark, at });
      }
    }
    const near = (camera.k.target < NEAR_ZOOM ? [] : marks)
      .filter(({ mark, at }) => at.r >= NEAR_RADIUS && !seen.has(mark.id) && mark.light.target >= 1 && (mark.kind === "body" ? mark.scene.rank < 2 : mark.scene.person !== null))
      .sort((a, b) => (b.mark.kind === "body" ? b.mark.scene.ties : 0) - (a.mark.kind === "body" ? a.mark.scene.ties : 0) || (a.mark.id < b.mark.id ? -1 : 1))
      .slice(0, 160);
    for (const { mark } of near) wanted.push({ mark, role: "near" });

    // The curved titles, as a string of dots to keep clear of.
    const dots: { x: number; y: number }[] = [];
    const title = (id: string, text: string, a0: number, a1: number, r: number) => {
      if (!state.readable.has(id)) return;
      const half = (textWidth(ctx, text, 650, palette.font) * 11) / 2 / (r * zoom);
      const mid = (a0 + a1) / 2;
      const steps = Math.max(1, Math.ceil((half * 2 * r * zoom) / 9));
      for (let index = 0; index <= steps; index += 1) {
        const a = mid - half + (index / steps) * half * 2;
        dots.push({ x: ox + Math.cos(a) * r * zoom, y: oy + Math.sin(a) * r * zoom });
      }
    };
    for (const { scene, a0, a1, r } of state.titles.values()) title(scene.id, scene.text, a0.target, a1.target, r.target);
    for (const cell of state.cells.values()) if (cell.scene.named) title(cell.id, `${cell.scene.title} ${cell.scene.count ?? ""}`, cell.a0.target + cell.name.target * 2, cell.a1.target, cell.r1.target - TITLE_BAND / 2);

    // The Grondwet stays readable.
    const core = WHEEL_RINGS.core * zoom;
    const taken: Box[] = [{ x0: ox - core, x1: ox + core, y0: oy - core * 0.45, y1: oy + core * 0.45 }];
    const kept = new Set<string>();
    for (const { mark, role } of wanted) {
      const at = spot(mark);
      if (!inView(at)) continue;
      const size = SIZE[role];
      const { lines, width: ems } = wrapText(ctx, this.text(mark, role), WEIGHT[role], palette.font, role === "near" ? 8 : 13);
      const w = ems * size;
      const h = lines.length * size * LINE;
      const known = this.names.get(mark.id);
      const outX = Math.cos(mark.a.target);
      const outY = Math.sin(mark.a.target);
      const gap = at.r * (role === "self" ? 1.25 : 1) + (role === "near" ? 2 : 6);
      const offsets: [number, number][] = [
        [gap + w / 2, 0],
        [-gap - w / 2, 0],
        [0, gap + h / 2],
        [0, -gap - h / 2],
      ];
      // Below the body first from close by; else on the side away from the core, where the ties are not.
      const lean = role === "near" ? [0.1, 0, 1, 0.4] : [outX, -outX, outY * 0.9, -outY * 0.9];
      const order = ([0, 1, 2, 3] as Side[]).sort((a, b) => lean[b] - lean[a]);
      if (known && !known.gone) order.unshift(known.side);
      let best: { side: Side; box: Box; cost: number } | null = null;
      for (const side of order) {
        const [dx, dy] = offsets[side];
        const box = { x0: at.x + dx - w / 2 - 3, x1: at.x + dx + w / 2 + 3, y0: at.y + dy - h / 2 - 1, y1: at.y + dy + h / 2 + 1 };
        if (box.x0 < 2 || box.y0 < 2 || box.x1 > width - 2 || box.y1 > height - 2) continue;
        if (taken.some((other) => hits(box, other))) continue;
        let cost = 0;
        for (const other of marks) {
          if (other.mark === mark) continue;
          const { x, y, r } = other.at;
          if (x + r < box.x0 || x - r > box.x1 || y + r < box.y0 || y - r > box.y1) continue;
          // Never over a body that is part of the story.
          cost += seen.has(other.mark.id) || other.mark.pick.target > 0 ? 40 : 1;
        }
        for (const { x, y } of dots) if (x + 5 > box.x0 && x - 5 < box.x1 && y + 5 > box.y0 && y - 5 < box.y1) cost += 3;
        if (role === "near" && cost > 0) continue;
        if (!best || cost < best.cost - 2) best = { side, box, cost };
        if (cost === 0) break;
      }
      if (!best && role !== "self") continue;
      const side = best?.side ?? 3;
      if (best) taken.push(best.box);
      kept.add(mark.id);
      const [dx, dy] = offsets[side];
      const name: Name = known ?? { mark, role, lines, width: w, height: h, size, side, dx: track(dx), dy: track(dy), show: track(0), gone: false };
      Object.assign(name, { mark, role, lines, width: w, height: h, size, side, gone: false });
      // A name that was fading out takes its new side at once; a visible one slides.
      if (known && known.show.value < 0.15) {
        place(name.dx, dx);
        place(name.dy, dy);
      }
      name.dx.target = dx;
      name.dy.target = dy;
      name.show.target = 1;
      this.names.set(mark.id, name);
    }
    for (const [id, name] of this.names) {
      if (kept.has(id)) continue;
      name.gone = true;
      name.show.target = 0;
    }
  }

  step(dt: number): boolean {
    let moving = false;
    for (const [id, name] of this.names) {
      if (follow(name.dx, OMEGA.fit, dt, 0.05)) moving = true;
      if (follow(name.dy, OMEGA.fit, dt, 0.05)) moving = true;
      if (follow(name.show, name.gone ? OMEGA.hover : OMEGA.light, dt)) moving = true;
      if (name.gone && name.show.value < 0.01) this.names.delete(id);
    }
    return moving;
  }

  settle(): void {
    for (const [id, name] of this.names) {
      if (name.gone) this.names.delete(id);
      for (const state of [name.dx, name.dy, name.show]) place(state, state.target);
    }
  }

  paint(ctx: CanvasRenderingContext2D, ratio: number, palette: WheelPalette): void {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const role of ["near", "tied", "self"] as const) {
      for (const name of this.names.values()) {
        if (name.role !== role) continue;
        // A tied name comes with the light of its tie, not before it.
        const reach = role === "tied" ? Math.min(1, Math.max(0, name.mark.light.value - 1)) : 1;
        const alpha = name.show.value * name.mark.show.value * reach;
        if (alpha < 0.01) continue;
        const x = name.mark.px + name.dx.value;
        const y = name.mark.py + name.dy.value;
        ctx.globalAlpha = alpha;
        if (role !== "near") {
          ctx.fillStyle = rgba(palette.ground, 0.84);
          ctx.beginPath();
          ctx.roundRect(x - name.width / 2 - 4, y - name.height / 2 - 1.5, name.width + 8, name.height + 3, 4);
          ctx.fill();
        }
        ctx.font = `${WEIGHT[role]} ${name.size}px ${palette.font}`;
        ctx.fillStyle = rgb(role === "near" ? palette.muted : palette.ink);
        name.lines.forEach((line, index) => {
          const at = y + (index - (name.lines.length - 1) / 2) * name.size * LINE;
          if (role === "near") {
            ctx.strokeStyle = rgba(palette.ground, 0.8);
            ctx.lineWidth = 2.5;
            ctx.strokeText(line, x, at);
          }
          ctx.fillText(line, x, at);
        });
      }
    }
    ctx.globalAlpha = 1;
  }
}
