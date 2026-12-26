"use client";

import { useT } from "@/components/i18n/use-t";
import { InfoTip } from "@/components/info-tip";
import { writeDay } from "@/lib/as-of";
import { useAsOf } from "./as-of-provider";

/**
 * Under the date control while a past day is shown: one line with the cabinet
 * of that day, the way back, and an (i) on how facts without a date look. It
 * takes its own room above the canvas, and a screen reader hears the change
 * once.
 */
export function AsOfNote({ onToday }: { onToday: () => void }) {
  const t = useT("graph");
  const { date, state, status } = useAsOf();
  const heading = date === null ? "" : t("asOfLooking", { date: writeDay(date) });
  const nobody = state ? state.ministers === 0 && state.chambers.every((chamber) => chamber.named === 0) : false;

  return (
    <>
      <span className="sr-only" role="status">
        {heading}
      </span>
      {date !== null ? (
        // Running text, so the longest cabinet name still ends in two lines on a narrow phone.
        <div data-as-of data-canvas-tools className="order-last -mb-1 -mt-1.5 basis-full text-xs leading-4 text-ink-muted">
          {status === "error" ? <span>{t("asOfError")} </span> : null}
          {state?.cabinet ? (
            <span>
              <span lang="nl">{state.cabinet.name}</span>
              {state.cabinet.demissionary ? `, ${t("asOfDemissionary")}` : ""}{" "}
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-top">
            <button
              type="button"
              onClick={onToday}
              className="relative rounded-sm font-medium text-ink underline underline-offset-2 pointer-coarse:after:absolute pointer-coarse:after:-inset-2 pointer-coarse:after:content-['']"
            >
              {t("asOfBack")}
            </button>
            <span className="-my-0.5 inline-flex">
              <InfoTip label={t("asOfKeyLabel")}>
                {nobody ? <span className="mb-1.5 block">{t("asOfNobody")}</span> : null}
                {[t("asOfKeyHollow"), t("asOfKeyFaint"), t("asOfKeySeat"), t("asOfKeyPlaces")].map((line) => (
                  <span key={line} className="mb-1 block last:mb-0">
                    {line}
                  </span>
                ))}
              </InfoTip>
            </span>
          </span>
        </div>
      ) : null}
    </>
  );
}
