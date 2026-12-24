import type { State, Outcome } from "./game.ts";

export const buckets = ["0-5", "6-10", "11+"] as const;
export type Bucket = (typeof buckets)[number];
export function points(bucket: Bucket, runs: number) {
  const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2;
  return [10, 3, 0][Math.abs(buckets.indexOf(bucket) - actual)];
}
export function overRuns(balls: Outcome[]) {
  return balls.reduce(
    (n, v) => n + (v === "Wd" || v === "Nb" ? 1 : v === "W" ? 0 : Number(v)),
    0,
  );
}
export function nextOver(s: State) {
  if (!s.seq) return { cycle: s.cycle, innings: 1, over: 1 };
  if (!s.done && s.over < 20)
    return { cycle: s.cycle, innings: s.innings, over: s.over + 1 };
  return s.innings === 1
    ? { cycle: s.cycle, innings: 2, over: 1 }
    : { cycle: s.cycle + 1, innings: 1, over: 1 };
}
export function finished(s: State) {
  return s.done || s.legal === 6 * s.over;
}
