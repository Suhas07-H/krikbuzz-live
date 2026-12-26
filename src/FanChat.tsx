import { useEffect, useState, useRef } from "react";
import { MessagesSquare, Send, ShieldCheck } from "lucide-react";
import type { Session } from "./main.tsx";
import "./chat.css";
export type Message = {
  id: number;
  name: string;
  userId: number;
  at: number;
  text: string;
  matchId: string;
};
const url = "/api/matches/demo/chat";
export function FanChat({
  messages,
  merge,
  online,
  session,
  signIn,
  expire,
}: {
  messages: Message[];
  merge: (messages: Message[]) => void;
  online: boolean;
  session: Session | null;
  signIn: () => void;
  expire: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("loading");
  const [refresh, retry] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (!online) return;
    let active = true;
    setStatus("loading");
    async function load() {
      try {
        const result = await fetch(url, { signal: AbortSignal.timeout(6000) });
        if (!result.ok) throw Error();
        const data = await result.json();
        if (active) {
          merge(data.messages);
          setStatus("ready");
        }
      } catch {
        if (active) setStatus("failed");
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [online, refresh]);
  useEffect(() => {
    if (log.current && follow.current)
      log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!session || busy || !draft.trim()) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + session.token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ text: draft }),
        signal: AbortSignal.timeout(35000),
      });
      const data = await response.json();
      if (response.status === 401) {
        expire();
        return;
      }
      if (!response.ok) {
        setError(data.error);
        return;
      }
      follow.current = true;
      merge([data]);
      setDraft("");
    } catch {
      setError("Couldn’t confirm delivery. Check the chat before retrying.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel chat">
      <div className="bar">
        <h2>
          <MessagesSquare />
          Fan chat
        </h2>
        <span>
          <ShieldCheck size={16} />
          AI moderation
        </span>
      </div>
      <p className="muted">Posts and display names may be sent to the configured AI provider for safety review.</p>
      {!online ? (
        <p>Reconnecting…</p>
      ) : status === "failed" ? (
        <button onClick={() => retry((n) => n + 1)}>Retry chat history</button>
      ) : status === "loading" ? (
        <p>Loading chat…</p>
      ) : null}
      <div
        role="log"
        aria-label="Match messages"
        tabIndex={0}
        className="messages"
        ref={log}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 40;
        }}
      >
        {messages.length === 0 && status === "ready" && (
          <div className="first">
            <MessagesSquare size={34} />
            <strong>Start the conversation</strong>Who’s your player to watch?
          </div>
        )}
        {messages.map((m) => (
          <article
            key={m.id}
            className={m.userId === session?.user.id ? "own" : ""}
          >
            <div>
              <strong>{m.name}</strong>
              <time dateTime={new Date(m.at).toISOString()}>
                {new Date(m.at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            </div>
            <p>{m.text}</p>
          </article>
        ))}
      </div>
      {session ? (
        <form onSubmit={submit}>
          <div className="compose">
            <input
              aria-label="Chat message"
              placeholder="Cheer for your team…"
              value={draft}
              maxLength={280}
              onChange={(e) => {
                setDraft(e.target.value);
                setError("");
              }}
              readOnly={busy}
            />
            <button
              className="sign"
              disabled={busy || !online || !draft.trim()}
              aria-label="Send message"
            >
              <Send size={18} />
            </button>
          </div>
          {error ? (
            <span role="alert">{error}</span>
          ) : (
            <small role="status">
              {busy
                ? "Checking your message…"
                : "5 messages per 10 seconds · " + draft.length + "/280"}
            </small>
          )}
        </form>
      ) : (
        <button className="sign" onClick={signIn}>
          Sign in to chat
        </button>
      )}
    </section>
  );
}
