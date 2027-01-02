import { follow, OMEGA, place, track, type Track } from "@/lib/motion";
import { WHEEL_RINGS, WHEEL_VOTERS } from "@/lib/wheel";
import { NO_FOCUS, type FocusTie, type Ribbon, type WheelFocus } from "@/lib/wheel-focus";
import { hoverBloomExtra, neighborPartOffset } from "@/lib/wheel-hover";
import { planWay, wayPoints, type Point, type Polar, type Way, type WayEnd } from "@/lib/wheel-lanes";
import { turnTo, type SceneBody, type SceneCell, type SceneSeat, type SceneTitle, type WheelScene } from "@/lib/wheel-scene";

/** How far a body steps back, stands at rest, and comes forward. */
export const LIGHT = { back: 0, rest: 1, lit: 2 } as const;

type Placed = {
  a: Track;
  r: Track;
  size: Track;
  /** 0 not there, 1 there. */
  show: Track;
  light: Track;
  hover: Track;
  /** Smooth 0..1 hover focus bloom for small marks. */
  bloom: Track;
  pick: Track;
  /** Gentle CSS-pixel displacement when an immediate small neighbor is hovered. */
  ox: Track;
  oy: Track;
  /** 0 a filled shape, 1 an open one: a seat without a known person, a body nothing dated speaks for on a past date. */
  hollow: Track;
  /** Not before this time (ms): the first appearance runs outward from the core. */
  wake: number;
  gone: boolean;
  /** Where it was last drawn, in CSS pixels. */
  px: number;
  py: number;
  ps: number;
  /** The base place without hover parting, used for stable pointer hit-testing. */
  bx: number;
  by: number;
};
export type Body = Placed & { kind: "body"; id: string; scene: SceneBody };
export type Seat = Placed & { kind: "seat"; id: string; scene: SceneSeat; /** The colour it had, fading into the present one. */ was: string | null; tint: Track };
export type Mark = Body | Seat;

export type Cell = {
  id: string;
  scene: SceneCell;
  a0: Track;
  a1: Track;
  r0: Track;
  r1: Track;
  show: Track;
  hover: Track;
  pick: Track;
  light: Track;
  /** Where its name stands, from the middle. */
  name: Track;
  /** How far a tie of the pick has reached it. */
  reach: Track;
  wake: number;
  gone: boolean;
};
export type Title = { scene: SceneTitle; a0: Track; a1: Track; r: Track; show: Track; /** 1 while a tie of the pick takes its place in the lane. */ yields: Track; wake: number; gone: boolean };
export type Band = {
  key: string;
  ribbon: Ribbon;
  /** The lanes it takes; null for a short line inside one cell. */
  way: Way;
  grow: Track;
  /** 1 when nothing dated says that it held on the past date shown. */
  doubt: Track;
  /** 0 set aside, 1 drawn, 2 pointed at. */
  light: Track;
  gone: boolean;
  /** Its middle line in CSS pixels as last drawn, for the pointer. */
  line: Point[];
};
/** The last stretch to one body of a ribbon or a family, there only while that tie is pointed at. */
export type Branch = { tie: FocusTie; grow: Track; gone: boolean };

const isOpen = (entry: SceneBody | SceneSeat) => ("person" in entry ? entry.person === null : entry.unknown);

const [FRAME_IN, FRAME_OUT] = WHEEL_RINGS.frame;
export const RIM = (FRAME_IN + FRAME_OUT) / 2;
/** A tie meets a cell clear of its corners. */
const PORT = 12;
/** Inside a family the light runs outward from the pick at this pace, in ms per wheel unit. */
const SPREAD_MS = 0.7;
/** The first appearance reaches the rim after this long. */
const ENTRY_MS = 260;

/**
 * What is on the wheel now and where it is going. Things are matched by id:
 * what a new scene still has moves, what is new arrives, what is gone leaves,
 * each from the place it has at that moment.
 */
