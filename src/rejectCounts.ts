/**
 * Reject counting for the author-year detectors (`detectCitations`, `detectHarvardCitations`).
 *
 * Internal module: only the `AuthorYearRejectCounts` type is public (re-exported by
 * citationDetector.ts). A detector called with a `rejects` object opens a sink for the length
 * of the call; every rule that drops a candidate calls `countReject` / `rejectIf`, which do
 * nothing when no sink is open. Detection is synchronous, so one module-level sink is enough;
 * `withRejectSink` restores the previous sink, so a detector called from inside another
 * (without `rejects`) never counts into the outer caller's object.
 */

/**
 * Why author-year candidates were dropped, counted by reason ("table-cell:narrative",
 * "header:masked-line", "see:lead-in", ...). Pass an empty object to `detectCitations` or
 * `detectHarvardCitations` to fill it.
 */
export type AuthorYearRejectCounts = Record<string, number>;

let sink: AuthorYearRejectCounts | undefined;

/** Count `n` drops under `reason`, when a caller asked for counts. */
export function countReject(reason: string, n = 1): void {
  if (sink && n > 0) sink[reason] = (sink[reason] ?? 0) + n;
}

/** Returns `cond`, counting one drop under `reason` when it holds. */
export function rejectIf(cond: boolean, reason: string): boolean {
  if (cond) countReject(reason);
  return cond;
}

/** Runs `fn` with `rejects` as the open sink (or none), then restores the previous one. */
export function withRejectSink<T>(rejects: AuthorYearRejectCounts | undefined, fn: () => T): T {
  const prev = sink;
  sink = rejects;
  try {
    return fn();
  } finally {
    sink = prev;
  }
}

/**
 * Counts the decision on a capitalised "See" at the start of `before` once a lead-in strip
 * has run: `see:surname` when the strip kept it (the surname See), `see:lead-in` when it
 * removed it. Text not opening with "See" is not counted.
 */
export function countSeeDecision(before: string, after: string): void {
  if (!/^See\b/.test(before.trimStart())) return;
  countReject(/^See\b/.test(after.trimStart()) ? 'see:surname' : 'see:lead-in');
}
