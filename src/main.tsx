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
  Zap,
} from "lucide-react";
import { teams, type Ball, type Outcome } from "../game.ts";
import { Stadium } from "./Stadium.tsx";
import "./style.css";
import { AskMatch } from "./AskMatch.tsx";
import { FanChat, type Message } from "./FanChat.tsx";
import { Predictions } from "./Predictions.tsx";
import { overRuns } from "../predictions.ts";

function useMatch() {
  const [messages, setMessages] = useState<Message[]>([]);
  function merge(incoming: Message[]) {
    setMessages((prev) =>
      Array.from(new Map([...prev, ...incoming].map((m) => [m.id, m])).values())
        .sort((a, b) => a.id - b.id)
        .slice(-50),
    );
  }
  const [balls, setBalls] = useState<Ball[]>([]);
  const [online, setOnline] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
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
          setOnline(true);
          setFailed(false);
        };
        socket.onclose = (e) => {
          if (e.code === 1008) {
            seq = undefined;
            setBalls([]);
          }
          retry();
        };
        socket.onmessage = (e) => {
          const ball:
            | Ball
            | (Message & { type: "chat" })
            | { type: "commentary"; ballSeq: number; commentary: string } =
            JSON.parse(e.data);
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
          setBalls((old) => [ball, ...old.slice(0, 35)]);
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
  return { balls, online, failed, messages, merge };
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
    <span className={"chip c" + value}>{value === "0" ? "•" : value}</span>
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
        <select
          aria-label="Filter deliveries"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="All">All balls</option>
          <option>Boundaries</option>
          <option>Wickets</option>
        </select>
      </div>
      {!visible.length && (
        <p className="empty">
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
    <section className="panel">
      <h2>
        <ChartNoAxesColumn />
        {full ? team.name + " · Batting" : "At the crease"}
      </h2>
      <table>
        <thead>
          <tr>
            <th>Batter</th>
            <th>R</th>
            <th>B</th>
            <th>4s</th>
            <th>6s</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((i) => {
            const stats = b.batters[i];
            return (
              <tr key={i}>
                <th>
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
  const { balls, online, failed, messages, merge } = useMatch();
  const [tab, setTab] = useState(0);
  const full = tab === 1;
  const b = balls[0];
  const team = b && teams[b.innings - 1];
  const recent = b
    ? balls.filter((a) => a.cycle === b.cycle && a.innings === b.innings)
    : [];
  return (
    <>
      <header>
        <div className="wrap head">
          <div className="logo">
            <i />
            Krikbuzz<span>LIVE</span>
          </div>
          <nav>
            {["Live match", "Scorecard", "Fan chat", "Ask"].map((t, i) => (
              <button
                key={t}
                aria-pressed={tab === i}
                onClick={() => setTab(i)}
              >
                {t}
              </button>
            ))}
          </nav>
          <Account session={session} setSession={setSession} dialog={dialog} />
        </div>
      </header>
      <main className="wrap">
        <div className="heading">
          <h1>
            India <span>vs</span> Australia
          </h1>
          <span className="demo">
            T20 <span>·</span> Simulated match
          </span>
        </div>
        {!b ? (
          <section className="hero" role="status">
            {failed ? "Connection lost. Retrying…" : "Connecting to the match…"}
          </section>
        ) : (
          <>
            <section className="hero">
              <Stadium />
              <div className="score">
                <div className="status">
                  <strong role="status" className={online ? "" : "offline"}>
                    <Radio size={15} />
                    {online ? "LIVE" : "RECONNECTING"}
                  </strong>
                  {b.innings === 1 ? "1st" : "2nd"} innings
                </div>
                <div className="team">
                  <i className={team.code} />
                  {team.name}
                </div>
                <div className="total">
                  {b.runs}/{b.wickets} <span>({b.overs} ov)</span>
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
                      : "Australia chose to bowl"}
                </div>
              </div>
            </section>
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
                <section className="panel over">
                  <div className="bar">
                    <h2>
                      <Zap />
                      This over
                    </h2>
                    <b>Over {b.over}</b>
                  </div>
                  <div className="chips">
                    {b.thisOver.map((v, i) => (
                      <Chip value={v} key={i} />
                    ))}
                    {Array.from(
                      {
                        length:
                          6 -
                          b.thisOver.filter((v) => v !== "Wd" && v !== "Nb")
                            .length,
                      },
                      (_, i) => (
                        <span className="chip blank" key={"blank" + i} />
                      ),
                    )}
                  </div>
                  <div className="foot">
                    Over total
                    <b>{overRuns(b.thisOver)} runs</b>
                  </div>
                </section>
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
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
