"use client";

import { Route as RouteIcon, X } from "lucide";
import { LucideIcon } from "@/components/icons/lucide-icon";
import { useLocale } from "@/components/i18n/language-provider";
import { useT } from "@/components/i18n/use-t";
import { WHEEL_KIND_LABELS_I18N } from "@/lib/i18n/dict-graph";
import { RowButton } from "./wheel-row";

/** Opens the question: how is the pick connected to another body? */
export function RouteButton({ onOpen }: { onOpen: () => void }) {
  const t = useT("graph");
  return (
    <RowButton title={t("wheelRouteTitle")} onClick={onOpen}>
      <LucideIcon icon={RouteIcon} size={14} />
      {t("wheelRoute")}
    </RowButton>
  );
}

/**
 * One tie of the route: the body it goes to, the names its two ends have in
 * the source, and its verb, or null when it is read from its far end.
 */
export type RouteTie = { id: string; leaves: string; verb: string | null; kind: string; arrives: string; undated?: boolean };

/** The answer, read from left to right: every body on the way and the tie to the next. */
export function RouteRow({ start, goal, steps, nameOf, onPick, onClose }: { start: string; goal: string | null; steps: readonly RouteTie[]; nameOf: (id: string) => string; onPick: (id: string) => void; onClose: () => void }) {
  const t = useT("graph");
  const locale = useLocale();
  // A tie can start at a part of the body it is drawn at (Provinciale Staten at a provincie): the button names both.
  const label = (id: string, ...parts: (string | undefined)[]) => [...new Set([nameOf(id), ...parts.filter((part) => part !== undefined)])].join(" · ");
  const words = "shrink-0 whitespace-nowrap text-xs text-ink-muted pointer-coarse:text-sm";
  return (
    <>
      <RowButton title={t("wheelRouteClose")} onClick={onClose}>
        <LucideIcon icon={X} size={14} />
        <span className="sr-only">{t("wheelRouteClose")}</span>
      </RowButton>
      <RowButton onClick={() => onPick(start)}>{label(start, steps[0]?.leaves)}</RowButton>
      {goal === null ? <span className={words}>{t("wheelRoutePick")}</span> : null}
      {goal !== null && steps.length === 0 ? <span className={words}>{t("wheelRouteNone", { name: nameOf(goal) })}</span> : null}
      {steps.map((step, index) => (
        <span key={step.id} className="contents">
          <span className={words}>{step.verb ?? WHEEL_KIND_LABELS_I18N[step.kind]?.[locale].toLowerCase()}{step.undated ? ` (${t("wheelUndated")})` : ""}</span>
          <RowButton onClick={() => onPick(step.id)}>{label(step.id, step.arrives, steps[index + 1]?.leaves)}</RowButton>
        </span>
      ))}
    </>
  );
}
