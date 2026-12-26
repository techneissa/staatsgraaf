"use client";

import { useImperativeHandle, useRef, type Ref } from "react";

/** Clear of the handles that open the side panels. */
const EDGE = 24;

export type WheelTipHandle = {
  show: (title: string, detail: string | null) => void;
  /** Over the point (x, y), clear of a shape of radius `clear`. */
  move: (x: number, y: number, clear: number) => void;
  hide: () => void;
};

/**
 * The name of what is under the pointer. It sits on the body, not on the
 * pointer, and is moved outside React, so it keeps up with the drawing.
 */
export function WheelTip({ ref }: { ref: Ref<WheelTipHandle> }) {
  const box = useRef<HTMLDivElement | null>(null);
  const title = useRef<HTMLSpanElement | null>(null);
  const detail = useRef<HTMLSpanElement | null>(null);
  useImperativeHandle(
    ref,
    () => ({
      show: (name, more) => {
        if (!box.current || !title.current || !detail.current) return;
        title.current.textContent = name;
        detail.current.textContent = more ?? "";
        detail.current.hidden = !more;
        box.current.style.opacity = "1";
      },
      move: (x, y, clear) => {
        const element = box.current;
        const parent = element?.offsetParent;
        if (!element || !parent) return;
        const width = element.offsetWidth;
        const height = element.offsetHeight;
        const left = Math.max(EDGE, Math.min(parent.clientWidth - width - EDGE, x - width / 2));
        // Above the body; below it where there is no room above.
        const above = y - clear - height - 9;
        const top = above < 4 ? y + clear + 9 : above;
        element.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
      },
      hide: () => {
        if (box.current) box.current.style.opacity = "0";
      },
    }),
    [],
  );
  return (
    <div
      ref={box}
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 z-10 flex w-max max-w-[16rem] flex-col rounded-sm bg-ink px-2 py-1 text-center text-xs leading-snug text-surface opacity-0 shadow transition-opacity duration-100 [overflow-wrap:anywhere]"
    >
      <span ref={title} className="font-semibold" />
      <span ref={detail} className="opacity-75" />
    </div>
  );
}
