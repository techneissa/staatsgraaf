"use client";

import { useMemo } from "react";
import { WHEEL_KIND_LABELS_I18N } from "@/lib/i18n/dict-graph";
import type { FocusTie } from "@/lib/wheel-focus";
import { useLocale } from "@/components/i18n/language-provider";
import { RowButton } from "./wheel-row";
import { WHEEL_LINK_ORDER } from "./wheel-styles";

/** A kind of tie as the pick sees it: overseeing and being overseen are two. */
export const kindOf = (tie: FocusTie) => `${tie.type}:${tie.outgoing ? "out" : "in"}`;

/** What the pick's ties are, counted by kind. Pointing at a kind shows only those ties; a click keeps it so. */
export function WheelKinds({ ties, only, onPeek, onOnly }: { ties: readonly FocusTie[]; only: string | null; onPeek: (kind: string | null) => void; onOnly: (kind: string | null) => void }) {
  const locale = useLocale();
  const kinds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const type of WHEEL_LINK_ORDER) for (const way of ["out", "in"]) counts.set(`${type}:${way}`, 0);
    for (const tie of ties) counts.set(kindOf(tie), (counts.get(kindOf(tie)) ?? 0) + 1);
    return [...counts].filter(([, count]) => count > 0);
  }, [ties]);
  return kinds.map(([kind, count]) => (
    <RowButton key={kind} pressed={only === kind} onClick={() => onOnly(only === kind ? null : kind)} onPointerEnter={() => onPeek(kind)} onPointerLeave={() => onPeek(null)}>
      {WHEEL_KIND_LABELS_I18N[kind]?.[locale] ?? kind}
      <span className="font-normal tabular-nums opacity-70">{count}</span>
    </RowButton>
  ));
}
