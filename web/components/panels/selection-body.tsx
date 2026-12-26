"use client";

import { useDict } from "@/components/i18n/use-t";
import { useAsOf } from "@/components/as-of/as-of-provider";
import { InfoTip } from "@/components/info-tip";
import { writeDay } from "@/lib/as-of";
import type { Selection } from "@/lib/selection";
import { ClusterBody, FractieBody, NewsBody, OrgBody, PersonBody, SectorBody, TopicBody, type PanelVariant } from "./panel-bodies";
import { OpenPageLink, PanelSkeleton } from "./panel-parts";
import type { SelectionView } from "./use-selection-view";

/**
 * What a panel says about a pick, by kind. The side panel ("side") keeps to
 * structure and the essentials; the page column ("page") adds the profile:
 * description, budget, people, news and changes. `withStructure` lets the
 * page column also carry the graph structure when the side panel is hidden.
 */
export function SelectionBody(props: {
  selection: Selection;
  view: SelectionView;
  variant: PanelVariant;
  withStructure?: boolean;
}) {
  const { date } = useAsOf();
  if (date === null) return <PickBody {...props} />;
  return (
    <div className="space-y-3">
      <DayNote date={date} selection={props.selection} />
      <PickBody {...props} />
    </div>
  );
}

/** Above a pick on a past date: the day, and behind an (i) what that means for the names. */
function DayNote({ date, selection }: { date: string; selection: Selection }) {
  const t = useDict("panels");
  const { state } = useAsOf();
  if (!state) return null;
  const node = selection.kind === "org" ? state.bundle.nodes.find((entry) => entry.id === selection.id) : null;
  const lines: string[] = [];
  if (!node?.absent && (selection.kind === "org" || selection.kind === "person" || selection.kind === "fractie")) {
    if (node?.unknown) lines.push(t("onDateUnknown"));
    lines.push(t("onDateHolders"));
    const undated = selection.kind === "fractie" ? 0 : (state.undatedHolders.get(selection.id) ?? 0);
    if (undated > 0) lines.push(undated === 1 ? t("onDateUndated1") : t("onDateUndated", { n: undated }));
  }
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-snug text-ink-muted">
      <span className="font-semibold text-accent-text">{t("onDate", { date: writeDay(date) })}</span>
      {node?.absent ? <span>{t("onDateAbsent")}</span> : null}
      {lines.length > 0 ? <InfoTip label={t("onDateTip")}>{lines.join(" ")}</InfoTip> : null}
    </div>
  );
}

function PickBody({
  selection,
  view,
  variant,
  withStructure = false,
}: {
  selection: Selection;
  view: SelectionView;
  variant: PanelVariant;
  withStructure?: boolean;
}) {
  const t = useDict("panels");
  if (view.status === "error") {
    return (
      <div className="space-y-2">
        <p className="text-sm text-ink-muted">{t("loadError")}</p>
        {view.meta?.href ? <OpenPageLink href={view.meta.href} /> : null}
      </div>
    );
  }
  if (view.status === "loading") return <PanelSkeleton rows={variant === "page" ? 5 : 4} />;
  const { record, layout } = view;
  switch (selection.kind) {
    case "org":
      return (
        <OrgBody
          id={selection.id}
          record={record?.kind === "org" ? record : null}
          layout={layout}
          variant={variant}
          withStructure={withStructure}
        />
      );
    case "person":
      return <PersonBody selection={selection} record={record?.kind === "person" ? record : null} layout={layout} variant={variant} />;
    case "fractie":
      return <FractieBody selection={selection} layout={layout} variant={variant} />;
    case "cluster":
      return <ClusterBody id={selection.id} layout={layout} variant={variant} />;
    case "sector":
      return <SectorBody id={selection.id} layout={layout} variant={variant} />;
    case "news":
      return <NewsBody record={record?.kind === "news" ? record : null} variant={variant} />;
    case "topic":
      return <TopicBody record={record?.kind === "topic" ? record : null} variant={variant} />;
  }
}

/** A stable key per pick, so a new pick swaps the panel content in. */
export function selectionKey(selection: Selection | null): string {
  if (selection === null) return "none";
  if (selection.kind === "fractie") return `fractie:${selection.chamberId}:${selection.index}`;
  return `${selection.kind}:${selection.id}`;
}
