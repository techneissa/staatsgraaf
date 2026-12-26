"use client";

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { presentOnly } from "@/lib/as-of";
import type { GraphBundle } from "@/lib/graph";
import { formatDateIn } from "@/lib/format";
import { ORG_SUBTYPE_LABELS_I18N, WHEEL_KIND_LABELS_I18N, WHEEL_TIE_VERBS_I18N, WHEEL_TIE_VERBS_MANY_I18N } from "@/lib/i18n/dict-graph";
import { seatIndex } from "@/lib/seats";
import { buildWheel, WHEEL_LANES, WHEEL_VOTERS } from "@/lib/wheel";
import { tieFact } from "@/lib/wheel-fact";
import { routeBetween, routeFocus } from "@/lib/wheel-route";
import { buildFocus, type FocusTie } from "@/lib/wheel-focus";
import { localizeWheelModel } from "@/lib/wheel-labels";
import { buildScene } from "@/lib/wheel-scene";
import { buildWalk } from "@/lib/wheel-walk";
import { useLocale } from "@/components/i18n/language-provider";
import { useT } from "@/components/i18n/use-t";
import { useSelection } from "@/components/selection/selection-provider";
import { GraphList } from "./graph-list";
import { SeatLoupe } from "./seat-loupe";
import { attachInput, type Tap } from "./wheel-input";
import { WheelStage, type Hit } from "./wheel-stage";
import { kindOf, WheelKinds } from "./wheel-kinds";
import { WheelRow } from "./wheel-row";
import { RouteButton, RouteRow } from "./wheel-route-row";
import { WheelTip, type WheelTipHandle } from "./wheel-tip";
import { WheelZoom } from "./wheel-zoom";

const NO_BRANCHES: ReadonlySet<string> = new Set();
/** Provinciale Staten kiezen, and the Staten of a land adviseren. */
const PLURAL_BODIES: ReadonlySet<string> = new Set(["provinciale-staten", "staten-land"]);

/**
 * The wheel (lib/wheel.ts): the Grondwet in the centre, the national bodies in
 * four branch wedges, the decentrale overheden and the Koninkrijk around them
 * and the voters as the rim. Every body is a mark in its shape (the kind of
 * body) and colour (the branch); the Kamers are drawn as their halls, where
 * every seat picks its member.
 *
 * This component turns the data and the reader's pick into a scene and a
 * focus; the stage (wheel-stage.ts) draws them on a canvas and moves from one
 * to the next. For a past date the bundle flags what was not there and what is
 * not dated (lib/as-of-state.ts), and that change moves too. Screen readers get the keyboard walk, the live region and the
 * list of bodies.
 */