export class WheelState {
  bodies = new Map<string, Body>();
  seats = new Map<string, Seat>();
  cells = new Map<string, Cell>();
  titles = new Map<string, Title>();
  bands = new Map<string, Band>();
  branches = new Map<string, Branch>();
  private focusAt = 0;
  focus: WheelFocus = NO_FOCUS;
  scene: WheelScene | null = null;
  /** How far the voters' rim lights up, and where. */
  readonly rim = track(0);
  readonly rimAngle = track(0);
  /** How far everything the pick does not touch has stepped back. */
  readonly dim = track(0);
  /** 1 on a past date, when a body on record is solid. */
  readonly past = track(0);
  hovered: string | null = null;
  hoveredCell: string | null = null;
  /** True while a mouse/pen pointer is active and motion is allowed, enabling gentle neighbor parting. */
  parting = false;
  private parted = new Set<string>();
  /** Titles and cells whose name can be read in the last frame. */
  readonly readable = new Set<string>();
  /** The tie the pointer or the keyboard is on. */
  followed: string | null = null;
  /** The ribbon the pointer is on. */
  pointed: string | null = null;
  /** The ties that count, when the reader asked for one kind; the others are set aside. */
  only: ReadonlySet<string> | null = null;

  setScene(scene: WheelScene, now: number, still: boolean): void {
    const first = this.scene === null;
    this.scene = scene;
    const wake = (r: number) => (first && !still ? now + (r / RIM) * ENTRY_MS : now);

    const cells = new Set<string>();
    for (const entry of scene.cells) {
      cells.add(entry.id);
      const known = this.cells.get(entry.id);
      const mid = (entry.a0 + entry.a1) / 2;
      const cell: Cell = known ?? {
        id: entry.id,
        scene: entry,
        // A cell that arrives later opens from its middle; at first they are simply there.
        a0: track(first ? entry.a0 : mid),
        a1: track(first ? entry.a1 : mid),
        r0: track(entry.r0),
        r1: track(entry.r1),
        show: track(0),
        hover: track(0),
        pick: track(0),
        light: track(LIGHT.rest),
        reach: track(0),
        name: track(entry.nameAt),
        wake: wake(entry.r0),
        gone: false,
      };
      cell.scene = entry;
      cell.gone = false;
      cell.show.target = 1;
      cell.name.target = entry.nameAt;
      cell.a0.target = entry.a0;
      cell.a1.target = entry.a1;
      cell.r0.target = entry.r0;
      cell.r1.target = entry.r1;
      if (!known) this.cells.set(entry.id, cell);
    }
    for (const cell of this.cells.values()) {
      if (cells.has(cell.id)) continue;
      cell.gone = true;
      cell.show.target = 0;
      cell.a0.target = cell.a1.target = (cell.a0.target + cell.a1.target) / 2;
    }

    const put = <T extends Mark>(map: Map<string, T>, entry: SceneBody | SceneSeat, make: (placed: Placed) => T): T => {
      const known = map.get(entry.id);
      if (known) {
        known.a.target = known.a.value + turnTo(known.a.value, entry.a);
        known.r.target = entry.r;
        known.size.target = entry.size;
        known.show.target = 1;
        known.hollow.target = isOpen(entry) ? 1 : 0;
        known.gone = false;
        return known;
      }
      // A body that arrives in a family comes out of its head.
      const head = !first && "cell" in entry ? this.bodies.get(scene.cell.get(entry.cell)?.head ?? "") : undefined;
      const start: Polar = head && head.id !== entry.id ? { a: head.a.value, r: head.r.value } : entry;
      const fresh = make({
        a: track(start.a),
        r: track(first && !still ? start.r * 0.94 : start.r),
        size: track(entry.size),
        show: track(0),
        light: track(LIGHT.rest),
        hover: track(0),
        bloom: track(0),
        pick: track(0),
        ox: track(0),
        oy: track(0),
        hollow: track(isOpen(entry) ? 1 : 0),
        wake: wake(entry.r),
        gone: false,
        px: 0,
        py: 0,
        ps: 0,
        bx: 0,
        by: 0,
      });
      fresh.a.target = fresh.a.value + turnTo(fresh.a.value, entry.a);
      fresh.r.target = entry.r;
      fresh.show.target = 1;
      map.set(entry.id, fresh);
      return fresh;
    };
    for (const entry of scene.bodies) put(this.bodies, entry, (placed) => ({ ...placed, kind: "body", id: entry.id, scene: entry })).scene = entry;
    this.past.target = scene.past ? 1 : 0;
    if (first) place(this.past, this.past.target);
    const seats = new Set<string>();
    for (const entry of scene.seats) {
      seats.add(entry.id);
      const seat = put(this.seats, entry, (placed) => ({ ...placed, kind: "seat", id: entry.id, scene: entry, was: entry.color, tint: track(1) }));
      if (seat.scene.color !== entry.color) {
        seat.was = seat.scene.color;
        place(seat.tint, 0);
        seat.tint.target = 1;
      }
      seat.scene = entry;
    }
    for (const body of this.bodies.values()) if (!scene.body.has(body.id)) this.leave(body);
    for (const seat of this.seats.values()) if (!seats.has(seat.id)) this.leave(seat);

    const titles = new Set<string>();
    for (const entry of scene.titles) {
      titles.add(entry.id);
      const known = this.titles.get(entry.id);
      const title: Title = known ?? { scene: entry, a0: track(entry.a0), a1: track(entry.a1), r: track(entry.r), show: track(0), yields: track(0), wake: wake(entry.r), gone: false };
      title.scene = entry;
      title.gone = false;
      title.show.target = 1;
      title.a0.target = entry.a0;
      title.a1.target = entry.a1;
      title.r.target = entry.r;
      if (!known) this.titles.set(entry.id, title);
    }
    for (const [id, title] of this.titles) {
      if (titles.has(id)) continue;
      title.gone = true;
      title.show.target = 0;
    }
    this.aim();
  }

