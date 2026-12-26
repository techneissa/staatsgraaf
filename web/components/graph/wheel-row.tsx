"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * The row under the wheel, for what a pick can be asked. It has its own room:
 * nothing in it lies over the drawing, and the wheel makes way for its height.
 * It wraps, and on a phone it is one line that scrolls sideways.
 */
export function WheelRow({ open, label, onHeight, children }: { open: boolean; label: string; onHeight: (height: number) => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement | null>(null);
  const report = useRef(onHeight);
  report.current = onHeight;
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const size = new ResizeObserver(() => report.current(element.offsetHeight));
    size.observe(element);
    return () => size.disconnect();
  }, []);
  return (
    <div
      ref={box}
      role="group"
      aria-label={label}
      inert={!open}
      className={`absolute inset-x-0 bottom-0 z-10 flex min-h-12 items-center gap-1.5 border-t border-line bg-surface-inset px-3 py-2 transition-[translate,opacity] duration-200 ease-out max-sm:overflow-x-auto max-sm:overscroll-x-contain max-sm:[scrollbar-width:none] sm:flex-wrap max-sm:[&::-webkit-scrollbar]:hidden ${
        open ? "" : "translate-y-full opacity-0"
      }`}
    >
      {children}
    </div>
  );
}

export function RowButton({ pressed, title, onClick, onPointerEnter, onPointerLeave, children }: { pressed?: boolean; title?: string; onClick: () => void; onPointerEnter?: () => void; onPointerLeave?: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={title}
      onClick={onClick}
      onPointerEnter={(event) => event.pointerType === "mouse" && onPointerEnter?.()}
      onPointerLeave={onPointerLeave}
      className={`flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm border px-2.5 text-xs font-medium pointer-coarse:min-h-11 pointer-coarse:text-sm ${
        pressed ? "border-accent bg-accent-soft text-accent-text" : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
