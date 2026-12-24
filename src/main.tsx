import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowRight,
  ChartNoAxesColumn,
  CircleUserRound,
  LogOut,
  Radio,
  X,
  Moon,
  Sun,
  MessagesSquare,
  Sparkles,
  History,
} from "lucide-react";
import { teams, type Ball, type Outcome } from "../game.ts";
import "@fontsource-variable/manrope/index.css";
import "@fontsource/barlow-condensed/latin-700.css";
import { Timeline } from "./Timeline.tsx";
import cover from "./cover.webp";
import "./style.css";
import { AskMatch } from "./AskMatch.tsx";
import { FanChat, type Message } from "./FanChat.tsx";
import { Predictions } from "./Predictions.tsx";
import "./match.css";
import "./responsive.css";
import { Alerts, Recaps, type Summary } from "./Extras.tsx";
import { overRuns } from "../predictions.ts";

function useMatch() {
  const [summaries, setSummaries] = useState<Summary[]>([]);
  function addSummaries(values: Summary[]) {
    setSummaries((old) => {
      const items = new Map(old.map((s) => [s.seq, s]));
      for (const item of values)
        if (items.get(item.seq)?.source !== "ai") items.set(item.seq, item);
      return [...items.values()].sort((a, b) => b.seq - a.seq).slice(0, 2);
    });
  }
  const [messages, setMessages] = useState<Message[]>([]);
  function merge(incoming: Message[]) {
    setMessages((prev) =>
      Array.from(new Map([...prev, ...incoming].map((m) => [m.id, m])).values())
        .sort((a, b) => a.id - b.id)
        .slice(-50),
    );
  }
  const [balls, setBalls] = useState<Ball[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("demo-feed") || "[]");
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (balls.length)
      try {
        localStorage.setItem("demo-feed", JSON.stringify(balls));
      } catch {
        /* Private mode may disable persistence. */
      }
  }, [balls]);
  const [online, setOnline] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let replaceCache = true;
    let seq: number | undefined,
      stopped = false,
      socket: WebSocket,
      timer: number;
    function retry() {
      if (stopped) return;
      setOnline(false);
      setFailed(true);
      timer = window.setTimeout(connect, 1500);
    }
    async function connect() {
      try {
        if (seq === undefined) {
          const response = await fetch("/api/matches", {
            signal: AbortSignal.timeout(5000),
          });
          const match = await response.json();
          seq = Math.max(0, match.matches[0].latest.seq - 36);
        }
        if (stopped) return;
        socket = new WebSocket(
          (location.protocol === "https:" ? "wss" : "ws") +
            "://" +
            location.host +
            "/ws?matchId=demo&since=" +
            seq +
            "&commentary=1",
        );
        socket.onopen = () => {
          fetch("/api/matches/demo/summaries")
            .then((r) => r.json())
            .then((data) => {
              if (!stopped) addSummaries(data.summaries);
            })
            .catch(() => {});
          setOnline(true);
          setFailed(false);
        };
        socket.onclose = (e) => {
          if (e.code === 1008) {
            seq = undefined;
            replaceCache = true;
            setBalls([]);
          }
          retry();
        };
        socket.onmessage = (e) => {
          const ball:
            | Ball
            | Summary
            | (Message & { type: "chat" })
            | { type: "commentary"; ballSeq: number; commentary: string } =
            JSON.parse(e.data);
          if (ball.type === "summary") {
            addSummaries([ball]);
            return;
          }
          if (ball.type === "commentary") {
            setBalls((old) =>
              old.map((b) =>
                b.seq === ball.ballSeq
                  ? {
                      ...b,
                      commentary: ball.commentary,
                      commentarySource: "ai",
                    }
                  : b,
              ),
            );
            return;
          }
          if (ball.type === "chat") {
            merge([ball]);
            return;
          }
          if (ball.type !== "ball" || ball.seq <= seq!) return;
          if (ball.seq !== seq! + 1) {
            socket.close();
            return;
          }
          seq = ball.seq;
          if (replaceCache) {
            replaceCache = false;
            setBalls([ball]);
          } else setBalls((old) => [ball, ...old.slice(0, 35)]);
        };
      } catch {
        retry();
      }
    }
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, []);
  return { balls, online, failed, messages, merge, summaries };
}