  private leave(mark: Mark): void {
    mark.gone = true;
    mark.show.target = 0;
    // It goes back into the head of its family, where it came from.
    const cell = mark.kind === "body" ? this.scene?.cell.get(mark.scene.cell) : undefined;
    const head = cell?.head ? this.bodies.get(cell.head) : undefined;
    if (!head || head === mark || head.gone) return;
    mark.a.target = mark.a.value + turnTo(mark.a.value, head.a.target);
    mark.r.target = head.r.target;
  }

  setFocus(focus: WheelFocus, now: number): void {
    this.focus = focus;
    this.focusAt = now;
    const keys = new Set<string>();
    for (const ribbon of focus.ribbons) {
      keys.add(ribbon.key);
      const known = this.bands.get(ribbon.key);
      if (known) {
        // The tie the reader followed is already whole: it stays, seen from its other end.
        if (known.ribbon.near !== ribbon.near && known.grow.value < 0.98) place(known.grow, 0);
        if (known.ribbon.near !== ribbon.near && known.way) known.way = { lanes: [...known.way.lanes].reverse(), gates: [...known.way.gates].reverse().map((gate) => (gate.at === "start" ? { at: "end" } : gate.at === "end" ? { at: "start" } : gate)) };
        known.ribbon = ribbon;
        known.doubt.target = ribbon.unknown ? 1 : 0;
        known.gone = false;
        known.grow.target = 1;
        continue;
      }
      const ends = this.scene && !ribbon.inside ? this.ends(ribbon, true) : null;
      const fresh: Band = { key: ribbon.key, ribbon, way: ends && this.scene ? planWay(this.scene, ...ends) : null, grow: track(0), doubt: track(ribbon.unknown ? 1 : 0), light: track(1), gone: false, line: [] };
      fresh.grow.target = 1;
      this.bands.set(ribbon.key, fresh);
    }
    for (const band of this.bands.values()) {
      if (keys.has(band.key)) continue;
      band.gone = true;
      band.grow.target = 0;
    }
    this.giveWay();
    this.aim();
  }

  /** A name in a lane makes way for a tie that runs through it. */
  private giveWay(): void {
    for (const title of this.titles.values()) title.yields.target = 0;
    for (const band of this.bands.values()) {
      const ends = band.gone || !band.way ? null : this.ends(band.ribbon, true);
      if (!ends) continue;
      for (const point of wayPoints(band.way, ...ends, (id) => this.cells.get(id)?.a0.target ?? 0)) {
        const r = Math.hypot(point.x, point.y);
        const a = Math.atan2(point.y, point.x);
        for (const title of this.titles.values()) {
          // Along a branch name there is room for a tie; one that crosses it is in its way.
          if (Math.abs(title.r.target - r) > (title.scene.branch === null ? 7 : 9)) continue;
          const mid = (title.a0.target + title.a1.target) / 2;
          if (Math.abs(turnTo(mid, a)) < Math.min((title.a1.target - title.a0.target) / 2, (title.scene.text.length * 5) / r) + 0.02) title.yields.target = 1;
        }
      }
    }
  }

