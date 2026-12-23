import { useEffect, useMemo, useRef, useState } from "react";
import { autoEffectsAt, effectState, effectsAt, withReveals, type Effect } from "../model/effects";
import type { Meta } from "../model/presentation";
import { scheduleEffects } from "../model/tree";
import type { EffectView } from "./propLayer";

const REVEAL_MS = 400; // the group's own fade, see `applyVisibility`

/**
 * What to draw for the props of `meta` at `step`. The state is a pure function of the step; an animation is requested only when
 * the step moved forward by exactly one, so going back, jumping and reloading just show the state.
 */
export function useEffectView(rawMeta: Meta | undefined, step: number, assets: Readonly<Record<string, Blob>> | undefined, instant: boolean, replay?: { n: number; kind: "play" | "skip" }, fired?: readonly string[]): { view: EffectView | undefined; hidden: ReadonlySet<string> } {
  // The props, and every group's effects, props, timing and subgroups (not names or narration). Everything below is keyed by this
  // content, so a re-sent snapshot neither rebuilds the images nor replays an animation.
  const fxKey = JSON.stringify([rawMeta?.props ?? [], rawMeta?.groups.map((g) => [g.effects ?? [], g.props ?? [], g.children ?? []])]);
  // A prop's reveal style is the effect it stands for, placed on the node that owns the prop (Phase 34); the rest sees the result.
  const rawRef = useRef(rawMeta);
  rawRef.current = rawMeta;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const meta = useMemo(() => (rawRef.current ? withReveals(rawRef.current) : undefined), [fxKey]);
  const [arrival, setArrival] = useState<{ step: number; token: number; moved: boolean; only?: string[] }>({ step, token: 0, moved: false });
  // `fired` undefined (the editor) means every effect has been clicked, so nothing waits
  const firedKey = fired ? fired.join("|") : "*";
  const firedIds = fired ?? NONE;
  const [seenFired, setSeenFired] = useState({ step, key: firedKey });
  const [seenReplay, setSeenReplay] = useState(replay?.n ?? 0);
  // Replay plays the current step's effects again; skip shows the end state at once (and stops anything still running). Either one
  // takes precedence over a step change that happens in the same render, so Play from another step still plays.
  // The first time there is a presentation to look at (a window that has just opened or reloaded gets its snapshot after it
  // starts at step 0), whatever step it shows is the state it was found in, not a step the presenter just took.
  const [armed, setArmed] = useState(!!meta);
  if (meta && !armed) {
    setArmed(true);
    setArrival({ step, token: arrival.token + 1, moved: false });
    setSeenFired({ step, key: firedKey });
  } else if ((replay?.n ?? 0) !== seenReplay) {
    setSeenReplay(replay?.n ?? 0);
    // replay plays what has happened on this step: the automatic effects and the click ones already fired
    const again = replay?.kind === "play" && meta ? effectsAt(meta, step).filter((e) => !fired || e.trigger !== "click" || fired.includes(e.id)).map((e) => e.id) : undefined;
    setArrival({ step, token: arrival.token + 1, moved: replay?.kind === "play", only: again });
    setSeenFired({ step, key: firedKey });
  } else if (arrival.step !== step) {
    setArrival({ step, token: arrival.token + 1, moved: step === arrival.step + 1 });
    setSeenFired({ step, key: firedKey });
  } else if (seenFired.key !== firedKey) {
    // the presenter clicked an effect on this step: play just the newly fired ones (none when a step change reset the set)
    const before = new Set(seenFired.key ? seenFired.key.split("|") : []);
    const added = firedIds.filter((id) => !before.has(id));
    setSeenFired({ step, key: firedKey });
    if (added.length > 0) setArrival({ step, token: arrival.token + 1, moved: true, only: added });
  }

  // The presentation window gets fresh copies of the props, effects and image bytes with every snapshot. Everything is keyed by
  // content so a re-sent snapshot neither rebuilds the images nor replays an animation.
  const assetKey = Object.entries(assets ?? {}).map(([k, b]) => `${k}:${b.size}`).sort().join("|");
  const latest = useRef({ meta, assets });
  latest.current = { meta, assets };

  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    const made = Object.fromEntries(Object.entries(latest.current.assets ?? {}).map(([k, b]) => [k, URL.createObjectURL(b)]));
    setUrls(made);
    return () => Object.values(made).forEach((u) => URL.revokeObjectURL(u));
  }, [assetKey]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const state = useMemo(() => (latest.current.meta ? effectState(latest.current.meta, step, fired ? new Set(firedKey ? firedKey.split("|") : []) : undefined) : null), [fxKey, step, firedKey]);
  // a forward step runs the effects that start by themselves; a click runs the one clicked; a replay runs both kinds that have happened
  const arriving: readonly Effect[] | null = !arrival.moved || !meta
    ? null
    : arrival.only
      ? effectsAt(meta, step).filter((e) => arrival.only!.includes(e.id))
      : fired ? autoEffectsAt(meta, step) : effectsAt(meta, step);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const prev = useMemo(() => (latest.current.meta && step > 0 ? effectState(latest.current.meta, step - 1) : null), [fxKey, step]);
  const view = useMemo<EffectView | undefined>(
    () => {
      if (!meta?.props?.length || !state) return undefined;
      // nested timing: a subgroup starts with its parent or after the ones before it, plus its delay
      const group = step >= 1 ? meta.groups[step - 1] : undefined;
      const startAt = new Map<string, number>();
      if (group) for (const s of scheduleEffects(group, (instant ? 0 : REVEAL_MS) / 1000)) if (s.effect.trigger !== "click") startAt.set(s.effect.id, s.start * 1000);
      return { props: meta.props, urls, shown: state.shown, mods: state.mods, prevMods: prev?.mods, travel: state.travel, spotlight: state.spotlight, prevSpotlight: prev?.spotlight ?? null, arriving, token: arrival.token, revealMs: instant ? 0 : REVEAL_MS, startAt };
    },
    // `arriving` follows `arrival.token`, so the token stands for it
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fxKey, state, prev, urls, arrival.token, instant],
  );
  return { view, hidden: state?.hidden ?? EMPTY };
}

const EMPTY: ReadonlySet<string> = new Set();
const NONE: readonly string[] = [];
