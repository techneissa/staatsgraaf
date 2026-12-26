import { follow, OMEGA, place, prefersReducedMotion, track } from "@/lib/motion";
import { WHEEL_RADIUS, WHEEL_RINGS } from "@/lib/wheel";
import type { FocusTie, WheelFocus } from "@/lib/wheel-focus";
import { turnTo, type SceneCell, type WheelScene } from "@/lib/wheel-scene";
import { WheelCamera } from "./wheel-camera";
import { WheelNames } from "./wheel-names";
import { paintWheel, type CoreText } from "./wheel-paint";
import { readPalette, type WheelPalette } from "./wheel-palette";
import { WheelState, type Band, type Body, type Seat } from "./wheel-state";

/** Half the drawing in wheel units: the wheel and a little air. */
export const WHEEL_VIEW = WHEEL_RADIUS + 6;

export type Hit = { kind: "body"; mark: Body } | { kind: "seat"; mark: Seat } | { kind: "tie"; band: Band; /** The one tie that is meant, when it is known. */ tie: FocusTie | null } | { kind: "cell"; cell: SceneCell } | null;

export type StageEvents = {
  /** The thing under the pointer changed. */
  onHover: (hit: Hit) => void;
  /** Where that thing is on this frame, in CSS pixels of the drawing. */
  onAnchor: (x: number, y: number, clear: number) => void;
  onZoomed: (zoomed: boolean) => void;
};

/** How long the names keep their places while the view moves. */
const ARRANGE_MS = 120;
/** A row of one line under the wheel, and some air. */
const ROW_ROOM = 56;

/**
 * What a reader left behind: the next stage goes on from there, when they come
 * back from another view or when the state on another date had to load first.
 */
let left: { state: WheelState; view: { k: number; x: number; y: number } } | null = null;

/**
 * The drawing and its clock. Something changes, the stage wakes, draws a frame
 * for as long as anything still moves, and stops: at rest nothing runs.
 */
