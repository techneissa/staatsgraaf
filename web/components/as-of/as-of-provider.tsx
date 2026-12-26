"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useT } from "@/components/i18n/use-t";
import { loadJsonOnce } from "@/components/graph/use-graph-bundle";
import type { History } from "@/lib/as-of-history";
import type { AsOfState } from "@/lib/as-of-state";
import type { GraphBundle } from "@/lib/graph";

type Engine = typeof import("@/lib/as-of-state");
type Loaded = { engine: Engine; history: History; graph: GraphBundle };

export type AsOf = {
  /** The past day the canvas and panels show, or null for today. */
  date: string | null;
  setDate: (date: string | null) => void;
  status: "idle" | "loading" | "ready" | "error";
  /** The state on `date`, once it is built. Never that of another date. */
  state: AsOfState | null;
  history: History | null;
  engine: Engine | null;
};

const AsOfContext = createContext<AsOf>({ date: null, setDate: () => {}, status: "idle", state: null, history: null, engine: null });

export const useAsOf = () => useContext(AsOfContext);

export function loadHistory(): Promise<History> {
  return loadJsonOnce<History>("/history.json");
}

/**
 * The "as of" date, shared by the canvas and the panels. Today costs nothing:
 * the code and the data for a past day load the first time one is picked.
 */
export function AsOfProvider({ children }: { children: ReactNode }) {
  const t = useT("graph");
  const [date, setDate] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const wanted = date !== null;

  useEffect(() => {
    if (!wanted || loaded) return;
    let active = true;
    setFailed(false);
    Promise.all([import("@/lib/as-of-state"), loadHistory(), loadJsonOnce<GraphBundle>("/graph.json")]).then(
      ([engine, history, graph]) => active && setLoaded({ engine, history, graph }),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
    // A new date after a failed load tries again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, date]);

  const unknownLabel = t("asOfUnknownFractie");
  const state = useMemo(
    () => (date !== null && loaded ? loaded.engine.stateOn(loaded.history, loaded.graph, date, unknownLabel) : null),
    [date, loaded, unknownLabel],
  );

  const value = useMemo<AsOf>(
    () => ({
      date,
      setDate,
      status: date === null ? "idle" : state ? "ready" : failed ? "error" : "loading",
      state,
      history: loaded?.history ?? null,
      engine: loaded?.engine ?? null,
    }),
    [date, state, failed, loaded],
  );

  return <AsOfContext.Provider value={value}>{children}</AsOfContext.Provider>;
}
