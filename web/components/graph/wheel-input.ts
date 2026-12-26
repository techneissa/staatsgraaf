import type { Hit, WheelStage } from "./wheel-stage";

export type Tap = { hit: Hit; touch: boolean; shift: boolean };

/** How far a shape's answer reaches past its edge, in CSS pixels. */
const REACH = { mouse: 7, touch: 20 } as const;
/** A finger wobbles more than a mouse: only a real drag cancels a tap. */
const SLOP = { mouse: 4, touch: 10 } as const;
const DOUBLE_MS = 340;
/** How far back a drag looks for the speed it is let go with. */
const SPEED_MS = 80;

type Finger = { x: number; y: number };

/**
 * Mouse, pen, trackpad and fingers. One finger drags once the wheel is zoomed
 * and scrolls the page before that; two fingers always zoom. A drag that is
 * let go glides on, and a hand on the wheel stops it.
 */
export function attachInput(host: HTMLElement, stage: WheelStage, on: { tap: (tap: Tap) => void; twice: (tap: Tap) => void }): () => void {
  const fingers = new Map<number, Finger>();
  let grip: { x: number; y: number; vx: number; vy: number } | null = null;
  let pinch: { distance: number; k: number; wx: number; wy: number } | null = null;
  let start: { x: number; y: number; touch: boolean } | null = null;
  let moved = false;
  let trail: { t: number; x: number; y: number }[] = [];
  let lastTap: { t: number; x: number; y: number } | null = null;
  const { camera } = stage;

  const local = (event: { clientX: number; clientY: number }): Finger => {
    const box = host.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const units = () => 1 / camera.fit.value;

  const startPinch = () => {
    const [a, b] = [...fingers.values()];
    camera.hold();
    const x = (a.x + b.x) / 2;
    const y = (a.y + b.y) / 2;
    pinch = { distance: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), k: camera.k.value, wx: (x - camera.left) / camera.scale, wy: (y - camera.top) / camera.scale };
    grip = null;
    moved = true;
    stage.unpoint();
  };
  const startGrip = (at: Finger) => {
    const held = camera.hold();
    grip = { x: at.x, y: at.y, vx: held.x, vy: held.y };
    trail = [{ t: performance.now(), x: at.x, y: at.y }];
  };

  const down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const at = local(event);
    fingers.set(event.pointerId, at);
    if (fingers.size === 2) {
      startPinch();
      return;
    }
    if (fingers.size > 2) return;
    start = { ...at, touch: event.pointerType === "touch" };
    moved = false;
    if (camera.zoomed || event.pointerType !== "touch") startGrip(at);
    // A finger shows at once what it is on, before it is known to be a tap.
    if (start.touch) stage.point(at.x, at.y, REACH.touch, true);
  };

  const move = (event: PointerEvent) => {
    const at = local(event);
    if (!fingers.has(event.pointerId)) {
      if (event.pointerType !== "touch") stage.point(at.x, at.y, REACH.mouse);
      return;
    }
    fingers.set(event.pointerId, at);
    if (pinch && fingers.size >= 2) {
      const [a, b] = [...fingers.values()];
      const x = (a.x + b.x) / 2;
      const y = (a.y + b.y) / 2;
      const k = (pinch.k * Math.max(20, Math.hypot(a.x - b.x, a.y - b.y))) / pinch.distance;
      camera.zoomTo(x, y, k, true);
      // The point that was between the fingers stays between them.
      camera.dragTo((x - camera.cx.value) * units() - pinch.wx * camera.k.value, (y - camera.cy.value) * units() - pinch.wy * camera.k.value);
      stage.viewChanged();
      return;
    }
    if (!start) return;
    if (!moved) {
      if (Math.hypot(at.x - start.x, at.y - start.y) <= SLOP[start.touch ? "touch" : "mouse"]) return;
      moved = true;
      stage.unpoint();
      if (!grip) return;
      startGrip(at);
      host.setPointerCapture(event.pointerId);
      host.style.cursor = "grabbing";
    }
    if (!grip) return;
    camera.dragTo(grip.vx + (at.x - grip.x) * units(), grip.vy + (at.y - grip.y) * units());
    const now = performance.now();
    trail.push({ t: now, x: at.x, y: at.y });
    while (trail.length > 2 && now - trail[0].t > SPEED_MS) trail.shift();
    stage.viewChanged();
  };

  const up = (event: PointerEvent) => {
    if (!fingers.delete(event.pointerId)) return;
    if (pinch) {
      if (fingers.size >= 2) return;
      pinch = null;
      const [left] = fingers.values();
      // The finger that stays goes on as a drag.
      if (left) startGrip(left);
      else {
        camera.release(0, 0);
        stage.viewChanged();
      }
      return;
    }
    if (fingers.size > 0) return;
    host.style.cursor = "";
    const touch = start?.touch ?? false;
    if (moved && grip) {
      const now = performance.now();
      const [first] = trail;
      const last = trail[trail.length - 1];
      const span = last.t - first.t;
      // A hand that stopped before it let go gives no speed.
      const fast = span > 8 && now - last.t < 50 && !stage.still ? 1000 / span : 0;
      camera.release((last.x - first.x) * units() * fast, (last.y - first.y) * units() * fast);
      stage.viewChanged();
    } else if (!moved && start && event.type === "pointerup") {
      const now = performance.now();
      const at = local(event);
      const tap: Tap = { hit: stage.hit(at.x, at.y, REACH[touch ? "touch" : "mouse"]), touch, shift: event.shiftKey };
      if (lastTap && now - lastTap.t < DOUBLE_MS && Math.hypot(at.x - lastTap.x, at.y - lastTap.y) < 24) {
        lastTap = null;
        on.twice(tap);
      } else {
        lastTap = { t: now, ...at };
        on.tap(tap);
      }
      host.focus({ preventScroll: true });
    }
    grip = null;
    start = null;
    if (touch) stage.unpoint();
  };

  const leave = (event: PointerEvent) => {
    if (event.pointerType !== "touch" && fingers.size === 0) stage.unpoint();
  };

  const wheel = (event: WheelEvent) => {
    // Fully out and still going out: the scroll belongs to the page.
    if (!camera.zoomed && event.deltaY > 0) return;
    event.preventDefault();
    const at = local(event);
    const line = event.deltaMode === 1 ? 16 : 1;
    // A trackpad pinch arrives as a wheel with ctrl held, in much smaller steps.
    const step = Math.max(-240, Math.min(240, event.deltaY * line)) * (event.ctrlKey ? 0.011 : 0.0021);
    stage.zoomBy(Math.exp(-step), at.x, at.y);
  };

  // The browser would take two fingers for a page zoom, and one on a zoomed wheel for a scroll.
  const claim = (event: TouchEvent) => {
    if ((event.touches.length > 1 || camera.zoomed) && event.cancelable) event.preventDefault();
  };

  host.addEventListener("pointerdown", down);
  host.addEventListener("pointermove", move);
  host.addEventListener("pointerup", up);
  host.addEventListener("pointercancel", up);
  host.addEventListener("pointerleave", leave);
  host.addEventListener("wheel", wheel, { passive: false });
  host.addEventListener("touchstart", claim, { passive: false });
  host.addEventListener("touchmove", claim, { passive: false });
  return () => {
    host.removeEventListener("pointerdown", down);
    host.removeEventListener("pointermove", move);
    host.removeEventListener("pointerup", up);
    host.removeEventListener("pointercancel", up);
    host.removeEventListener("pointerleave", leave);
    host.removeEventListener("wheel", wheel);
    host.removeEventListener("touchstart", claim);
    host.removeEventListener("touchmove", claim);
  };
}