  /** What every light goes to, from the focus and the pointer. */
  aim(): void {
    const { focus } = this;
    for (const body of this.bodies.values()) {
      const own = body.id === focus.self || body.id === focus.goal;
      const kept = !focus.dim || own || (focus.family !== null && this.scene?.cell.get(body.scene.cell)?.head === focus.family) || focus.cells.has(body.scene.cell);
      body.light.target = own ? LIGHT.lit : kept ? LIGHT.rest : LIGHT.back;
      body.pick.target = own ? 1 : 0;
      body.hover.target = this.hovered === body.id ? 1 : 0;
      body.bloom.target = this.hovered === body.id ? 1 : 0;
    }
    for (const seat of this.seats.values()) {
      const own = seat.id === focus.self;
      const bright = focus.bright.get(seat.scene.hall);
      seat.light.target = own || !bright || (seat.scene.person !== null && bright.has(seat.scene.person)) ? LIGHT.rest : LIGHT.back;
      if (focus.dim && !bright && focus.self !== seat.scene.hall && focus.self?.startsWith(seat.scene.hall) !== true) seat.light.target = 0.3;
      seat.pick.target = own ? 1 : 0;
      seat.hover.target = this.hovered === seat.id ? 1 : 0;
      seat.bloom.target = this.hovered === seat.id ? 1 : 0;
    }
    this.dim.target = focus.dim ? 1 : 0;
    const group = this.scene?.cell.get(this.hoveredCell ?? "")?.group ?? null;
    for (const cell of this.cells.values()) {
      cell.pick.target = focus.cells.has(cell.id) || focus.self === cell.id || focus.goal === cell.id ? 1 : 0;
      // Hovering a part lights its whole group a little, so it reads as one body with its parts.
      cell.hover.target = this.hoveredCell === cell.id ? 1 : group !== null && cell.scene.group === group ? 0.35 : 0;
      cell.light.target = focus.dim ? LIGHT.back : LIGHT.rest;
    }
    const out = (tie: FocusTie) => this.only !== null && !this.only.has(tie.key);
    for (const band of this.bands.values()) {
      const { ties } = band.ribbon;
      const held = this.followed !== null && ties.some((tie) => tie.key === this.followed);
      band.light.target = band.gone || ties.every(out) ? 0 : held || this.pointed === band.key ? 2 : this.followed === null && this.pointed === null ? 1 : 0.4;
    }
    const followed = focus.ties.find((tie) => tie.key === this.followed);
    for (const branch of this.branches.values()) {
      if (branch.tie.key === followed?.key) continue;
      branch.gone = true;
      branch.grow.target = 0;
    }
    if (!followed?.gathered) return;
    const branch = this.branches.get(followed.key) ?? { tie: followed, grow: track(0), gone: false };
    branch.gone = false;
    branch.grow.target = 1;
    this.branches.set(followed.key, branch);
  }

  /** The mark with this scene id. */
  mark(id: string): Mark | undefined {
    return this.bodies.get(id) ?? this.seats.get(id);
  }

