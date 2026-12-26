import { follow, OMEGA, place, track, type Track } from "@/lib/motion";
import { WHEEL_RINGS, WHEEL_VOTERS } from "@/lib/wheel";
import { cellPort, type Curve, type Point, type Polar } from "@/lib/wheel-curve";
import { NO_FOCUS, type FocusTie, type WheelFocus } from "@/lib/wheel-focus";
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
  pick: Track;
  /** 0 a filled shape, 1 an open one: a seat without a known person, a body nothing dated speaks for on a past date. */
  hollow: Track;
  /** Not before this time (ms): the first appearance runs outward from the core. */
  wake: number;
  gone: boolean;
  /** Where it was last drawn, in CSS pixels. */
  px: number;
  py: number;
  ps: number;
  /** The same place without the magnifier. */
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
  /** How far the magnifier is open in this cell. */
  lens: Track;
  wake: number;
  gone: boolean;
};
export type Title = { scene: SceneTitle; a0: Track; a1: Track; r: Track; show: Track; wake: number; gone: boolean };
export type Tie = {
  key: string;
  tie: FocusTie;
  grow: Track;
  /** 1 when nothing dated says that it held on the past date shown. */
  doubt: Track;
  /** 0 set aside, 1 drawn, 2 followed. */
  light: Track;
  wake: number;
  gone: boolean;
  curve: Curve | null;
  /** The drawn line in CSS pixels, for the pointer. */
  line: Point[];
};

const isOpen = (entry: SceneBody | SceneSeat) => ("person" in entry ? entry.person === null : entry.unknown);