export class WheelStage {
  readonly state: WheelState;
  readonly camera = new WheelCamera(WHEEL_VIEW, WHEEL_RADIUS);
  private readonly ctx: CanvasRenderingContext2D;
  private readonly names: WheelNames;
  private palette: WheelPalette;
  private text: CoreText = { title: "", sub: "", voters: "" };
  private readonly show = track(0);
  private frame = 0;
  private last = 0;
  private width = 0;
  private height = 0;
  private ratio = 1;
  private corner: { x: number; y: number } | null = null;
  private zoomed = false;
  private pointer: { x: number; y: number; reach: number } | null = null;
  private hover: Hit = null;
  /** A tie held by the keyboard or a tap; the pointer on something else goes first. */
  private held: string | null = null;
  private arranged = 0;
  private row = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: StageEvents,
    nameOf: (person: string) => string,
  ) {
    this.ctx = canvas.getContext("2d")!;
    this.names = new WheelNames(nameOf);
    this.palette = readPalette(canvas);
    this.show.target = 1;
    this.state = left?.state ?? new WheelState();
    if (left) {
      place(this.show, 1);
      place(this.camera.k, left.view.k);
      place(this.camera.x, left.view.x);
      place(this.camera.y, left.view.y);
    }
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.state.hovered = this.state.hoveredCell = this.state.pointed = this.state.followed = this.state.only = this.state.lens = null;
    if (this.state.scene) left = { state: this.state, view: { k: this.camera.k.target, x: this.camera.x.target, y: this.camera.y.target } };
  }

  get still(): boolean {
    return prefersReducedMotion();
  }

  // ---- What is shown -------------------------------------------------------

  setText(text: CoreText): void {
    this.text = text;
    this.names.dirty = true;
    this.wake();
  }

  setScene(scene: WheelScene): void {
    this.state.setScene(scene, performance.now(), this.still);
    this.names.dirty = true;
    this.wake();
  }

  setFocus(focus: WheelFocus): void {
    this.held = null;
    this.state.only = null;
    this.state.followed = this.state.pointed = null;
    this.state.setFocus(focus, performance.now());
    this.names.dirty = true;
    this.look();
    this.wake();
  }

  /** Only these ties, or all of them again. */
  setOnly(keys: ReadonlySet<string> | null): void {
    this.state.only = keys;
    this.state.aim();
    this.names.dirty = true;
    this.wake();
  }

  /** Hold on to one tie of the pick, or let it go. */
  hold(key: string | null): void {
    this.held = key;
    // The keyboard spoke last: a mouse at rest waits until it moves.
    if (key !== null) this.pointer = null;
    this.look();
    this.wake();
  }

  /** The theme changed: the next picture has the new colours, in the same task. */
  repaint(): void {
    this.palette = readPalette(this.canvas);
    if (this.width > 0) this.paint();
  }

  /** The row under the wheel takes `height`, or nothing. */
  setRow(height: number): void {
    if (height === this.row) return;
    this.row = height;
    if (this.width === 0) return;
    this.camera.resize(this.width, this.height, this.inset(), { x: 0, y: 0 }, this.still);
    this.names.dirty = true;
    this.wake();
  }

  /** Where the column is taller than the wheel, room for the row is always kept, so a pick moves nothing. */
  private inset(): number {
    return Math.max(this.row, Math.min(ROW_ROOM, Math.max(0, this.height - this.width)));
  }

  resize(): void {
    const box = this.canvas.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const moved = this.corner ? { x: box.left - this.corner.x, y: box.top - this.corner.y } : { x: 0, y: 0 };
    this.corner = { x: box.left, y: box.top };
    this.width = box.width;
    this.height = box.height;
    this.ratio = ratio;
    this.canvas.width = Math.round(box.width * ratio);
    this.canvas.height = Math.round(box.height * ratio);
    this.camera.resize(box.width, box.height, this.inset(), moved, this.still);
    this.names.dirty = true;
    // Setting a canvas size empties it: draw before the browser shows it.
    this.paint();
    this.wake();
  }

  // ---- The view ------------------------------------------------------------

  /** A change of the view that the camera has already been told about. */
  viewChanged(): void {
    if (this.still) this.camera.settle();
    this.names.dirty = true;
    this.wake();
  }

  zoomBy(factor: number, x = this.width / 2, y = this.height / 2): void {
    this.camera.zoomBy(x, y, factor);
    this.viewChanged();
  }

  fit(): void {
    this.camera.lookAt(0, 0, 1);
    this.viewChanged();
  }

  /** Go to a body, a hall or a seat: its whole cell fills most of the drawing. */
  visit(id: string): void {
    const { scene } = this.state;
    const mark = this.state.mark(id);
    const cell = scene?.cell.get(mark ? (mark.kind === "body" ? mark.scene.cell : mark.scene.hall) : id);
    if (!cell || !scene) return;
    const mid = (cell.a0 + cell.a1) / 2;
    const middle = (cell.r0 + cell.r1) / 2;
    const span = Math.max(cell.r1 - cell.r0, 2 * cell.r1 * Math.sin(Math.min(Math.PI / 2, (cell.a1 - cell.a0) / 2)));
    const k = Math.max(2.4, Math.min(6, (Math.min(this.width, this.height) * 0.86) / (span * this.camera.fit.target)));
    // A wide cell does not fit at a size that helps: then the body itself comes to the middle.
    const wide = span * this.camera.fit.target * k > Math.min(this.width, this.height);
    const at = mark && wide ? { a: mark.a.target, r: mark.r.target } : { a: mid, r: middle };
    this.camera.lookAt(Math.cos(at.a) * at.r, Math.sin(at.a) * at.r, k);
    this.viewChanged();
  }

  // ---- The pointer ---------------------------------------------------------

  /** `reach` is how far beyond a shape it still answers, in CSS pixels: a finger needs more than a mouse. */
  hit(x: number, y: number, reach: number): Hit {
    let best: Body | Seat | null = null;
    let least = Infinity;
    const consider = (mark: Body | Seat) => {
      if (mark.gone) return;
      const distance = Math.hypot(mark.bx - x, mark.by - y);
      if (distance > mark.ps + reach) return;
      // Between two bodies the nearest one wins; the one already held keeps a small lead, so nothing flickers.
      const score = distance - (mark.id === this.state.hovered ? 1.2 : 0);
      if (score >= least) return;
      least = score;
      best = mark;
    };
    for (const body of this.state.bodies.values()) consider(body);
    for (const seat of this.state.seats.values()) if (seat.scene.person !== null) consider(seat);
    const mark = best as Body | Seat | null;
    if (mark) return mark.kind === "body" ? { kind: "body", mark } : { kind: "seat", mark };
    const band = this.bandAt(x, y, Math.min(12, reach * 0.8));
    if (band) return { kind: "tie", band, tie: band.ribbon.ties.length === 1 ? band.ribbon.ties[0] : null };

    const { left, top, scale } = this.camera;
    const r = Math.hypot(x - left, y - top) / scale;
    if (r <= WHEEL_RINGS.core) return null;
    const a = Math.atan2(y - top, x - left);
    for (const cell of this.state.cells.values()) {
      if (cell.gone || r < cell.r0.value || r > cell.r1.value) continue;
      const mid = (cell.a0.value + cell.a1.value) / 2;
      if (Math.abs(turnTo(mid, a)) <= (cell.a1.value - cell.a0.value) / 2) return { kind: "cell", cell: cell.scene };
    }
    return null;
  }

  private bandAt(x: number, y: number, reach: number): Band | null {
    let best: Band | null = null;
    let least = reach;
    for (const band of this.state.bands.values()) {
      if (band.gone || band.grow.value < 0.9 || band.light.target === 0) continue;
      // Ribbons share a lane; there the one that ends nearest is meant.
      const lead = band.key === this.state.pointed ? 1.5 : 0;
      band.line.forEach((point, index) => {
        if (index === 0) return;
        const before = band.line[index - 1];
        const dx = point.x - before.x;
        const dy = point.y - before.y;
        const along = Math.min(1, Math.max(0, ((x - before.x) * dx + (y - before.y) * dy) / (dx * dx + dy * dy || 1)));
        const distance = Math.hypot(before.x + dx * along - x, before.y + dy * along - y) - lead + (1 - index / band.line.length) * 0.01;
        if (distance >= least) return;
        least = distance;
        best = band;
      });
    }
    return best;
  }

  point(x: number, y: number, reach: number, touch = false): void {
    this.pointer = { x, y, reach };
    this.state.lens = touch || this.still ? null : { x, y };
    this.look();
    this.wake();
  }

  unpoint(): void {
    this.pointer = null;
    this.look();
    this.wake();
  }

  private markHit(id: string): Hit {
    const mark = this.state.mark(id);
    return !mark ? null : mark.kind === "body" ? { kind: "body", mark } : { kind: "seat", mark };
  }

  /** What the pointer is on, also when the wheel moves under a still pointer. */
  private look(): void {
    const pointed = this.pointer ? this.hit(this.pointer.x, this.pointer.y, this.pointer.reach) : null;
    const tie = this.held === null ? undefined : this.state.focus.ties.find((entry) => entry.key === this.held);
    const band = tie && [...this.state.bands.values()].find((entry) => !entry.gone && entry.ribbon.ties.includes(tie));
    const held: Hit = tie ? (band ? { kind: "tie", band, tie } : this.markHit(tie.far)) : null;
    const hit: Hit = pointed && (pointed.kind !== "cell" || !held) ? pointed : (held ?? pointed);
    const id = hit && "mark" in hit ? hit.mark.id : null;
    const cell = !hit ? null : hit.kind === "cell" ? hit.cell.id : hit.kind === "body" ? hit.mark.scene.cell : hit.kind === "seat" ? hit.mark.scene.hall : null;
    // On a tie, or on a body the pick is tied to: that one tie comes forward and the others make way.
    const followed = hit?.kind === "tie" ? (hit.tie?.key ?? null) : id !== null ? (this.state.focus.ties.find((entry) => entry.far === id)?.key ?? null) : null;
    const ribbon = hit?.kind === "tie" ? hit.band.key : null;
    if (id === this.state.hovered && cell === this.state.hoveredCell && hit?.kind === this.hover?.kind && followed === this.state.followed && ribbon === this.state.pointed) return;
    this.state.pointed = ribbon;
    this.hover = hit;
    if (followed !== this.state.followed) {
      this.state.followed = followed;
      this.names.dirty = true;
    }
    this.state.hovered = id;
    this.state.hoveredCell = cell;
    this.state.aim();
    this.events.onHover(hit);
  }

  // ---- The clock -----------------------------------------------------------

  wake(): void {
    if (this.frame === 0 && this.width > 0) this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number) => {
    // The first frame after a rest has no past to measure: one frame's worth of time.
    const dt = this.last === 0 ? 1 / 60 : Math.min(0.064, (now - this.last) / 1000);
    this.last = now;
    let moving = false;
    if (this.still) {
      this.state.settle();
      this.camera.settle();
      place(this.show, 1);
    } else {
      moving = this.camera.step(dt);
      moving = this.state.step(dt, now) || moving;
      moving = follow(this.show, OMEGA.layout, dt) || moving;
    }
    // In the middle of a move the places are chosen a few times a second, and once more where it ends.
    if (this.names.dirty && (now - this.arranged > ARRANGE_MS || !moving)) {
      this.arranged = now;
      this.names.arrange(this.ctx, this.state, this.camera, this.palette, this.width, this.height);
    }
    if (this.still) this.names.settle();
    else moving = this.names.step(dt) || this.names.dirty || moving;
    this.paint();
    if (this.pointer && moving) this.look();
    const zoomed = this.camera.zoomed;
    if (zoomed !== this.zoomed) {
      this.zoomed = zoomed;
      this.events.onZoomed(zoomed);
    }
    this.frame = moving ? requestAnimationFrame(this.tick) : 0;
    if (!moving) this.last = 0;
  };

  private paint(): void {
    const { ctx, camera, ratio, width, height, palette } = this;
    paintWheel({ ctx, ratio, width, height, x: camera.left, y: camera.top, s: camera.scale, palette }, this.state, this.text, this.show.value);
    this.names.paint(ctx, ratio, palette);
    if (this.hover && "mark" in this.hover) this.events.onAnchor(this.hover.mark.px, this.hover.mark.py, this.hover.mark.ps);
    else if (this.hover?.kind === "tie" && !this.pointer) {
      const mark = this.hover.tie && this.state.mark(this.hover.tie.far);
      const line = this.hover.band.line;
      const middle = mark ? { x: mark.px, y: mark.py } : line[Math.round(line.length / 2)];
      if (middle) this.events.onAnchor(middle.x, middle.y, 6);
    } else if (this.hover && this.pointer) this.events.onAnchor(this.pointer.x, this.pointer.y, 6);
  }
}