  /** The ends of a ribbon: where they are, or with `settled` where they are going. */
  ends({ near, far, ties }: Ribbon, settled = false): [WayEnd, WayEnd] | null {
    const now = (state: Track) => (settled ? state.target : state.value);
    const cellNow = (id: string) => {
      const cell = this.cells.get(id);
      return cell ? { r0: now(cell.r0), r1: now(cell.r1), a0: now(cell.a0), a1: now(cell.a1) } : null;
    };
    const markOf = (id: string): Polar | null => {
      const mark = this.mark(id);
      return mark ? { a: now(mark.a), r: now(mark.r) } : null;
    };
    /** Several bodies meet the ribbon at their middle. */
    const middle = (id: string): Polar | null => {
      const mark = markOf(id);
      if (mark) return mark;
      const cell = cellNow(id);
      if (!cell) return null;
      const mid = (cell.a0 + cell.a1) / 2;
      if (id !== far || ties.length < 2) return { a: mid, r: (cell.r0 + cell.r1) / 2 };
      const turns = ties.map((tie) => turnTo(mid, markOf(tie.far)?.a ?? mid));
      return { a: mid + (Math.min(...turns) + Math.max(...turns)) / 2, r: (cell.r0 + cell.r1) / 2 };
    };
    const end = (id: string, other: Polar | null): WayEnd | null => {
      if (id === WHEEL_VOTERS) return other && { kind: "rim", a: other.a, r: RIM };
      const mark = this.mark(id);
      const cell = cellNow(mark ? (mark.kind === "body" ? mark.scene.cell : mark.scene.hall) : id);
      const at = middle(id);
      if (!cell || !at) return null;
      if (mark) return { kind: "body", ...at, cell };
      // A ribbon leaves a chamber on the side its other end is on.
      const mid = (cell.a0 + cell.a1) / 2;
      const half = Math.max(0, (cell.a1 - cell.a0) / 2 - PORT / cell.r0);
      const aim = id === far && ties.length > 1 ? turnTo(mid, at.a) : turnTo(mid, other?.a ?? mid);
      return { kind: "cell", a: mid + Math.min(half, Math.max(-half, aim)), cell };
    };
    const a = end(near, middle(far) ?? middle(near));
    const b = end(far, middle(near) ?? middle(far));
    return a && b ? [a, b] : null;
  }

  /** The middle line of a ribbon in this frame, in wheel units. */
  lineOf(band: Band): Point[] {
    const ends = this.ends(band.ribbon);
    return ends ? wayPoints(band.way, ...ends, (id) => this.cells.get(id)?.a0.value ?? 0) : [];
  }

  /** Clear transient hover and parting state immediately (e.g. when tearing down the stage). */
  resetHover(): void {
    this.hovered = this.hoveredCell = this.pointed = this.followed = this.only = null;
    this.parting = false;
    this.parted.clear();
    for (const cell of this.cells.values()) place(cell.hover, 0);
    for (const mark of [...this.bodies.values(), ...this.seats.values()]) {
      place(mark.hover, 0);
      place(mark.bloom, 0);
      place(mark.ox, 0);
      place(mark.oy, 0);
    }
    this.aim();
  }

  /**
   * Compute gentle parting offsets for the immediate neighbors of the currently
   * hovered small mark. The hovered mark itself never moves; only its closest
   * same-cell neighbors smoothly nudge aside by a few pixels.
   */
  private updateParting(scale: number): void {
    for (const id of this.parted) {
      const mark = this.mark(id);
      if (mark) {
        mark.ox.target = 0;
        mark.oy.target = 0;
      }
    }
    this.parted.clear();
    if (!this.parting || !this.hovered || scale <= 0) return;
    const anchor = this.mark(this.hovered);
    if (!anchor || anchor.gone) return;
    const chair = anchor.kind === "seat" && anchor.scene.chair ? 1.12 : 1;
    const basePs = anchor.size.value * scale * chair * Math.min(1, Math.max(0, anchor.show.value));
    const extra = hoverBloomExtra(basePs);
    if (extra <= 0.02) return;
    const anchorCell = anchor.kind === "body" ? anchor.scene.cell : anchor.scene.hall;
    const ax = Math.cos(anchor.a.value) * anchor.r.value * scale;
    const ay = Math.sin(anchor.a.value) * anchor.r.value * scale;
    const siblings = anchor.kind === "body" ? this.bodies.values() : this.seats.values();
    for (const mark of siblings) {
      if (mark === anchor || mark.gone) continue;
      if ((mark.kind === "body" ? mark.scene.cell : mark.scene.hall) !== anchorCell) continue;
      // Picked and connected tie endpoints stay anchored where their arrows meet them.
      if (mark.pick.target > 0 || mark.light.target > 1.02 || this.lastReached.has(mark.id)) continue;
      const dx = Math.cos(mark.a.value) * mark.r.value * scale - ax;
      const dy = Math.sin(mark.a.value) * mark.r.value * scale - ay;
      const offset = neighborPartOffset(dx, dy, extra);
      if (!offset) continue;
      mark.ox.target = offset.x;
      mark.oy.target = offset.y;
      this.parted.add(mark.id);
    }
  }