export type Session = {
  token: string;
  user: { id: number; name: string; role: string };
};
function Account({
  session,
  setSession,
  dialog,
}: {
  session: Session | null;
  setSession: (s: Session | null) => void;
  dialog: React.RefObject<HTMLDialogElement | null>;
}) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/" + (signup ? "signup" : "login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          Object.fromEntries(new FormData(event.currentTarget)),
        ),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error);
      sessionStorage.setItem("session", JSON.stringify(data));
      setSession(data);
      setSignup(false);
      dialog.current?.close();
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }
  if (session)
    return (
      <div className="user">
        <strong>{session.user.name}</strong>
        <button
          aria-label="Sign out"
          onClick={async () => {
            try {
              const res = await fetch("/api/auth/logout", {
                method: "POST",
                headers: { Authorization: "Bearer " + session.token },
              });
              if (!res.ok) throw Error();
              sessionStorage.removeItem("session");
              setSession(null);
            } catch {
              alert("Sign out failed. Please retry.");
            }
          }}
        >
          <LogOut size={18} />
        </button>
      </div>
    );
  return (
    <>
      <button
        className="sign"
        onClick={() => {
          setError("");
          dialog.current?.showModal();
        }}
      >
        <CircleUserRound size={18} />
        Sign in
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="title"
        onClose={() => {
          setSignup(false);
          dialog.current?.querySelector("form")?.reset();
        }}
      >
        <button
          className="close"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <h2 id="title">
          {signup ? "Create a fan account" : "Sign in to Krikbuzz"}
        </h2>
        <form onSubmit={submit}>
          {signup && (
            <label>
              Name
              <input name="name" autoComplete="name" required maxLength={50} />
            </label>
          )}
          <label>
            Email
            <input name="email" autoComplete="email" type="email" required />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              autoComplete={signup ? "new-password" : "current-password"}
              minLength={8}
              maxLength={128}
              required
              placeholder="At least 8 characters"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="sign" disabled={busy}>
            {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
            <ArrowRight size={17} />
          </button>
        </form>
        <button
          className="switch"
          disabled={busy}
          onClick={() => {
            setSignup(!signup);
            setError("");
          }}
        >
          {signup ? "Already registered? Sign in" : "New here? Create account"}
        </button>
      </dialog>
    </>
  );
}
function Chip({ value }: { value: Outcome }) {
  return (
    <span
      role="img"
      className={"chip c" + value}
      aria-label={
        (
          {
            "0": "Dot ball",
            "1": "One run",
            Wd: "Wide",
            Nb: "No ball",
            W: "Wicket",
          } as Record<string, string>
        )[value] ?? value + " runs"
      }
    >
      {value === "0" ? "•" : value}
    </span>
  );
}
function Feed({ balls }: { balls: Ball[] }) {
  const [filter, setFilter] = useState("All");
  const visible = balls.filter(
    (b) =>
      filter === "All" ||
      (filter === "Boundaries"
        ? ["4", "6"].includes(b.outcome)
        : b.outcome === "W"),
  );
  return (
    <section className="panel feed">
      <div className="bar">
        <h2>
          <Activity />
          Ball by ball
        </h2>
        <div className="filters" role="group" aria-label="Filter deliveries">
          {["All", "Boundaries", "Wickets"].map((f) => (
            <button
              key={f}
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>
      </div>
      {!visible.length && (
        <p className="empty" role="status">
          No {filter.toLowerCase()} in the last {balls.length} deliveries.
        </p>
      )}
      {visible.map((b) => (
        <div className="row" key={b.seq}>
          <small>{b.overs}</small>
          <Chip value={b.outcome} />
          <div>
            <b>
              {b.bowler} <span>to</span> {b.batter}
            </b>
            <div className="detail">
              {b.commentarySource === "ai" && (
                <span className="ai-mark" title="AI commentary">
                  AI
                </span>
              )}
              {b.commentary ??
                {
                  "0": "Dot ball",
                  "1": "1 run",
                  "2": "2 runs",
                  "3": "3 runs",
                  "4": "FOUR · Boundary",
                  "6": "SIX · Over the rope",
                  W: "OUT · Wicket",
                  Nb: "No-ball · 1 extra",
                  Wd: "Wide · 1 extra",
                }[b.outcome]}
            </div>
          </div>
          <small>
            {b.runs}/{b.wickets}
          </small>
        </div>
      ))}
    </section>
  );
}
function Batting({ ball: b, full = false }: { ball: Ball; full?: boolean }) {
  const team = teams[b.innings - 1];
  const ids = full ? team.players.map((_, i) => i) : [b.strike, b.partner];
  return (
    <section className="panel batting">
      <h2>
        <ChartNoAxesColumn />
        {full ? team.name + " · Batting" : "At the crease"}
      </h2>
      <table
        aria-label={
          team.name + (full ? " batting scorecard" : " current batters")
        }
      >
        <thead>
          <tr>
            <th>Batter</th>
            <th aria-label="Runs">R</th>
            <th aria-label="Balls faced">B</th>
            <th>4s</th>
            <th>6s</th>
            <th aria-label="Strike rate">SR</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((i) => {
            const stats = b.batters[i];
            return (
              <tr key={i}>
                <th scope="row">
                  {team.players[i]}
                  {i === b.strike && !b.done && (
                    <em aria-label="on strike"> *</em>
                  )}
                </th>
                <td>
                  <b>{stats.runs}</b>
                </td>
                <td>{stats.balls}</td>
                <td>{stats.fours}</td>
                <td>{stats.sixes}</td>
                <td>
                  {stats.balls
                    ? ((stats.runs * 100) / stats.balls).toFixed(1)
                    : "–"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="foot">
        {full ? "Extras" : "Last bowler"}
        <b>
          {full
            ? b.runs - b.batters.reduce((sum, a) => sum + a.runs, 0)
            : b.bowler}
        </b>
      </div>
    </section>
  );
}
function App() {
  const [session, setSession] = useState<Session | null>(() =>
    JSON.parse(sessionStorage.getItem("session") || "null"),
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const { balls, online, failed, messages, merge, summaries } = useMatch();
  const [tab, setTab] = useState(() => (navigator.onLine ? 0 : 1));
  const [night, setNight] = useState(
    () => localStorage.getItem("theme") === "dark",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = night ? "dark" : "light";
    localStorage.setItem("theme", night ? "dark" : "light");
  }, [night]);
  const [replay, setReplay] = useState(false);
  const [announcements, setAnnouncements] = useState(false);
  const navigation = [
    ["Live match", Radio],
    ["Scorecard", ChartNoAxesColumn],
    ["Fan chat", MessagesSquare],
    ["Ask", Sparkles],
  ] as const;
  const full = tab === 1;
  const b = balls[0];
  const team = b && teams[b.innings - 1];
  const recent = b
    ? balls.filter((a) => a.cycle === b.cycle && a.innings === b.innings)
    : [];
  return (
    <>
      <a className="skip" href="#match">
        Skip to score
      </a>
      <header>
        <div className="wrap head">
          <div className="logo">
            <svg viewBox="0 0 52 40" aria-hidden="true">
              <path fill="currentColor" d="M0 13h21l-4 4H5zm4 8h12l-2 4H8z" />
              <circle cx="32" cy="20" r="18" fill="currentColor" />
              <path
                d="M16 28Q34 29 42 5M20 34Q40 31 47 11"
                fill="none"
                stroke="#ccfc46"
                strokeWidth="3.2"
              />
            </svg>
            Krikbuzz<span>LIVE</span>
          </div>
          <nav aria-label="Match sections">
            {navigation.map(([t, Icon], i) => (
              <button
                key={t}
                aria-pressed={tab === i}
                onClick={() => setTab(i)}
              >
                <Icon size={18} aria-hidden="true" />
                {t}
              </button>
            ))}
          </nav>
          <button
            className="theme"
            aria-label={night ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => setNight(!night)}
          >
            {night ? <Sun size={19} /> : <Moon size={19} />}
          </button>
          <Alerts />
          <Account session={session} setSession={setSession} dialog={dialog} />
        </div>
      </header>
      <main id="match" tabIndex={-1} className="wrap">
        {!b ? (
          <section className="hero loading" role="status">
            {failed ? "Connection lost. Retrying…" : "Connecting to the match…"}
          </section>
        ) : (
          <>
            <section className="hero" aria-label="Match score">
              <img className="art" src={cover} alt="" fetchPriority="high" />
              <div className="score">
                <div className="status">
                  <strong role="status" className={online ? "" : "offline"}>
                    <i />
                    {online ? "Live" : "Offline"}
                  </strong>{" "}
                  T20 <span>·</span> Simulated match
                </div>
                <h1>
                  <span className="flag IND" />
                  India <small>vs</small>
                  <span className="flag AUS" />
                  Australia
                </h1>
                <div
                  className="total"
                  role="group"
                  aria-label={
                    team.name +
                    " " +
                    b.runs +
                    " for " +
                    b.wickets +
                    " after " +
                    b.overs +
                    " overs"
                  }
                >
                  <b key={b.seq}>
                    {b.runs}
                    <i>/</i>
                    {b.wickets}
                  </b>
                  <div>
                    <strong>
                      {b.overs} <small>/ 20 ov</small>
                    </strong>
                    <span>
                      {team.code} · {b.innings === 1 ? "1st" : "2nd"} innings
                    </span>
                  </div>
                </div>
                <div className="meta">
                  CRR <b>{b.runRate.toFixed(2)}</b>
                  <i />
                  {b.done
                    ? b.innings === 1
                      ? "Innings complete"
                      : b.runs >= b.target
                        ? "Australia win"
                        : b.runs === b.target - 1
                          ? "Match tied"
                          : "India win"
                    : b.target
                      ? `Need ${b.target - b.runs} off ${120 - b.legal} balls`
                      : `India batting · ${120 - b.legal} balls left`}
                </div>
              </div>
              <div className="overstrip">
                <div className="overlabel">
                  Over {b.over}
                  <small>
                    {overRuns(b.thisOver)}{" "}
                    {overRuns(b.thisOver) === 1 ? "run" : "runs"}
                  </small>
                </div>
                <div
                  className="chips"
                  role="group"
                  aria-label="Deliveries this over"
                >
                  {b.thisOver.map((v, i) => (
                    <Chip key={i} value={v} />
                  ))}
                  {Array.from({ length: b.over * 6 - b.legal }, (_, i) => (
                    <span
                      aria-hidden="true"
                      className="chip blank"
                      key={"blank" + i}
                    />
                  ))}
                </div>
                <button
                  className="rewind"
                  aria-label="Match replay"
                  aria-haspopup="dialog"
                  onClick={() => setReplay(true)}
                >
                  <History size={17} />
                  <span>Match replay</span>
                  <span>Replay</span>
                </button>
              </div>
            </section>
            {!online && (
              <p className="offline-note" role="status">
                Saved score · {new Date(b.at).toLocaleString()} · Reconnecting…
              </p>
            )}
            <Recaps summaries={summaries} />
            {replay && <Timeline onClose={() => setReplay(false)} live={b} />}
            <div className="grid">
              {tab === 3 ? (
                <AskMatch
                  key={b.cycle}
                  token={session?.token}
                  online={online}
                />
              ) : tab === 2 ? (
                <FanChat
                  key={session?.user.id ?? 0}
                  session={session}
                  messages={messages}
                  merge={merge}
                  online={online}
                  signIn={() => dialog.current?.showModal()}
                  expire={() => {
                    sessionStorage.removeItem("session");
                    setSession(null);
                  }}
                />
              ) : full ? (
                <Batting ball={b} full />
              ) : (
                <Feed balls={recent} />
              )}
              <aside>
                <Predictions
                  key={session?.token ?? "guest"}
                  ball={b}
                  online={online}
                  session={session}
                  signIn={() => dialog.current?.showModal()}
                  expire={() => {
                    sessionStorage.removeItem("session");
                    setSession(null);
                  }}
                />
                {!full && <Batting ball={b} />}
              </aside>
            </div>
          </>
        )}
        <footer className="preferences">
          <label>
            <input
              type="checkbox"
              checked={announcements}
              onChange={(e) => setAnnouncements(e.target.checked)}
            />
            Announce scores to screen readers
          </label>
        </footer>
        <span className="visually-hidden" role="status">
          {announcements && b
            ? `${team.name} ${b.runs} for ${b.wickets} after ${b.overs} overs`
            : ""}
        </span>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
