import { useEffect, useState } from "react";
import { Target, Trophy, Check } from "lucide-react";
import { teams, type Ball } from "../game.ts";
import { buckets, finished, nextOver, type Bucket } from "../predictions.ts";
import type { Session } from "./main.tsx";
import "./predictions.css";

type Pick = ReturnType<typeof nextOver> & {
  bucket: Bucket;
  runs: number | null;
  points: number | null;
};
type Board = {
  cycle: number;
  mine: Pick[];
  leaderboard: {
    userId: number;
    name: string;
    points: number;
    exact: number;
    played: number;
  }[];
};
const api = "/api/matches/demo/";
function key(p: ReturnType<typeof nextOver>) {
  return [p.cycle, p.innings, p.over].join("-");
}

export function Predictions({
  ball,
  online,
  session,
  signIn,
  expire,
}: {
  ball: Ball;
  online: boolean;
  session: Session | null;
  signIn: () => void;
  expire: () => void;
}) {
  const [data, setData] = useState<Board>();
  const [refresh, reload] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [expanded, setExpanded] = useState(false);
  const next = nextOver(ball);
  const token = session?.token;
  const round = key(ball);
  const closed = finished(ball);
  // Each final delivery is broadcast only after scores have been committed.
  useEffect(() => {
    if (!online) return;
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    async function load() {
      try {
        const result = await fetch(api + "leaderboard", {
          headers: token ? { Authorization: "Bearer " + token } : {},
          signal: controller.signal,
        });
        if (result.status === 401 && active) {
          expire();
          return;
        }
        if (!result.ok) throw Error();
        const board = await result.json();
        if (active) {
          setData(board);
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      } finally {
        clearTimeout(timeout);
      }
    }
    load();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [online, round, closed, token, refresh]);
  const pick = data?.mine.find((p) => key(p) === key(next));
  const playing = data?.mine.find((p) => key(p) === round && p.points === null);
  const latest = data?.mine.find((p) => p.points !== null);
  const leaders = data?.cycle === ball.cycle ? data.leaderboard : [];
  const rank = leaders.findIndex((p) => p.userId === session?.user.id);
  useEffect(() => setMessage(""), [round]);
  async function submit(bucket: Bucket) {
    if (!token) {
      signIn();
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch(api + "predictions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify({ ...next, bucket }),
        signal: AbortSignal.timeout(6000),
      });
      if (res.status === 401) {
        expire();
        return;
      }
      const value = await res.json();
      if (!res.ok) setMessage(value.error);
      else
        setData((old) =>
          old
            ? {
                ...old,
                mine: [{ ...value, points: null, runs: null }, ...old.mine],
              }
            : old,
        );
    } catch {
      setMessage("Couldn’t confirm your pick. Check before retrying.");
    } finally {
      setBusy(false);
      reload((n) => n + 1);
    }
  }
  return (
    <>
      <section className="panel predict">
        <div className="bar">
          <h2>
            <Target />
            Predict the over
          </h2>
          <b>
            {teams[next.innings - 1].code} · Over {next.over}
          </b>
        </div>
        <p>How many runs will {teams[next.innings - 1].name} score?</p>
        <div className="ranges">
          {buckets.map((bucket) => (
            <button
              key={bucket}
              disabled={!online || busy || !!pick || !data || failed}
              aria-pressed={pick?.bucket === bucket}
              onClick={() => submit(bucket)}
            >
              {pick?.bucket === bucket && <Check size={16} />}
              {bucket.replace("-", "–")}
            </button>
          ))}
        </div>
        <div className="hint" role="status">
          {!online
            ? "Reconnecting…"
            : failed
              ? "Couldn’t refresh picks."
              : !data
                ? "Loading picks…"
                : busy
                  ? "Saving…"
                  : message ||
                    (pick ? (
                      "Locked in · " + pick.bucket + " runs"
                    ) : token ? (
                      "Choose once before the first delivery."
                    ) : (
                      <button onClick={signIn}>Sign in to predict →</button>
                    ))}
        </div>
        <div className="points">
          Exact range <b>+10</b> · Adjacent <b>+3</b> · Other <b>0</b>
        </div>
        {playing && (
          <div className="foot">
            Over {ball.over} in play<b>{playing.bucket} runs</b>
          </div>
        )}
        {latest && (
          <div className="foot" role="status">
            {teams[latest.innings - 1].code} {latest.over} · Pick{" "}
            {latest.bucket} · {latest.runs} runs<b>+{latest.points} pts</b>
          </div>
        )}
      </section>
      <section className="panel rankings">
        <div className="bar">
          <h2>
            <Trophy />
            Leaderboard
          </h2>
          <b>Match {ball.cycle}</b>
        </div>
        {failed ? (
          <button onClick={() => reload((n) => n + 1)}>
            Retry loading standings
          </button>
        ) : !data ? (
          <p>Loading standings…</p>
        ) : !leaders.length ? (
          <p>Scores appear after the first predicted over ends.</p>
        ) : (
          <>
            <ol>
              {leaders.slice(0, expanded ? undefined : 5).map((p, i) => (
                <li key={p.userId} className={rank === i ? "me" : ""}>
                  <span>{i + 1}</span>
                  <strong>
                    {p.name}
                    {rank === i ? " (you)" : ""}
                  </strong>
                  <b>{p.points} pts</b>
                </li>
              ))}
            </ol>
            {leaders.length > 5 && (
              <button onClick={() => setExpanded(!expanded)}>
                {expanded ? "Show top five" : "Show all " + leaders.length}
              </button>
            )}
            {rank >= 0 && (
              <div className="foot">
                Your rank #{rank + 1}
                <b>
                  {leaders[rank].exact}/{leaders[rank].played} exact
                </b>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