  step(dt: number, now: number, scale = 0): boolean {
    let moving = false;
    const go = (state: Track, omega: number, epsilon?: number) => {
      if (follow(state, omega, dt, epsilon)) moving = true;
    };
    for (const cell of this.cells.values()) {
      go(cell.a0, OMEGA.layout, 0.0001);
      go(cell.a1, OMEGA.layout, 0.0001);
      go(cell.r0, OMEGA.layout, 0.02);
      go(cell.r1, OMEGA.layout, 0.02);
      go(cell.name, OMEGA.layout, 0.0002);
      go(cell.hover, OMEGA.hover);
      go(cell.pick, OMEGA.light);
      go(cell.light, OMEGA.light);
      if (now < cell.wake) moving = true;
      else go(cell.show, OMEGA.layout);
      if (cell.gone && cell.show.value < 0.004) this.cells.delete(cell.id);
    }
    for (const [id, title] of this.titles) {
      go(title.a0, OMEGA.layout, 0.0001);
      go(title.a1, OMEGA.layout, 0.0001);
      go(title.r, OMEGA.layout, 0.02);
      go(title.yields, OMEGA.light);
      if (now < title.wake) moving = true;
      else go(title.show, OMEGA.layout);
      if (title.gone && title.show.value < 0.004) this.titles.delete(id);
    }

    // A body lights up when the tie reaches it.
    let rim = 0;
    const reached = this.reached(now);
    if (reached === null) moving = true;
    for (const band of this.bands.values()) {
      const before = band.ribbon.after === null ? undefined : this.bands.get(band.ribbon.after);
      // A step of a route starts where the step before it arrives.
      if (before && !band.gone && before.grow.value < 0.75) moving = true;
      else go(band.grow, band.gone ? OMEGA.tieBack : OMEGA.tie);
      go(band.light, OMEGA.hover);
      go(band.doubt, OMEGA.layout);
      if (band.gone && band.grow.value < 0.01) this.bands.delete(band.key);
      const { near, far } = band.ribbon;
      if (band.gone || band.light.target === 0 || (near !== WHEEL_VOTERS && far !== WHEEL_VOTERS)) continue;
      if (far === WHEEL_VOTERS && band.grow.value < 0.6) continue;
      const line = this.lineOf(band);
      const at = far === WHEEL_VOTERS ? line[line.length - 1] : line[0];
      if (!at) continue;
      const angle = Math.atan2(at.y, at.x);
      if (this.rim.value < 0.05) place(this.rimAngle, angle);
      // To another side of the wheel the light goes out and comes on again; it does not run around.
      if (Math.abs(turnTo(this.rimAngle.value, angle)) > 0.4) {
        moving = true;
        continue;
      }
      rim = 1;
      this.rimAngle.target = this.rimAngle.value + turnTo(this.rimAngle.value, angle);
    }
    for (const [key, branch] of this.branches) {
      go(branch.grow, branch.gone ? OMEGA.hover : OMEGA.light);
      if (branch.gone && branch.grow.value < 0.01) this.branches.delete(key);
    }
    const cells = new Set<string>();
    for (const id of reached ?? this.lastReached) {
      const mark = this.mark(id);
      cells.add(mark ? (mark.kind === "body" ? mark.scene.cell : mark.scene.hall) : id);
    }
    for (const cell of this.cells.values()) {
      cell.reach.target = cells.has(cell.id) ? 1 : 0;
      go(cell.reach, OMEGA.light);
    }
    this.rim.target = rim;
    go(this.rim, OMEGA.light);
    go(this.dim, OMEGA.light);
    go(this.past, OMEGA.layout);
    go(this.rimAngle, OMEGA.layout);

    this.updateParting(scale);

    const marks = <T extends Mark>(map: Map<string, T>) => {
      for (const mark of map.values()) {
        go(mark.a, OMEGA.layout, 0.0001);
        go(mark.r, OMEGA.layout, 0.02);
        go(mark.size, OMEGA.layout, 0.01);
        go(mark.hover, OMEGA.hover);
        go(mark.bloom, OMEGA.part);
        go(mark.ox, OMEGA.part, 0.03);
        go(mark.oy, OMEGA.part, 0.03);
        go(mark.pick, OMEGA.light);
        const held = mark.light.target;
        if (this.lastReached.has(mark.id)) mark.light.target = LIGHT.lit;
        go(mark.light, OMEGA.light);
        mark.light.target = held;
        if (mark.kind === "seat") go(mark.tint, OMEGA.light);
        go(mark.hollow, OMEGA.layout);
        if (now < mark.wake) moving = true;
        else go(mark.show, OMEGA.layout);
        if (mark.gone && mark.show.value < 0.004) map.delete(mark.id);
      }
    };
    marks(this.bodies);
    marks(this.seats);
    return moving;
  }

