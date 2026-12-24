import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { WebSocket } from "ws";
import { initial, deliver, type Ball } from "../game.ts";

test("extras, strike rotation, run rate and six legal deliveries", () => {
  let b = deliver(initial(), "Wd");
  b = deliver(b, "Nb");
  assert.deepEqual([b.runs, b.legal, b.overs], [2, 0, "0.0"]);
  b = deliver(b, "1");
  assert.equal(b.strike, 1);
  for (let i = 0; i < 5; i++) b = deliver(b, "0");
  assert.deepEqual([b.overs, b.runRate, b.strike], ["1.0", 3, 0]);
  b = deliver(b, "W");
  assert.deepEqual([b.wickets, b.strike, b.thisOver], [1, 2, ["W"]]);
});
test("innings, chase and loop keep sequence increasing", () => {
  let b = initial();
  for (let i = 0; i < 120; i++) b = deliver(b, "0");
  assert.equal(b.done, true);
  b = deliver(b, "4");
  assert.deepEqual([b.innings, b.target, b.done], [2, 1, true]);
  b = deliver(b, "6");
  assert.deepEqual([b.innings, b.cycle, b.runs, b.seq], [1, 2, 6, 122]);
  for (let i = 0; i < 10; i++) b = deliver(b, "W");
  assert.equal(b.done, true);
});
const admin = { email: "admin@example.test", password: "local-only-test123" };
const server = spawn(process.execPath, ["server.ts"], {
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: "0",
    DB_PATH: ":memory:",
    ADMIN_EMAIL: admin.email,
    ADMIN_PASSWORD: admin.password,
  },
});
server.stderr.pipe(process.stderr);
const port = String((await once(server.stdout, "data"))[0])
  .trim()
  .split(" ")
  .pop();
after(() => {
  server.kill();
});
const base = "http://127.0.0.1:" + port;
const post = (path: string, body: object, token = "") =>
  fetch(base + "/api/" + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(body),
  });
const get = async (path: string) => (await fetch(base + "/api/" + path)).json();
test("health, fan signup, login, logout and admin-only simulation", async () => {
  assert.deepEqual(await get("health"), { status: "ok" });
  const auth = {
    email: "test@example.test",
    password: "test-pass",
    name: "Fan",
    role: "admin",
  };
  const fan = await (await post("auth/signup", auth)).json();
  assert.equal(fan.user.role, "fan");
  assert.equal((await post("auth/signup", auth)).status, 409);
  assert.equal(
    (await post("auth/login", { ...auth, password: "incorrect" })).status,
    401,
  );
  assert.equal((await post("auth/login", auth)).status, 200);
  const path = "matches/demo/simulate";
  assert.equal((await post(path, {})).status, 401);
  assert.equal((await post(path, {}, fan.token)).status, 403);
  const session = await (await post("auth/login", admin)).json();
  const forced = await (
    await post(path, { outcome: "4" }, session.token)
  ).json();
  assert.equal(forced.outcome, "4");
  await post("auth/logout", {}, session.token);
  assert.equal((await post(path, {}, session.token)).status, 401);
  assert.equal((await fetch(base + "/api/matches/other/balls")).status, 404);
});
const connect = (since: number) =>
  new WebSocket(base.replace("http", "ws") + "/ws?matchId=demo&since=" + since);
test(
  "reconnect replays missed balls in order before live",
  { timeout: 12000 },
  async () => {
    const socket = connect(0);
    const first = JSON.parse(String((await once(socket, "message"))[0]));
    socket.terminate();
    const token = (await (await post("auth/login", admin)).json()).token;
    for (let i = 0; i < 3; i++) await post("matches/demo/simulate", {}, token);
    const missed = (await get("matches/demo/balls?since=" + first.seq)).balls;
    assert.ok(missed.length >= 3);
    const next = connect(first.seq);
    const received: number[] = [];
    try {
      await new Promise<void>((resolve) =>
        next.on("message", (raw) => {
          const event = JSON.parse(String(raw));
          if (event.type !== "ball") return;
          received.push(event.seq);
          if (received.length > missed.length) resolve();
        }),
      );
      assert.deepEqual(received, [
        ...missed.map((b: Ball) => b.seq),
        missed.at(-1).seq + 1,
      ]);
    } finally {
      next.terminate();
    }
  },
);
test(
  "50 local fans receive three consecutive live balls within one second",
  { timeout: 15000 },
  async () => {
    const sockets = Array.from({ length: 50 }, () => connect(0));
    try {
      await Promise.all(sockets.map((s) => once(s, "open")));
      const from = (await get("matches")).matches[0].latest.seq;
      const delays: number[] = [];
      const results = await Promise.all(
        sockets.map(
          (s) =>
            new Promise<number[]>((resolve) => {
              const seqs: number[] = [];
              s.on("message", (raw) => {
                const b = JSON.parse(String(raw));
                if (b.type !== "ball" || b.seq <= from) return;
                seqs.push(b.seq);
                delays.push(Date.now() - b.at);
                if (seqs.length === 3) resolve(seqs);
              });
            }),
        ),
      );
      for (const seqs of results)
        assert.deepEqual(seqs, [from + 1, from + 2, from + 3]);
      console.log("Worst local latency (ms)", Math.max(...delays));
      assert.ok(Math.max(...delays) < 1000);
    } finally {
      sockets.forEach((s) => s.terminate());
    }
  },
);
