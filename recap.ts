import { teams, type Ball } from "./game.ts";
import { choose } from "./match-ai.ts";
import { overRuns } from "./predictions.ts";

export function recap(balls: Ball[]) {
  const last = balls.at(-1)!;
  const team = teams[last.innings - 1];
  const best = Math.max(...last.batters.map((b) => b.runs));
  const scorers = team.players.filter((_, i) => last.batters[i].runs === best);
  const top = balls.reduce((a, b) =>
    overRuns(a.thisOver) > overRuns(b.thisOver) ? a : b,
  );
  const fours = balls.filter((b) => b.outcome === "4").length;
  const sixes = balls.filter((b) => b.outcome === "6").length;
  const result =
    last.innings === 1
      ? "Australia need " + (last.runs + 1) + " to win."
      : last.runs >= last.target
        ? "Australia win."
        : last.runs === last.target - 1
          ? "The match is tied."
          : "India win.";
  const score =
    team.name +
    " finished on " +
    last.runs +
    "/" +
    last.wickets +
    " in " +
    last.overs +
    " overs.";
  const highlights = [
    best
      ? scorers.join(" and ") +
        (scorers.length > 1
          ? " shared the lead with " + best + " each."
          : " led the scoring with " + best + ".")
      : "No runs came off the bat.",
    "Over " +
      top.over +
      " produced " +
      overRuns(top.thisOver) +
      (overRuns(top.thisOver) === 1 ? " run." : " runs."),
    "Boundaries contributed " +
      (4 * fours + 6 * sixes) +
      " runs (" +
      fours +
      (fours === 1 ? " four, " : " fours, ") +
      sixes +
      (sixes === 1 ? " six)." : " sixes)."),
  ];
  return {
    type: "summary" as const,
    cycle: last.cycle,
    innings: last.innings,
    seq: last.seq,
    score,
    result,
    highlights,
    source: "stats",
    summary: score + " " + result,
    rate: last.runRate,
  };
}
export async function enhance(s: ReturnType<typeof recap>) {
  const intros = [
    s.score,
    s.score + " Run rate: " + s.rate.toFixed(2) + ".",
    s.score + " " + s.highlights[0],
  ];
  const { opening, lead } = await choose(
    "Write a cricket innings recap from verified choices. Choose an opening and the most important highlight to lead the list. Prefer including run rate. Return JSON only.",
    { intros, result: s.result, highlights: s.highlights },
    { opening: intros, lead: s.highlights },
    20000,
    "recap",
  );
  const highlights = [lead, ...s.highlights.filter((h) => h !== lead)];
  return { ...s, summary: opening + " " + s.result, highlights, source: "ai" };
}
