import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { WebSocket } from "ws";
import { createClient } from "redis";
import assert from "node:assert/strict";

const dir = mkdtempSync(join(tmpdir(), "krikbuzz-cluster-"));
const children = [],
  sockets = [];
const channel = randomUUID();
const timer = setTimeout(() => {
  console.error("Cluster test timed out");
  cleanup();
  process.exit(1);
}, 45000);
function cleanup() {
  clearTimeout(timer);
  for (const s of sockets) s.terminate();
  for (const proc of children.reverse()) proc.kill();
}
function child(cmd, args, options) {
  const p = spawn(cmd, args, { windowsHide: true, ...options });
  children.push(p);
  p.stderr.pipe(process.stderr);
  return p;
}
let redis;
try {
  let url = process.env.TEST_REDIS_URL;
  if (!url) {
    const probe = createServer().listen(0, "127.0.0.1");
    await once(probe, "listening");
    const port = probe.address().port;
    probe.close();
    await once(probe, "close");
    const server = child(
      process.env.REDIS_SERVER || "redis-server",
      [
        "--bind",
        "127.0.0.1",
        "--port",
        String(port),
        "--appendonly",
        "no",
        "--save",
        "",
      ],
      { cwd: dir },
    );
    await new Promise((resolve, reject) => {
      server.on("error", reject);
      server.on("exit", (code) => reject(Error("Redis exited " + code)));
      server.stdout.on("data", (data) => {
        if (/ready to accept connections/i.test(String(data))) resolve();
      });
    });
    url = "redis://127.0.0.1:" + port;
  }
  redis = createClient({ url });
  await redis.connect();
  async function app(mode) {
    const proc = child(process.execPath, ["server.ts"], {
      env: {
        ...process.env,
        DB_PATH: join(dir, "demo.db"),
        PORT: "0",
        HOST: "127.0.0.1",
        HUB_ONLY: mode,
        REDIS_URL: url,
        REDIS_CHANNEL: channel,
        OLLAMA_URL: "http://127.0.0.1:1",
        ADMIN_EMAIL: "",
        ADMIN_PASSWORD: "",
      },
    });
    const port = String(
      (
        await Promise.race([
          once(proc.stdout, "data"),
          once(proc, "exit").then(() => {
            throw Error("App startup failed");
          }),
        ])
      )[0],
    )
      .trim()
      .split(" ")
      .pop();
    return "http://127.0.0.1:" + port;
  }
  const first = await app("0"),
    second = await app("1");
  assert.equal(Number((await redis.pubSubNumSub([channel]))[channel]), 2);
  const from = (await (await fetch(first + "/api/matches")).json()).matches[0]
    .latest.seq;
  const delays = [];
  function fan(base, since, count, live) {
    const socket = new WebSocket(
      base.replace("http", "ws") + "/ws?matchId=demo&since=" + since,
    );
    sockets.push(socket);
    return new Promise((resolve, reject) => {
      const ids = [];
      socket.on("error", reject);
      socket.on("message", (raw) => {
        const ball = JSON.parse(String(raw));
        if (ball.type !== "ball" || ids.length >= count) return;
        if (live) delays.push(Date.now() - ball.at);
        ids.push(ball.seq);
        if (ids.length === count) resolve(ids);
      });
    });
  }
  const results = await Promise.all(
    Array.from({ length: 50 }, (_, i) =>
      fan(i % 2 ? first : second, from, 3, true),
    ),
  );
  for (const ids of results)
    assert.deepEqual(ids, [from + 1, from + 2, from + 3]);
  assert.deepEqual(await fan(second, from, 4, false), [
    from + 1,
    from + 2,
    from + 3,
    from + 4,
  ]);
  assert.ok(Math.max(...delays) < 1000);
  console.log(
    "Two Redis subscribers, 25 clients per server, ordered replay and 150 deliveries passed. Worst latency:",
    Math.max(...delays),
    "ms",
  );
} finally {
  if (redis?.isOpen) redis.destroy();
  cleanup();
}