  private lastReached: ReadonlySet<string> = new Set();
  /** The far ends the light has come to; null while more is on its way. */
  private reached(now: number): ReadonlySet<string> | null {
    const out = new Set<string>();
    let waiting = false;
    const arrived = new Set<string>();
    for (const band of this.bands.values()) if (!band.gone && band.grow.value > 0.6) for (const tie of band.ribbon.ties) arrived.add(tie.key);
    const drawn = new Set(this.focus.ribbons.flatMap((ribbon) => ribbon.ties.map((tie) => tie.key)));
    for (const tie of this.focus.ties) {
      if (this.only !== null && !this.only.has(tie.key)) continue;
      let there = arrived.has(tie.key);
      if (!drawn.has(tie.key)) {
        // Inside a family nothing is drawn: the light itself runs outward from the pick.
        const a = this.mark(tie.near);
        const b = this.mark(tie.far);
        const way = a && b ? Math.hypot(a.r.value - b.r.value, turnTo(a.a.value, b.a.value) * b.r.value) : 0;
        there = now - this.focusAt > 60 + way * SPREAD_MS;
        if (!there) waiting = true;
      }
      if (there) out.add(tie.far);
    }
    this.lastReached = out;
    return waiting ? null : out;
  }

  /** Everything on its place at once, for a reader who asked for less motion. */
  settle(): void {
    const end = (...states: Track[]) => states.forEach((state) => place(state, state.target));
    this.focusAt = -Infinity;
    for (const band of [...this.bands.values()]) {
      if (band.gone) this.bands.delete(band.key);
      end(band.grow, band.light, band.doubt);
    }
    for (const [key, branch] of [...this.branches]) {
      if (branch.gone) this.branches.delete(key);
      end(branch.grow);
    }
    const reached = this.reached(0) ?? this.lastReached;
    const reachedCells = new Set([...reached].map((id) => this.scene?.body.get(id)?.cell ?? id.split("#")[0]));
    for (const cell of [...this.cells.values()]) {
      if (cell.gone) this.cells.delete(cell.id);
      end(cell.a0, cell.a1, cell.r0, cell.r1, cell.show, cell.hover, cell.pick, cell.light, cell.name);
      place(cell.reach, reachedCells.has(cell.id) ? 1 : 0);
      cell.wake = 0;
    }
    for (const [id, title] of [...this.titles]) {
      if (title.gone) this.titles.delete(id);
      end(title.a0, title.a1, title.r, title.show, title.yields);
      title.wake = 0;
    }
    this.parted.clear();
    for (const mark of [...this.bodies.values(), ...this.seats.values()]) {
      if (mark.gone) (mark.kind === "body" ? this.bodies : this.seats).delete(mark.id);
      end(mark.a, mark.r, mark.size, mark.show, mark.hover, mark.bloom, mark.pick, mark.light);
      place(mark.ox, 0);
      place(mark.oy, 0);
      if (reached.has(mark.id)) place(mark.light, LIGHT.lit);
      if (mark.kind === "seat") end(mark.tint);
      end(mark.hollow);
      mark.wake = 0;
    }
    place(this.dim, this.dim.target);
    place(this.past, this.past.target);
    const voters = [...this.bands.values()].find(({ ribbon }) => ribbon.near === WHEEL_VOTERS || ribbon.far === WHEEL_VOTERS);
    place(this.rim, voters ? 1 : 0);
    const line = voters ? this.lineOf(voters) : [];
    const at = voters?.ribbon.near === WHEEL_VOTERS ? line[0] : line[line.length - 1];
    if (at) place(this.rimAngle, Math.atan2(at.y, at.x));
  }
}
