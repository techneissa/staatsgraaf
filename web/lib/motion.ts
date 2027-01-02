/**
 * The motion of the graph: one critically damped filter for every number that
 * moves (a body's angle, a cell's edge, the zoom, a tie's length).
 *
 * It has no schedule to cancel. A new target in the middle of a move carries
 * on from the present value and speed, so a reader can pick five bodies in a
 * second without a jump. The step is the exact solution, not an integration,
 * so the picture is the same at 60 and 120 frames a second and after a slow
 * frame.
 *
 * Numbers that follow with the same `omega` keep their linear order: the
 * filter's response is never negative, so every value on the way is a weighted
 * mean of the targets it had. Bodies and the cell around them share one omega,
 * so a body can not leave its cell or pass its neighbour, even when a move is
 * interrupted.
 */
export type Track = { value: number; velocity: number; target: number };

/** Speeds in 1/s; a move is 90% done after about 3.9 / omega seconds. */
export const OMEGA = {
  /** Bodies, cells and halls taking a new place. */
  layout: 11,
  /** Light: a body fading back or lighting up. */
  light: 16,
  /** The answer to the pointer. */
  hover: 30,
  /** Calm hover focus bloom and gentle neighbor parting. */
  part: 12,
  /** A tie growing from the picked body, and drawing back. */
  tie: 9,
  tieBack: 18,
  /** The view: a wheel notch, a zoom to a body, a drag let go. */
  zoom: 20,
  travel: 7.5,
  glide: 3.2,
  /** The wheel taking the size of its column. */
  fit: 14,
} as const;

export function track(value: number): Track {
  return { value, velocity: 0, target: value };
}

/** Put a track on a value with no residue. */
export function place(state: Track, value: number): void {
  state.value = value;
  state.target = value;
  state.velocity = 0;
}

/** One exact step toward the target; true while the value still moves by more than `epsilon`. */
export function follow(state: Track, omega: number, dt: number, epsilon = 0.001): boolean {
  const offset = state.value - state.target;
  if (offset === 0 && state.velocity === 0) return false;
  if (Math.abs(offset) < epsilon && Math.abs(state.velocity) < epsilon * omega) {
    state.value = state.target;
    state.velocity = 0;
    // The last hair of the move still has to be drawn.
    return true;
  }
  const slope = state.velocity + omega * offset;
  const decay = Math.exp(-omega * dt);
  state.value = state.target + (offset + slope * dt) * decay;
  state.velocity = (state.velocity - omega * slope * dt) * decay;
  return true;
}

/**
 * Live reduced-motion preference. The canvas reads this when it starts a move
 * rather than once at mount, so changing the system setting takes effect
 * without a reload.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Run a DOM update inside a document view transition, so the whole page
 * cross-fades instead of cutting (the theme switch). `flag` is written to
 * `html[data-vt]` for the length of the transition so globals.css can tell
 * this transition from a page navigation. Without the API, or under reduced
 * motion, the update runs at once.
 */
export function withPageTransition(update: () => void, flag: string): void {
  const doc = typeof document === "undefined" ? null : document;
  const start = (doc as (Document & { startViewTransition?: (callback: () => void) => { finished: Promise<void> } }) | null)
    ?.startViewTransition;
  if (!doc || typeof start !== "function" || prefersReducedMotion()) {
    update();
    return;
  }
  const root = doc.documentElement;
  root.setAttribute("data-vt", flag);
  const transition = start.call(doc, update);
  const clear = () => {
    if (root.getAttribute("data-vt") === flag) root.removeAttribute("data-vt");
  };
  transition.finished.then(clear, clear);
}
