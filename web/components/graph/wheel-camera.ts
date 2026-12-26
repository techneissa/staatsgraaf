import { follow, OMEGA, place, track } from "@/lib/motion";

/** The closest look: names of single gemeenten fit. */
export const MAX_ZOOM = 9;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * Where the wheel is on the screen. The fit (centre and scale of the whole
 * wheel in its column) and the reader's view (zoom and shift, in wheel units)
 * move apart from each other, so a column that changes width never throws away
 * the view. Zoom and shift follow with one omega: the point under the pointer
 * then stays under it for the whole of a zoom.
 */
export class WheelCamera {
  readonly cx = track(0);
  readonly cy = track(0);
  readonly fit = track(1);
  readonly k = track(1);
  readonly x = track(0);
  readonly y = track(0);
  private omega: number = OMEGA.zoom;
  private ready = false;

  /** `view` is half the width of the drawing in wheel units, `radius` that of the wheel. */
  constructor(
    private readonly view: number,
    private readonly radius: number,
  ) {}

  get scale(): number {
    return this.fit.value * this.k.value;
  }
  get left(): number {
    return this.cx.value + this.x.value * this.fit.value;
  }
  get top(): number {
    return this.cy.value + this.y.value * this.fit.value;
  }
  get zoomed(): boolean {
    return this.k.target > 1.001;
  }

  /** The column has a new box of which the lowest `inset` is not the wheel's; `moved` is how far its corner went, so the wheel eases from where it was seen. */
  resize(width: number, height: number, inset: number, moved: { x: number; y: number }, still: boolean): void {
    this.cx.target = width / 2;
    this.cy.target = (height - inset) / 2;
    this.fit.target = Math.max(0.05, Math.min(width, height - inset) / (2 * this.view));
    if (!this.ready || still) {
      for (const state of [this.cx, this.cy, this.fit]) place(state, state.target);
      this.ready = true;
      return;
    }
    this.cx.value -= moved.x;
    this.cy.value -= moved.y;
  }

  private bound(k: number): number {
    return this.radius * (k - 1);
  }

  /** Zoom to `k` with the point (px, py) staying in its place. */
  zoomTo(px: number, py: number, k: number, direct = false): void {
    const next = clamp(k, 1, MAX_ZOOM);
    const ax = (px - this.cx.target) / this.fit.target;
    const ay = (py - this.cy.target) / this.fit.target;
    const ratio = next / this.k.target;
    const limit = this.bound(next);
    this.k.target = next;
    this.x.target = clamp(ax - (ax - this.x.target) * ratio, -limit, limit);
    this.y.target = clamp(ay - (ay - this.y.target) * ratio, -limit, limit);
    this.omega = OMEGA.zoom;
    if (direct) this.settle();
  }

  zoomBy(px: number, py: number, factor: number): void {
    this.zoomTo(px, py, this.k.target * factor);
  }

  /** Put a wheel point in the middle at zoom `k`, or as near as the edge allows. */
  lookAt(wx: number, wy: number, k: number): void {
    const next = clamp(k, 1, MAX_ZOOM);
    const limit = this.bound(next);
    this.k.target = next;
    this.x.target = clamp(-wx * next, -limit, limit);
    this.y.target = clamp(-wy * next, -limit, limit);
    this.omega = OMEGA.travel;
  }

  /** The view stops where it is, for a hand that takes hold of it. */
  hold(): { x: number; y: number } {
    for (const state of [this.k, this.x, this.y]) place(state, state.value);
    return { x: this.x.value, y: this.y.value };
  }

  /** The view under a hand: exact inside the edge, giving way slower past it. */
  dragTo(x: number, y: number): void {
    const limit = this.bound(this.k.value);
    const give = this.radius * 0.3;
    const soft = (value: number) => {
      const over = Math.abs(value) - limit;
      return over <= 0 ? value : Math.sign(value) * (limit + (over * give) / (over + give));
    };
    place(this.x, soft(x));
    place(this.y, soft(y));
  }

  /** Let go with a speed in wheel units a second: the view glides on, or comes back inside the edge. */
  release(vx: number, vy: number): void {
    const limit = this.bound(this.k.target);
    const stop = (state: { value: number }, speed: number) => clamp(state.value + speed / OMEGA.glide, -limit, limit);
    this.x.target = stop(this.x, vx);
    this.y.target = stop(this.y, vy);
    const free = Math.abs(this.x.value) <= limit && Math.abs(this.y.value) <= limit;
    // A target at the distance the speed carries makes the filter a plain glide to a stop.
    this.x.velocity = free ? vx : 0;
    this.y.velocity = free ? vy : 0;
    this.omega = free ? OMEGA.glide : OMEGA.fit;
  }

  settle(): void {
    for (const state of [this.cx, this.cy, this.fit, this.k, this.x, this.y]) place(state, state.target);
  }

  step(dt: number): boolean {
    let moving = follow(this.cx, OMEGA.fit, dt, 0.05);
    moving = follow(this.cy, OMEGA.fit, dt, 0.05) || moving;
    moving = follow(this.fit, OMEGA.fit, dt, 0.0001) || moving;
    moving = follow(this.k, this.omega, dt, 0.0005) || moving;
    moving = follow(this.x, this.omega, dt, 0.15) || moving;
    moving = follow(this.y, this.omega, dt, 0.15) || moving;
    return moving;
  }
}
