import assert from "node:assert/strict";
import { WebSocket } from "ws";

const base = new URL(process.argv[2]).origin;
const deadline = setTimeout(() => {
  console.error("Live check timed out");
  process.exit(1);
}, 35000);
async function get(path) {
  const response = await fetch(base + path, { redirect: "error" });
  assert.equal(response.status, 200, path);
  return response.json();
}

function watch(since, count) {
  const url = new URL("/ws", base);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.search = new URLSearchParams({ matchId: "demo", since });
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const events = [];
    socket.on("error", reject);
    socket.on("close", () => reject(Error("Stream ended early")));
    socket.on("message", (payload) => {
      try {
        const event = JSON.parse(payload);
        if (event.type !== "ball" || events.length === count) return;
        assert.equal(event.seq, since + events.length + 1);
        events.push({ seq: event.seq, lag: Date.now() - event.at });
        if (events.length === count) {
          resolve(events);
          socket.close();
        }
      } catch (error) {
        reject(error);
        socket.terminate();
      }
    });
  });
}

assert.deepEqual(await get("/api/health"), { status: "ok" });
const { matches } = await get("/api/matches");
const since = matches.find((match) => match.id === "demo").latest.seq;
// Allow the first delivery to arrive during connection setup.
const fans = await Promise.all(
  Array.from({ length: 50 }, () => watch(since, 4)),
);
const delays = fans.flatMap((events) => events.slice(1).map((e) => e.lag));
console.log(
  "50 fans, 150 live deliveries. Worst delay (ms)",
  Math.max(...delays),
);
assert.ok(
  Math.min(...delays) >= 0 && Math.max(...delays) < 1000,
  "Check clock sync and delivery latency",
);
const cursor = since + 1;
const { balls } = await get("/api/matches/demo/balls?since=" + cursor);
assert.ok(balls.length >= 3);
const reconnect = await watch(cursor, balls.length + 1);
assert.deepEqual(
  reconnect.slice(0, -1).map((e) => e.seq),
  balls.map((b) => b.seq),
);
clearTimeout(deadline);
console.log(
  "Ordered replay matched HTTP history and continued to the next ball.",
);
