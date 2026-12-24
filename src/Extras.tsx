import { useEffect, useRef, useState } from "react";
import {
  Bell,
  BellRing,
  Mic,
  MicOff,
  Sparkles,
  ChevronDown,
} from "lucide-react";
import type { recap } from "../recap.ts";
import "./extras.css";

export type Summary = ReturnType<typeof recap>;
export function Recaps({ summaries }: { summaries: Summary[] }) {
  return (
    <div className="recaps">
      {summaries.map((s) => (
        <details key={s.seq}>
          <summary>
            <Sparkles size={18} />
            <b>{s.innings === 1 ? "India" : "Australia"} innings</b>
            <span>
              Match {s.cycle} · {s.source === "ai" ? "AI recap" : "Recap"}
            </span>
            <ChevronDown size={17} />
          </summary>
          <p>{s.summary}</p>
          <ol>
            {s.highlights.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ol>
        </details>
      ))}
    </div>
  );
}

const supported =
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;
if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .register("/sw.js")
    .catch(() => console.warn("Offline mode unavailable"));
export function Alerts() {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!supported) return;
    navigator.serviceWorker.ready
      .then(async (sw) => {
        setRegistration(sw);
        const saved = await sw.pushManager.getSubscription();
        if (saved) setEnabled(true);
      })
      .catch(() =>
        setError("Push notifications are unavailable in this browser."),
      );
  }, []);
  async function toggle() {
    if (!registration) return;
    setBusy(true);
    setError("");
    try {
      if (!enabled && (await Notification.requestPermission()) !== "granted") {
        setError(
          "Notifications are off. Allow them in browser settings to receive wickets.",
        );
        return;
      }
      const manager = registration.pushManager;
      let sub = await manager.getSubscription();
      if (!enabled && !sub) {
        const res = await fetch("/api/push/key");
        if (!res.ok) throw Error();
        sub = await manager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: (await res.json()).publicKey,
        });
      }
      if (sub) {
        const res = await fetch(
          "/api/push/" + (enabled ? "unsubscribe" : "subscribe"),
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(sub),
          },
        );
        if (!res.ok) {
          if (!enabled) await sub.unsubscribe();
          throw Error();
        }
        if (enabled) await sub.unsubscribe();
      }
      setEnabled(!enabled);
    } catch {
      setError(
        "Couldn’t update alerts. Check your connection and notification settings.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="theme alerts"
        aria-label="Wicket alerts"
        aria-haspopup="dialog"
        aria-pressed={enabled}
        onClick={() => modal.current?.showModal()}
      >
        {enabled ? <BellRing size={18} /> : <Bell size={18} />}
      </button>
      <dialog ref={modal} className="alertDialog" aria-labelledby="alertTitle">
        <h2 id="alertTitle">
          <Bell size={20} />
          Wicket alerts
        </h2>
        <p>
          Get a browser notification for every wicket in this looping demo, even
          when the tab is closed. Turn alerts off here anytime.
        </p>
        {!supported ? (
          <p>
            This browser doesn’t support push notifications here. Try HTTPS or
            localhost.
          </p>
        ) : (
          <>
            <p role="status">
              {enabled
                ? "Alerts are on for this device."
                : registration
                  ? "Alerts are off."
                  : "Waiting for the service worker…"}
            </p>
            <button
              className="sign"
              disabled={!registration || busy}
              onClick={toggle}
            >
              {busy
                ? "Updating…"
                : enabled
                  ? "Turn off alerts"
                  : "Enable alerts"}
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="switch" onClick={() => modal.current?.close()}>
          Close
        </button>
      </dialog>
    </>
  );
}

interface Recognition {
  lang: string;
  onresult: (event: { results: { 0: { 0: { transcript: string } } } }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start: () => void;
  abort: () => void;
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export function Dictate({
  fill,
  disabled,
}: {
  fill: (text: string) => void;
  disabled: boolean;
}) {
  const [listening, setListening] = useState(false);
  const [info, setInfo] = useState("");
  const recognition = useRef<Recognition | null>(null);
  useEffect(() => () => recognition.current?.abort(), []);
  function start() {
    if (listening) {
      recognition.current?.abort();
      return;
    }
    const w = window as SpeechWindow;
    const Constructor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Constructor) {
      setInfo(
        "Speech recognition is unavailable here. Type your question instead.",
      );
      return;
    }
    try {
      const mic = new Constructor();
      recognition.current = mic;
      mic.lang = "en-IN";
      mic.onresult = (e) => {
        fill(e.results[0][0].transcript.slice(0, 240));
        setInfo("Review the question, then tap the arrow.");
      };
      mic.onerror = (e) =>
        setInfo(
          e.error === "not-allowed"
            ? "Microphone access denied. You can still type."
            : e.error === "aborted"
              ? ""
              : "Couldn’t hear a question. Try again or type.",
        );
      mic.onend = () => {
        recognition.current = null;
        setListening(false);
      };
      mic.start();
      setListening(true);
      setInfo("");
    } catch {
      setInfo("Voice input failed. Try typing instead.");
    }
  }
  return (
    <div className="dictate">
      <button
        type="button"
        disabled={disabled}
        aria-pressed={listening}
        onClick={start}
      >
        {listening ? <MicOff size={16} /> : <Mic size={16} />}
        {listening ? "Stop listening" : "Ask by voice"}
      </button>
      <small role="status">{listening ? "Listening…" : info}</small>
    </div>
  );
}
