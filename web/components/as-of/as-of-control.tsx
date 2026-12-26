"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays } from "lucide";
import { LucideIcon } from "@/components/icons/lucide-icon";
import { useT } from "@/components/i18n/use-t";
import { asOfFrom, EARLIEST_AS_OF, validAsOf } from "@/lib/canvas-url";
import { amsterdamDay } from "@/lib/change-clock";
import type { History } from "@/lib/as-of-history";
import { writeDay } from "@/lib/as-of";
import { loadHistory, useAsOf } from "./as-of-provider";

const field =
  "tap-target min-w-0 rounded-sm border border-line bg-surface px-1.5 py-1 text-xs text-ink pointer-coarse:text-base";

/** Cabinets and Tweede Kamer elections since the earliest date, newest first. */
function milestones(history: History | null) {
  if (!history) return { cabinets: [], elections: [] };
  const newest = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);
  return {
    cabinets: history.coalitions
      .filter((entry) => entry.government === "org:regering" && entry.start >= EARLIEST_AS_OF)
      .map((entry) => ({ date: entry.start, name: entry.name }))
      .sort(newest),
    elections: history.elections
      .filter((entry) => entry.body === "org:tweede-kamer" && entry.date >= EARLIEST_AS_OF)
      .map((entry) => ({ date: entry.date }))
      .sort(newest),
  };
}

/**
 * The date of the canvas: a button that says which day is shown, opening a row
 * with a free date, the cabinets and elections, and the way back to today.
 * The row takes its own room in the toolbar, so it never covers the graph.
 */
export function AsOfControl({ onChange }: { onChange: (date: string | null) => void }) {
  const t = useT("graph");
  const { date, history } = useAsOf();
  const today = amsterdamDay(new Date());
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<History | null>(null);
  // What is typed stays in the field until it reads as a date the site accepts.
  const [draft, setDraft] = useState(date ?? "");
  const [seen, setSeen] = useState(date);
  if (seen !== date) {
    setSeen(date);
    if (date !== null || draft !== today) setDraft(date ?? "");
  }
  const id = useId();
  const button = useRef<HTMLButtonElement | null>(null);
  const known = history ?? list;

  useEffect(() => {
    if (!open || known) return;
    let active = true;
    // Without the list the free date still works.
    loadHistory().then((value) => active && setList(value), () => {});
    return () => {
      active = false;
    };
  }, [open, known]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const pick = (value: string) => onChange(asOfFrom(value, today));
  const { cabinets, elections } = milestones(known);
  const label = date === null ? t("asOfToday") : writeDay(date);

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls={id}
        aria-label={t("asOfButton", { date: label })}
        title={t("asOfButton", { date: label })}
        className={`tap-target flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs font-medium tabular-nums pointer-coarse:text-sm ${
          date === null ? "border-line text-ink-muted hover:text-ink" : "border-accent bg-surface text-accent-text"
        }`}
      >
        <LucideIcon icon={CalendarDays} size={16} />
        <span className={date === null ? "hidden min-[420px]:inline" : ""}>{label}</span>
      </button>
      {open ? (
        <div
          id={id}
          data-as-of
          role="group"
          aria-label={t("asOfHeading")}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            close();
          }}
          className="order-last flex basis-full flex-wrap items-center gap-2"
        >
          <input
            type="date"
            value={draft}
            min={EARLIEST_AS_OF}
            max={today}
            aria-label={t("asOfHeading")}
            onChange={(event) => {
              const value = event.target.value;
              setDraft(value);
              if (value === "") onChange(null);
              else if (validAsOf(value, today)) pick(value);
            }}
            className={field}
          />
          <select
            aria-label={t("asOfCabinets")}
            value={cabinets.find((entry) => entry.date === date)?.date ?? ""}
            onChange={(event) => pick(event.target.value)}
            className={`${field} max-w-44`}
          >
            <option value="" disabled>
              {t("asOfCabinets")}
            </option>
            {cabinets.map((entry) => (
              <option key={`${entry.date}-${entry.name}`} value={entry.date}>
                {entry.name.replace(/^Kabinet-/, "")}, {writeDay(entry.date)}
              </option>
            ))}
          </select>
          <select
            aria-label={t("asOfElections")}
            value={elections.find((entry) => entry.date === date)?.date ?? ""}
            onChange={(event) => pick(event.target.value)}
            className={`${field} max-w-44`}
          >
            <option value="" disabled>
              {t("asOfElections")}
            </option>
            {elections.map((entry) => (
              <option key={entry.date} value={entry.date}>
                {writeDay(entry.date)}
              </option>
            ))}
          </select>
          {date !== null ? (
            <button
              type="button"
              onClick={() => {
                setDraft("");
                onChange(null);
                close();
              }}
              className="tap-target rounded-sm border border-line bg-surface px-2 py-1 text-xs font-medium text-ink hover:border-line-strong pointer-coarse:text-sm"
            >
              {t("asOfToday")}
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
