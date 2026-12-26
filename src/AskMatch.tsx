import { useState } from "react";
import { Sparkles, ArrowUp, Database } from "lucide-react";
import "./ask.css";
import { Dictate } from "./Extras.tsx";

type Answer = {
  question: string;
  answer: string;
  seq: number;
  overs: string;
  innings: number;
  source: "ai" | "stats" | "unavailable";
};
const examples = [
  "Who is the top scorer?",
  "How many sixes?",
  "Who took the most wickets?",
  "What happened in the last over?",
  "Current run rate?",
  "What’s the score?",
];
export function AskMatch({
  token,
  online,
}: {
  token?: string;
  online: boolean;
}) {
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setDraft(question);
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/matches/demo/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: JSON.stringify({ question }),
        signal: AbortSignal.timeout(16000),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error);
        return;
      }
      setAnswers((old) => [
        { ...data, question },
        ...old.filter((a) => a.question !== question).slice(0, 4),
      ]);
      setDraft("");
    } catch {
      setError("Couldn’t reach the match. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel ask">
      <h2>
        <Sparkles />
        Ask the match
      </h2>
      <p>Explore this match using recorded deliveries. Questions may be sent to the configured AI provider.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(draft);
        }}
      >
        <input
          aria-label="Match question"
          maxLength={240}
          readOnly={busy}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask about this match…"
        />
        <button
          aria-label="Ask question"
          disabled={!online || busy || !draft.trim()}
        >
          <ArrowUp size={20} />
        </button>
      </form>
      <Dictate fill={setDraft} disabled={!online || busy} />
      {error && <p role="alert">{error}</p>}
      <div aria-live="polite" aria-busy={busy}>
        {busy ? (
          <p>Checking the scorebook…</p>
        ) : !online ? (
          <p>Waiting for the match to reconnect…</p>
        ) : null}
        {answers.map((a) => (
          <article key={a.seq + a.question}>
            <small>{a.question}</small>
            <strong>{a.answer}</strong>
            {a.source !== "unavailable" && (
              <footer>
                <Database size={13} />
                {a.source === "ai" ? "AI + scorebook" : "Scorebook"} · Innings{" "}
                {a.innings} · {a.overs} ov · #{a.seq}
              </footer>
            )}
          </article>
        ))}
      </div>
      <div className="examples">
        {examples.map((q) => (
          <button key={q} disabled={!online || busy} onClick={() => submit(q)}>
            {q}
          </button>
        ))}
      </div>
    </section>
  );
}