const [FRAME_IN, FRAME_OUT] = WHEEL_RINGS.frame;
export const RIM = (FRAME_IN + FRAME_OUT) / 2;
/** A chamber's ties end this far inside its cell's edge. */
const PORT = 3;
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
  ties = new Map<string, Tie>();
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
  /** The mouse, in CSS pixels, as the middle of the magnifier; null for a finger, which would cover it. */
  lens: Point | null = null;
  /** Titles and cells whose name can be read in the last frame. */
  readonly readable = new Set<string>();
  /** The tie the pointer or the keyboard is on. */
  followed: string | null = null;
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
        lens: track(0),
        wake: wake(entry.r0),
        gone: false,
      };
      cell.scene = entry;
      cell.gone = false;
      cell.show.target = 1;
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
        pick: track(0),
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
      const title: Title = known ?? { scene: entry, a0: track(entry.a0), a1: track(entry.a1), r: track(entry.r), show: track(0), wake: wake(entry.r), gone: false };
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
    const keys = new Set<string>();
    for (const tie of focus.ties) {
      keys.add(tie.key);
      const known = this.ties.get(tie.key);
      if (known) {
        // The tie the reader followed is already whole: it stays, seen from its other end.
        if (known.tie.near !== tie.near && known.grow.value < 0.98) place(known.grow, 0);
        known.tie = tie;
        known.doubt.target = tie.unknown ? 1 : 0;
        known.gone = false;
        known.grow.target = 1;
        continue;
      }
      const fresh: Tie = { key: tie.key, tie, grow: track(0), doubt: track(tie.unknown ? 1 : 0), light: track(1), wake: now, gone: false, curve: null, line: [] };
      fresh.grow.target = 1;
      this.ties.set(tie.key, fresh);
    }
    for (const tie of this.ties.values()) {
      if (keys.has(tie.key)) continue;
      tie.gone = true;
      tie.grow.target = 0;
    }
    this.aim();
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
    }
    for (const seat of this.seats.values()) {
      const own = seat.id === focus.self;
      const bright = focus.bright.get(seat.scene.hall);
      seat.light.target = own || !bright || (seat.scene.person !== null && bright.has(seat.scene.person)) ? LIGHT.rest : LIGHT.back;
      if (focus.dim && !bright && focus.self !== seat.scene.hall && focus.self?.startsWith(seat.scene.hall) !== true) seat.light.target = 0.3;
      seat.pick.target = own ? 1 : 0;
      seat.hover.target = this.hovered === seat.id ? 1 : 0;
    }
    this.dim.target = focus.dim ? 1 : 0;
    // A cell that ties run to stays as it is: its bodies are where the ties end.
    const tied = new Set(focus.ties.map((tie) => this.scene?.body.get(tie.far)?.cell ?? tie.far));
    const group = this.scene?.cell.get(this.hoveredCell ?? "")?.group ?? null;
    for (const cell of this.cells.values()) {
      cell.pick.target = focus.cells.has(cell.id) || focus.self === cell.id || focus.goal === cell.id ? 1 : 0;
      // Hovering a part lights its whole group a little, so it reads as one body with its parts.
      cell.hover.target = this.hoveredCell === cell.id ? 1 : group !== null && cell.scene.group === group ? 0.35 : 0;
      cell.lens.target = this.lens !== null && this.hoveredCell === cell.id && !tied.has(cell.id) && cell.pick.target === 0 ? 1 : 0;
      cell.light.target = focus.dim ? LIGHT.back : LIGHT.rest;
    }
    for (const tie of this.ties.values()) tie.light.target = this.only !== null && !this.only.has(tie.key) ? 0 : this.followed === null ? 1 : this.followed === tie.key ? 2 : 0.35;
    for (const tie of this.ties.values()) if (tie.gone) tie.light.target = 0;
  }

  /** The mark with this scene id. */
  mark(id: string): Mark | undefined {
    return this.bodies.get(id) ?? this.seats.get(id);
  }

  /** Where a tie's end is now, seen from its other end; `size` is what to keep clear of. */
  end(id: string, other: Polar): (Polar & { size: number; branch: SceneCell["branch"] | null }) | null {
    if (id === WHEEL_VOTERS) return { a: other.a, r: RIM, size: 0, branch: null };
    const mark = this.mark(id);
    if (mark) return { a: mark.a.value, r: mark.r.value, size: mark.size.value * (1 + 0.25 * mark.pick.value) + 2.2, branch: mark.scene.branch };
    const cell = this.cells.get(id);
    if (!cell) return null;
    return { ...cellPort({ r0: cell.r0.value, r1: cell.r1.value, a0: cell.a0.value, a1: cell.a1.value }, other, PORT), size: 0, branch: cell.scene.branch };
  }

  /** The middle of a mark or a hall, before its ties are known. */
  middle(id: string, seenFrom?: string): Polar {
    // The voters are all around: their tie comes straight in from the rim.
    if (id === WHEEL_VOTERS && seenFrom !== undefined) return { a: this.middle(seenFrom).a, r: RIM };
    const mark = this.mark(id);
    if (mark) return { a: mark.a.value, r: mark.r.value };
    const cell = this.cells.get(id);
    return cell ? { a: (cell.a0.value + cell.a1.value) / 2, r: (cell.r0.value + cell.r1.value) / 2 } : { a: 0, r: RIM };
  }

  step(dt: number, now: number): boolean {
    let moving = false;
    const go = (state: Track, omega: number, epsilon?: number) => {
      if (follow(state, omega, dt, epsilon)) moving = true;
    };
    for (const cell of this.cells.values()) {
      go(cell.a0, OMEGA.layout, 0.0001);
      go(cell.a1, OMEGA.layout, 0.0001);
      go(cell.r0, OMEGA.layout, 0.02);
      go(cell.r1, OMEGA.layout, 0.02);
      go(cell.hover, OMEGA.hover);
      go(cell.pick, OMEGA.light);
      go(cell.light, OMEGA.light);
      go(cell.lens, OMEGA.light);
      if (now < cell.wake) moving = true;
      else go(cell.show, OMEGA.layout);
      if (cell.gone && cell.show.value < 0.004) this.cells.delete(cell.id);
    }
    for (const [id, title] of this.titles) {
      go(title.a0, OMEGA.layout, 0.0001);
      go(title.a1, OMEGA.layout, 0.0001);
      go(title.r, OMEGA.layout, 0.02);
      if (now < title.wake) moving = true;
      else go(title.show, OMEGA.layout);
      if (title.gone && title.show.value < 0.004) this.titles.delete(id);
    }

    // A body lights up when the tie reaches it.
    let rim = 0;
    const reached = new Set<string>();
    for (const tie of this.ties.values()) {
      const before = tie.tie.after ? this.ties.get(tie.tie.after) : undefined;
      // A step of a route starts where the step before it arrives.
      if (now < tie.wake || (before && !tie.gone && before.grow.value < 0.75)) moving = true;
      else go(tie.grow, tie.gone ? OMEGA.tieBack : OMEGA.tie);
      go(tie.light, OMEGA.hover);
      go(tie.doubt, OMEGA.layout);
      if (tie.gone && tie.grow.value < 0.01) this.ties.delete(tie.key);
      if (tie.gone || tie.grow.value < 0.6 || tie.light.target < 0.3) continue;
      reached.add(tie.tie.far);
      if (tie.tie.far !== WHEEL_VOTERS) continue;
      rim = 1;
      const angle = this.middle(tie.tie.near).a;
      if (this.rim.value < 0.02) place(this.rimAngle, angle);
      this.rimAngle.target = this.rimAngle.value + turnTo(this.rimAngle.value, angle);
    }
    this.rim.target = rim;
    go(this.rim, OMEGA.light);
    go(this.dim, OMEGA.light);
    go(this.past, OMEGA.layout);
    go(this.rimAngle, OMEGA.layout);

    const marks = <T extends Mark>(map: Map<string, T>) => {
      for (const mark of map.values()) {
        go(mark.a, OMEGA.layout, 0.0001);
        go(mark.r, OMEGA.layout, 0.02);
        go(mark.size, OMEGA.layout, 0.01);
        go(mark.hover, OMEGA.hover);
        go(mark.pick, OMEGA.light);
        const held = mark.light.target;
        if (reached.has(mark.id)) mark.light.target = LIGHT.lit;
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

  /** Everything on its place at once, for a reader who asked for less motion. */
  settle(): void {
    const end = (...states: Track[]) => states.forEach((state) => place(state, state.target));
    const reached = new Set([...this.ties.values()].filter((tie) => !tie.gone).map((tie) => tie.tie.far));
    for (const cell of [...this.cells.values()]) {
      if (cell.gone) this.cells.delete(cell.id);
      end(cell.a0, cell.a1, cell.r0, cell.r1, cell.show, cell.hover, cell.pick, cell.light);
      place(cell.lens, 0);
      cell.wake = 0;
    }
    for (const [id, title] of [...this.titles]) {
      if (title.gone) this.titles.delete(id);
      end(title.a0, title.a1, title.r, title.show);
      title.wake = 0;
    }
    for (const tie of [...this.ties.values()]) {
      if (tie.gone) this.ties.delete(tie.key);
      end(tie.grow, tie.light, tie.doubt);
      tie.wake = 0;
    }
    for (const mark of [...this.bodies.values(), ...this.seats.values()]) {
      if (mark.gone) (mark.kind === "body" ? this.bodies : this.seats).delete(mark.id);
      end(mark.a, mark.r, mark.size, mark.show, mark.hover, mark.pick, mark.light);
      if (reached.has(mark.id)) place(mark.light, LIGHT.lit);
      if (mark.kind === "seat") end(mark.tint);
      end(mark.hollow);
      mark.wake = 0;
    }
    place(this.dim, this.dim.target);
    place(this.past, this.past.target);
    const voters = this.focus.ties.find((tie) => tie.far === WHEEL_VOTERS);
    place(this.rim, voters ? 1 : 0);
    if (voters) place(this.rimAngle, this.middle(voters.near).a);
  }
}
