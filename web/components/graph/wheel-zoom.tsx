"use client";

import { Maximize, Minus, Plus, type IconNode } from "lucide";
import { LucideIcon } from "@/components/icons/lucide-icon";
import { useT } from "@/components/i18n/use-t";

/** Zoom without a wheel or two fingers. */
export function WheelZoom({ zoomed, above, onZoom, onFit }: { zoomed: boolean; /** The height of the row under the wheel. */ above: number; onZoom: (factor: number) => void; onFit: () => void }) {
  const t = useT("graph");
  const button = (label: string, icon: IconNode, run: () => void, disabled = false) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={run}
      disabled={disabled}
      className="flex h-8 w-8 items-center justify-center text-ink-muted hover:bg-surface-raised hover:text-ink disabled:opacity-35 pointer-coarse:h-11 pointer-coarse:w-11"
    >
      <LucideIcon icon={icon} size={15} />
    </button>
  );
  return (
    <div style={{ bottom: Math.max(56, above) + 12 }} className="absolute left-[max(0.75rem,var(--safe-left))] z-10 flex flex-col divide-y divide-line overflow-hidden rounded-sm border border-line bg-surface pointer-coarse:hidden">
      {button(t("wheelZoomIn"), Plus, () => onZoom(1.6))}
      {button(t("wheelZoomOut"), Minus, () => onZoom(1 / 1.6), !zoomed)}
      {button(t("wheelReset"), Maximize, onFit, !zoomed)}
    </div>
  );
}
