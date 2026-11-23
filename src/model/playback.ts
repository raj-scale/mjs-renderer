import type { Group, Meta } from "./presentation";

/** Steps run from 0 (nothing shown) to the number of groups (everything shown). */
export const clampStep = (step: number, meta: Meta) => Math.max(0, Math.min(meta.groups.length, Math.trunc(step) || 0));

export type GroupState = "done" | "active" | "upcoming";

/** At step N, groups 1..N-1 are done, group N is active, the rest are upcoming. */
export const groupStates = (meta: Meta, step: number): GroupState[] =>
  meta.groups.map((_, i) => (i + 1 < step ? "done" : i + 1 === step ? "active" : "upcoming"));

/** The group revealed by the current step, or undefined at step 0. */
export const activeGroup = (meta: Meta, step: number): Group | undefined => meta.groups[step - 1];
