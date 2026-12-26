"use client";

import { useT } from "@/components/i18n/use-t";
import { writeDay } from "@/lib/as-of";
import { useAsOf } from "./as-of-provider";

/**
 * Under the date control while a past day is shown: that it is the past, the
 * cabinet of that day, and how facts without a date look. It takes its own room
 * above the canvas, and a screen reader hears the change once.
 */
export function AsOfNote({ onToday }: { onToday: () => void }) {
  const t = useT("graph");
  const { date, state, status } = useAsOf();
  const heading = date === null ? "" : t("asOfLooking", { date: writeDay(date) });
  const cabinet = state?.cabinet ? `${state.cabinet.name}${state.cabinet.demissionary ? `, ${t("asOfDemissionary")}` : ""}` : null;
  const nobody = state ? state.ministers === 0 && state.chambers.every((chamber) => chamber.named === 0) : false;

  return (
    <>
      <span className="sr-only" role="status">
        {heading}
      </span>
      {date !== null ? (
        <div data-as-of data-canvas-tools className="order-last flex basis-full flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs leading-snug text-ink-muted">
          <span className="font-semibold text-accent-text">{heading}</span>
          {cabinet ? <span lang="nl">{cabinet}</span> : null}
          <button type="button" onClick={onToday} className="rounded-sm py-0.5 font-medium text-ink underline underline-offset-2 pointer-coarse:py-2">
            {t("asOfBack")}
          </button>
          <span className="basis-full">
            {status === "error" ? t("asOfError") : nobody ? `${t("asOfNobody")} ${t("asOfKey")}` : t("asOfKey")}
          </span>
        </div>
      ) : null}
    </>
  );
}