export function GraphWheel({
  bundle,
  hiddenBranches = NO_BRANCHES,
}: {
  bundle: GraphBundle;
  hiddenBranches?: ReadonlySet<string>;
}) {
  const t = useT("graph");
  const router = useRouter();
  const locale = useDeferredValue(useLocale());
  const { current, select, clear } = useSelection();
  const present = useMemo(() => (bundle.asOf ? presentOnly(bundle) : bundle), [bundle]);
  const selectedId = current && "id" in current ? current.id : null;
  const selectedPerson = current?.kind === "person" ? current.id : null;

  // ---- The scene: what there is ----------------------------------------------

  const restModel = useMemo(() => buildWheel(bundle), [bundle]);
  const parentOf = useMemo(() => new Map(bundle.nodes.map((node) => [node.id, node.parent])), [bundle]);
  // The family on the pick's path opens; all others stay packed.
  const family = useMemo(() => {
    let at: string | null | undefined = selectedId;
    for (let step = 0; at && step < 4; step += 1) {
      const head = restModel.familyOf[at];
      if (head) return head;
      at = parentOf.get(at);
    }
    return null;
  }, [selectedId, restModel, parentOf]);
  const model = useMemo(() => localizeWheelModel(family ? buildWheel(bundle, family) : restModel, locale), [bundle, family, restModel, locale]);
  const scene = useMemo(() => buildScene(model, bundle, hiddenBranches, WHEEL_LANES), [model, bundle, hiddenBranches]);

  // ---- The focus: what the pick lights up --------------------------------------

  const seats = useMemo(() => seatIndex(bundle.chambers ?? {}), [bundle.chambers]);
  /** The hall a seat was picked in, so a bewindspersoon picked on one bench is not drawn from the other. */
  const [pickedHall, setPickedHall] = useState<string | null>(null);
  const picked = useMemo(
    () => buildFocus({ scene, model, bundle, current, hall: pickedHall, family, seats }),
    [scene, model, bundle, current, pickedHall, family, seats],
  );

  /** The question how the pick is connected to another body: null when it is not asked, `goal` null until the other is chosen. */
  const [route, setRoute] = useState<{ goal: string | null } | null>(null);
  useEffect(() => setRoute(null), [picked.self]);
  const goal = route?.goal && scene.drawn.has(route.goal) ? route.goal : null;
  const steps = useMemo(() => (picked.self && goal ? routeBetween(bundle, picked.self, goal, scene.drawn) : []), [bundle, picked.self, goal, scene]);
  const focus = useMemo(() => (goal ? routeFocus(scene, picked, steps, goal) : picked), [scene, picked, steps, goal]);
  const canRoute = picked.self !== null && scene.drawn.has(picked.self);

  const nameOf = useCallback(
    (id: string) => bundle.seatPeople?.[id]?.name ?? bundle.hallPeople?.[id]?.name ?? scene.body.get(id)?.name ?? scene.cell.get(id)?.title ?? id,
    [bundle.seatPeople, bundle.hallPeople, scene],
  );
  const selfName = focus.id ? nameOf(focus.id) : (scene.cells.find((cell) => focus.cells.has(cell.id))?.title ?? null);

  // ---- The stage ---------------------------------------------------------------

  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tipRef = useRef<WheelTipHandle | null>(null);
  const stageRef = useRef<WheelStage | null>(null);
  const [zoomed, setZoomed] = useState(false);

  const pickBody = useCallback((id: string) => select({ kind: "org", id, surface: "graph" }), [select]);
  /** While a route is asked for, choosing a body chooses its other end. */
  const choose = (id: string) => (route && scene.drawn.has(id) ? setRoute({ goal: id === picked.self ? null : id }) : pickBody(id));
  /** A seat is its member: the pick is the person, with the fractie block they sit in. */
  const pickSeat = useCallback(
    (person: string, hall: string | null = null) => {
      const seat = seats.get(person);
      setPickedHall(hall ?? seat?.chamberId ?? null);
      select({ kind: "person", id: person, surface: "graph", ...(seat ? { seat: { chamberId: seat.chamberId, fractieIndex: seat.fractieIndex } } : {}) });
    },
    [seats, select],
  );

  const byId = useMemo(() => new Map(bundle.nodes.map((node) => [node.id, node])), [bundle]);
  /** A tie as the source states it: the names of its two ends, and the verb between them. */
  const stated = (tie: FocusTie) => {
    // A member's election is the chamber's.
    const near = tie.type === "elects" && tie.own === selectedPerson ? (scene.seats.find((seat) => seat.id === tie.near)?.hall ?? tie.own) : tie.own;
    const fact = tieFact(bundle, { near, other: tie.other, type: tie.type, outgoing: tie.outgoing }, scene.drawn);
    const name = (id: string) => byId.get(id)?.name ?? nameOf(id);
    const voters = (tie.outgoing ? tie.own : tie.other) === WHEEL_VOTERS;
    const many = voters || PLURAL_BODIES.has(byId.get(fact.from)?.subtype ?? "");
    return { from: voters ? t("wheelVoters") : name(fact.from), verb: (many ? WHEEL_TIE_VERBS_MANY_I18N : WHEEL_TIE_VERBS_I18N)[tie.type][locale], to: name(fact.to), since: fact.since, unknown: tie.unknown };
  };
  const sentence = (tie: FocusTie): string => {
    const fact = stated(tie);
    const words = `${fact.from} ${fact.verb} ${fact.to}`;
    if (fact.unknown) return `${words}, ${t("wheelUndated")}`;
    return fact.since ? `${words}, ${t("wheelSince", { date: formatDateIn(fact.since, locale, "short") })}` : words;
  };

  const describe = (hit: Hit): [string, string | null] | null => {
    if (!hit) return null;
    if (hit.kind === "body") {
      const tie = focus.ties.find((entry) => entry.far === hit.mark.id);
      if (tie) return [hit.mark.scene.name, sentence(tie)];
      const kind = ORG_SUBTYPE_LABELS_I18N[hit.mark.scene.subtype];
      return [hit.mark.scene.name, kind ? kind[locale] : null];
    }
    if (hit.kind === "seat") {
      const { person, hall, where, chair } = hit.mark.scene;
      if (!person) return null;
      const tie = focus.ties.find((entry) => entry.far === hit.mark.id);
      if (tie) return [nameOf(person), sentence(tie)];
      const block = seats.get(person);
      const label = where === "bench" ? t("wheelBench") : [chair ? t("wheelChair") : null, block ? bundle.chambers[hall]?.entries[block.fractieIndex]?.label : null].filter(Boolean).join(", ");
      return [nameOf(person), label || null];
    }
    if (hit.kind === "tie") {
      if (hit.tie) return [sentence(hit.tie), null];
      // Several ties in one ribbon: what they are, and where they go.
      const { ties, far } = hit.band.ribbon;
      return [`${WHEEL_KIND_LABELS_I18N[kindOf(ties[0])]?.[locale]} ${ties.length}`, scene.cell.get(far)?.title ?? null];
    }
    if (hit.kind === "cell") {
      // A name that can be read on the wheel needs no second one.
      const readable = stageRef.current?.state.readable;
      if (readable?.has(hit.cell.id) || readable?.has(`group:${hit.cell.group}`)) return null;
      return [hit.cell.title, hit.cell.count !== null ? t(hit.cell.hall ? "wheelSeats" : "wheelBodies", { n: hit.cell.count }) : null];
    }
    return null;
  };
  /** Along a tie to its other end, which becomes the pick. */
  const goAlong = (tie: FocusTie) => {
    if (tie.other === WHEEL_VOTERS) return;
    const spot = scene.seats.find((seat) => seat.id === tie.far);
    if (spot?.person) pickSeat(spot.person, spot.hall);
    else pickBody(tie.other);
  };
  /** The tie held with the keyboard or a finger, for the live region and for Enter. */
  const [held, setHeld] = useState<FocusTie | null>(null);
  const hold = (tie: FocusTie | null) => {
    setHeld(tie);
    stageRef.current?.hold(tie?.key ?? null);
  };
  useEffect(() => setHeld(null), [focus]);
  /** One kind of tie, kept or only pointed at. */
  const [only, setOnly] = useState<string | null>(null);
  useEffect(() => setOnly(null), [focus]);
  const showKind = (kind: string | null) => stageRef.current?.setOnly(kind === null ? null : new Set(focus.ties.filter((tie) => kindOf(tie) === kind).map((tie) => tie.key)));
  const rowOpen = focus.ties.length > 0 || route !== null;
  const [rowHeight, setRowHeight] = useState(0);
  useLayoutEffect(() => stageRef.current?.setRow(rowOpen ? rowHeight : 0), [rowOpen, rowHeight]);

  const stepTie = (delta: number) => {
    const list = only === null ? focus.ties : focus.ties.filter((tie) => kindOf(tie) === only);
    if (list.length === 0) return;
    const at = held ? list.findIndex((tie) => tie.key === held.key) : -1;
    hold(list[at === -1 ? (delta > 0 ? 0 : list.length - 1) : (at + delta + list.length) % list.length]);
  };

  const onTap = ({ hit, touch, shift }: Tap) => {
    // Shift+click asks for the route to what is clicked, without the button.
    const body = hit?.kind === "body" ? hit.mark.id : hit?.kind === "cell" && hit.cell.pick?.kind === "org" ? hit.cell.pick.id : hit?.kind === "seat" ? hit.mark.scene.hall : null;
    if (body && (route || (shift && canRoute))) return setRoute({ goal: body === picked.self ? null : body });
    if (!hit && route) return setRoute(null);
    if (hit?.kind === "tie") {
      // A finger has no hover: the first tap says what the tie is, the second follows it.
      const { tie } = hit;
      // Several at once: go closer to them, so one can be chosen.
      if (!tie) return stageRef.current?.visit(hit.band.ribbon.far);
      if (touch && held?.key !== tie.key) return hold(tie);
      return goAlong(tie);
    }
    if (held) hold(null);
    // A tap on nothing (a gutter, a lane, the core, the space around the wheel) lets go of the pick.
    if (!hit) return clear();
    if (hit.kind === "body") return pickBody(hit.mark.id);
    if (hit.kind === "seat" && hit.mark.scene.person) return pickSeat(hit.mark.scene.person, hit.mark.scene.hall);
    if (hit.kind === "cell" && hit.cell.pick) select({ kind: hit.cell.pick.kind, id: hit.cell.pick.id, surface: "graph" } as Parameters<typeof select>[0]);
  };
  /** The second tap of two: closer to what the first one picked, or out again. */
  const onTwice = ({ hit }: Tap) => {
    const stage = stageRef.current;
    if (!stage) return;
    const id = focus.self ?? [...focus.cells][0] ?? (hit?.kind === "cell" ? hit.cell.id : null);
    if (!hit || !id) stage.fit();
    else stage.visit(id);
  };
  const latest = useRef({ describe, onTap, onTwice, nameOf });
  useLayoutEffect(() => {
    latest.current = { describe, onTap, onTwice, nameOf };
  });

  useLayoutEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const stage = new WheelStage(
      canvas,
      {
        onHover: (hit) => {
          const words = latest.current.describe(hit);
          host.style.cursor = hit ? "pointer" : "";
          if (words) tipRef.current?.show(...words);
          else tipRef.current?.hide();
        },
        onAnchor: (x, y, clear) => tipRef.current?.move(x, y, clear),
        onZoomed: setZoomed,
      },
      (person) => latest.current.nameOf(person),
    );
    stageRef.current = stage;
    const detach = attachInput(host, stage, { tap: (tap) => latest.current.onTap(tap), twice: (tap) => latest.current.onTwice(tap) });
    const size = new ResizeObserver(() => stage.resize());
    size.observe(host);
    const theme = new MutationObserver(() => stage.repaint());
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    return () => {
      detach();
      size.disconnect();
      theme.disconnect();
      stage.destroy();
      stageRef.current = null;
    };
  }, []);
  useLayoutEffect(() => stageRef.current?.setText({ title: t("coreTitle"), sub: t("wheelCoreSub"), voters: t("wheelVoters") }), [t]);
  useLayoutEffect(() => stageRef.current?.setScene(scene), [scene]);
  useLayoutEffect(() => stageRef.current?.setFocus(focus), [focus]);

  // ---- The keyboard --------------------------------------------------------------

  const walk = useMemo(() => buildWalk(scene, model.wedges[0]?.a0 ?? -Math.PI / 2), [scene, model.wedges]);
  /** The hall the pick is in: a picked chamber, or the hall of a picked seat. */
  const hallInFocus = focus.self === null ? null : walk.seats.has(focus.self) ? focus.self : (scene.seats.find((seat) => seat.id === focus.self)?.hall ?? null);
  const stepBody = (delta: number, jump?: "first" | "last") => {
    const list = walk.bodies;
    if (list.length === 0) return;
    const at = list.indexOf(goal ?? hallInFocus ?? focus.id ?? "");
    const next = jump === "first" ? 0 : jump === "last" ? list.length - 1 : at === -1 ? (delta > 0 ? 0 : list.length - 1) : (at + delta + list.length) % list.length;
    if (route) return setRoute({ goal: list[next] });
    setPickedHall(null);
    pickBody(list[next]);
  };
  const stepSeat = (delta: number) => {
    if (route) return stepBody(delta);
    const list = hallInFocus ? walk.seats.get(hallInFocus) : undefined;
    if (!hallInFocus || !list || list.length === 0) return stepBody(delta);
    const at = selectedPerson ? list.indexOf(selectedPerson) : -1;
    pickSeat(list[at === -1 ? (delta > 0 ? 0 : list.length - 1) : (at + delta + list.length) % list.length], hallInFocus);
  };
  const openPage = () => {
    if (selectedPerson) {
      const slug = bundle.seatPeople?.[selectedPerson]?.slug ?? bundle.hallPeople?.[selectedPerson]?.slug;
      if (slug) router.push(`/personen/${slug}/`);
    } else if (selectedId) {
      const node = bundle.nodes.find((candidate) => candidate.id === selectedId);
      if (node) router.push(`/organisaties/${node.slug}/`);
    }
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const keys: Record<string, () => void> = {
      ArrowRight: () => stepBody(1),
      ArrowLeft: () => stepBody(-1),
      ArrowDown: () => stepSeat(1),
      ArrowUp: () => stepSeat(-1),
      Home: () => stepBody(0, "first"),
      End: () => stepBody(0, "last"),
      "+": () => stageRef.current?.zoomBy(1.4),
      "=": () => stageRef.current?.zoomBy(1.4),
      "-": () => stageRef.current?.zoomBy(1 / 1.4),
      "0": () => stageRef.current?.fit(),
      t: () => stepTie(1),
      T: () => stepTie(-1),
      r: () => canRoute && setRoute({ goal: null }),
      z: () => focus.self && stageRef.current?.visit(focus.self),
      Escape: () => (held ? hold(null) : route ? setRoute(null) : clear()),
      Enter: () => (held && held.other !== WHEEL_VOTERS ? goAlong(held) : openPage()),
    };
    const run = keys[event.key];
    if (!run || (event.key === "Escape" && !current)) return;
    event.preventDefault();
    run();
  };

  // ---- The loupe -------------------------------------------------------------------

  /** The picked member's fractie, or a picked fractie, at a size a finger or the Tab key can use. */
  const loupe = useMemo(() => {
    const seat = selectedPerson ? seats.get(selectedPerson) : undefined;
    const at = current?.kind === "fractie" ? { chamberId: current.chamberId, index: current.index } : seat ? { chamberId: seat.chamberId, index: seat.fractieIndex } : null;
    const entry = at ? bundle.chambers?.[at.chamberId]?.entries[at.index] : undefined;
    // Only while the hall is drawn: a branch switched off in the legend takes its hall and loupe with it.
    if (!at || !entry || !scene.cell.get(at.chamberId)?.hall) return null;
    return { chamberId: at.chamberId, entry, total: bundle.chambers[at.chamberId]?.total ?? 0 };
  }, [current, selectedPerson, seats, bundle.chambers, scene]);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <p id="wiel-instructie" className="sr-only">
        {t("wheelInstructions")}
      </p>
      <p className="sr-only" aria-live="polite">
        {held ? sentence(held) : route ? (goal === null ? t("wheelRoutePick") : steps.length > 0 ? focus.ties.map(sentence).join(". ") : t("wheelRouteNone", { name: nameOf(goal) })) : selfName ? (focus.ties.length > 0 ? `${selfName}, ${t("wheelLinks", { n: focus.ties.length })}` : selfName) : ""}
      </p>
      <div
        ref={hostRef}
        // Until it is zoomed there is nothing to drag, so a swipe over the wheel scrolls the page.
        className={`h-full w-full select-none outline-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${zoomed ? "touch-none" : "touch-pan-y"}`}
        role="group"
        tabIndex={0}
        aria-label={t("wheelHint")}
        aria-describedby="wiel-instructie"
        onKeyDown={onKeyDown}
      >
        <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" />
      </div>
      <WheelTip ref={tipRef} />
      {loupe ? (
        <SeatLoupe
          chamberName={bundle.nodes.find((node) => node.id === loupe.chamberId)?.name ?? loupe.chamberId}
          entry={loupe.entry}
          total={loupe.total}
          people={bundle.seatPeople ?? {}}
          selectedPersonId={selectedPerson}
          onPick={(person) => pickSeat(person, loupe.chamberId)}
          onClose={clear}
        />
      ) : null}
      <WheelRow open={rowOpen} label={t("wheelRow")} onHeight={setRowHeight}>
        {route && picked.self ? (
          <RouteRow
            start={picked.self}
            goal={goal}
            steps={focus.ties.map((tie) => {
              const { from, verb, to } = stated(tie);
              return { id: tie.other, leaves: tie.outgoing ? from : to, verb: tie.outgoing ? verb : null, kind: kindOf(tie), arrives: tie.outgoing ? to : from, undated: tie.unknown };
            })}
            nameOf={(id) => (id === WHEEL_VOTERS ? t("wheelVoters") : (byId.get(id)?.name ?? nameOf(id)))}
            onPick={(id) => {
              if (id === WHEEL_VOTERS) return;
              setRoute(null);
              pickBody(id);
            }}
            onClose={() => setRoute(null)}
          />
        ) : (
          <>
            {canRoute ? <RouteButton onOpen={() => setRoute({ goal: null })} /> : null}
            <WheelKinds
              ties={focus.ties}
              only={only}
              onPeek={(kind) => showKind(kind ?? only)}
              onOnly={(kind) => {
                setOnly(kind);
                showKind(kind);
              }}
            />
          </>
        )}
      </WheelRow>
      <WheelZoom zoomed={zoomed} above={rowOpen ? rowHeight : 0} onZoom={(factor) => stageRef.current?.zoomBy(factor)} onFit={() => stageRef.current?.fit()} />
      <GraphList bundle={present} selectedId={selectedId} onSelect={(id) => (id ? choose(id) : clear())} hiddenBranches={hiddenBranches} />
    </div>
  );
}
