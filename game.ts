export const teams = [
  {
    name: "India",
    code: "IND",
    players: [
      "R. Sharma",
      "S. Gill",
      "V. Kohli",
      "S. Yadav",
      "R. Pant",
      "H. Pandya",
      "R. Jadeja",
      "A. Patel",
      "J. Bumrah",
      "M. Siraj",
      "A. Singh",
    ],
  },
  {
    name: "Australia",
    code: "AUS",
    players: [
      "T. Head",
      "M. Marsh",
      "S. Smith",
      "G. Maxwell",
      "J. Inglis",
      "T. David",
      "M. Stoinis",
      "P. Cummins",
      "M. Starc",
      "A. Zampa",
      "J. Hazlewood",
    ],
  },
];
export const outcomes = [
  "0",
  "1",
  "2",
  "3",
  "4",
  "6",
  "W",
  "Wd",
  "Nb",
] as const;
export type Outcome = (typeof outcomes)[number];
export function randomOutcome(): Outcome {
  const choices: Outcome[] = [
    "0",
    "0",
    "0",
    "0",
    "0",
    "1",
    "1",
    "1",
    "1",
    "1",
    "1",
    "2",
    "2",
    "4",
    "4",
    "4",
    "6",
    "W",
    "Wd",
    "Nb",
  ];
  return choices[Math.floor(Math.random() * choices.length)];
}
export function initial() {
  return {
    seq: 0,
    cycle: 1,
    innings: 1,
    runs: 0,
    wickets: 0,
    legal: 0,
    over: 1,
    overs: "0.0",
    runRate: 0,
    target: 0,
    strike: 0,
    partner: 1,
    done: false,
    thisOver: [] as Outcome[],
    batters: teams[0].players.map(() => ({
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
    })),
  };
}
export type State = ReturnType<typeof initial>;
export function deliver(prev: State, outcome: Outcome) {
  const s = structuredClone(prev);
  if (prev.done) {
    Object.assign(
      s,
      initial(),
      prev.innings === 1
        ? { innings: 2, cycle: prev.cycle, target: prev.runs + 1 }
        : { cycle: prev.cycle + 1 },
    );
  }
  s.seq = prev.seq + 1;
  const over = Math.floor(s.legal / 6) + 1;
  if (s.over !== over) s.thisOver = [];
  s.over = over;
  s.thisOver.push(outcome);
  const batter = teams[s.innings - 1].players[s.strike];
  const bowler = teams[2 - s.innings].players[10 - ((over - 1) % 5)];
  const legal = outcome !== "Wd" && outcome !== "Nb";
  const bat = s.batters[s.strike];
  const runs = legal ? Number(outcome) || 0 : 1;
  s.runs += runs;
  if (legal) {
    s.legal++;
    bat.balls++;
    bat.runs += runs;
    if (runs === 4) bat.fours++;
    if (runs === 6) bat.sixes++;
    if (outcome === "W") {
      s.wickets++;
      if (s.wickets < 10) s.strike = s.wickets + 1;
    }
    if (runs % 2) [s.strike, s.partner] = [s.partner, s.strike];
    if (s.legal % 6 === 0) [s.strike, s.partner] = [s.partner, s.strike];
  }
  s.done =
    s.legal === 120 || s.wickets === 10 || (s.target > 0 && s.runs >= s.target);
  s.overs = Math.floor(s.legal / 6) + "." + (s.legal % 6);
  s.runRate = s.legal ? Number(((6 * s.runs) / s.legal).toFixed(2)) : 0;
  return {
    ...s,
    type: "ball" as const,
    batter,
    bowler,
    outcome,
    legalBall: legal,
    added: runs,
    at: Date.now(),
  };
}
export type Ball = ReturnType<typeof deliver> & {
  commentary?: string;
  commentarySource?: "ai" | "stats";
};
