import { useEffect, useRef, useState } from "react";
import { History, ChevronLeft, ChevronRight, X, Radio } from "lucide-react";
import { teams, type Ball } from "../game.ts";
import { overRuns } from "../predictions.ts";

export function Timeline({
  live,
  onClose,
}: {
  live: Ball;
  onClose: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState(false);
  const [request, refresh] = useState(0);
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    let active = true;
    async function load() {
      setError(false);
      try {
        const res = await fetch("/api/matches/demo/timeline", {
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!data.balls?.length) throw Error();
        if (active) {
          setBalls(data.balls);
          setIndex(data.balls.length - 1);
        }
      } catch {
        if (active) setError(true);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [request]);
  const current = balls[index];
  const innings = balls.filter((b) => b.innings === current?.innings);
  const ends = innings.filter((b, i) => b.over !== innings[i + 1]?.over);
  const peak = Math.max(10, ...ends.map((b) => overRuns(b.thisOver)));
  const delta = live.seq - (balls.at(-1)?.seq ?? live.seq);
  return (
    <dialog
      className="timeline"
      ref={modal}
      onClose={onClose}
      aria-labelledby="replay-title"
    >
      <h2 id="replay-title">
        <History />
        Match replay
      </h2>
      <button
        aria-label="Close replay"
        className="close"
        onClick={() => modal.current?.close()}
      >
        <X />
      </button>
      {error ? (
        <>
          <p role="alert">
            Match history couldn’t load. Live scoring is still running.
          </p>
          <button className="sign" onClick={() => refresh(request + 1)}>
            Retry loading match history
          </button>
        </>
      ) : !current ? (
        <p role="status">Loading deliveries…</p>
      ) : (
        <>
          <div className="replaytop">
            <strong>Match {current.cycle}</strong>
            {[1, 2].map((i) => (
              <button
                key={i}
                disabled={!balls.some((b) => b.innings === i)}
                aria-pressed={current.innings === i}
                onClick={() =>
                  setIndex(balls.findLastIndex((b) => b.innings === i))
                }
              >
                {teams[i - 1].code}
              </button>
            ))}
          </div>
          <div className="snapshot" aria-live="polite" aria-atomic="true">
            <div>
              {teams[current.innings - 1].name}{" "}
              <b>
                {current.runs}/{current.wickets}
              </b>{" "}
              · {current.overs} ov
            </div>
            <p>
              {current.commentary ??
                current.bowler +
                  " to " +
                  current.batter +
                  " · " +
                  current.outcome}
            </p>
          </div>
          <div className="jumps">
            {(["4", "6", "W"] as const).map((outcome) => {
              const last = balls.findLastIndex(
                (b) => b.outcome === outcome && b.innings === current.innings,
              );
              return (
                <button
                  key={outcome}
                  disabled={last < 0}
                  onClick={() => setIndex(last)}
                >
                  Last{" "}
                  {outcome === "W"
                    ? "wicket"
                    : outcome === "6"
                      ? "six"
                      : "four"}
                </button>
              );
            })}
          </div>
          <div className="overkey">
            Runs by over <span>Choose an over to jump</span>
          </div>
          <div className="chart">
            {ends.map((b, i) => {
              const runs = overRuns(b.thisOver);
              return (
                <button
                  key={b.seq}
                  title={"Over " + b.over + " · " + runs + " runs"}
                  aria-label={"Over " + b.over + ", " + runs + " runs"}
                  aria-pressed={b.over === current.over}
                  onClick={() => setIndex(balls.indexOf(b))}
                >
                  <b>{runs}</b>
                  <span style={{ height: Math.max(4, (58 * runs) / peak) }} />
                  {i + 1}
                </button>
              );
            })}
          </div>
          <div className="scrub">
            <button
              aria-label="Previous delivery"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
            >
              <ChevronLeft />
            </button>
            <input
              type="range"
              min={0}
              max={balls.length - 1}
              value={index}
              aria-label="Replay delivery"
              aria-valuetext={"Delivery " + (index + 1) + " of " + balls.length}
              onChange={(e) => setIndex(+e.target.value)}
            />
            <button
              aria-label="Next delivery"
              disabled={index === balls.length - 1}
              onClick={() => setIndex(index + 1)}
            >
              <ChevronRight />
            </button>
          </div>
          <div className="replaybottom">
            <small>
              Ball {index + 1} of {balls.length}
            </small>
            <button className="sign" onClick={() => modal.current?.close()}>
              <Radio size={16} />
              Return to live{delta > 0 ? " (+" + delta + ")" : ""}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
