import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { WebSocket } from "ws";
import { chatLimiter } from "../moderation.ts";

test("rolling window reserves pending attempts and releases at exactly ten seconds", () => {
  const limit = chatLimiter();
  for (let i = 0; i < 5; i++) assert.equal(limit(1, i * 100), 0);
  assert.equal(limit(1, 500), 10);
  assert.equal(limit(2, 500), 0);
  assert.equal(limit(1, 9999), 1);
  assert.equal(limit(1, 10000), 0);
  assert.equal(limit(1, 10001), 1);
});

test(
  "moderation, history, live fan-out and independent per-account limits",
  { timeout: 30000 },
  async (t) => {
    let reviewed = 0;
    const mock = createServer(async (req, res) => {
      let raw = "";
      for await (const part of req) raw += part;
      const { text } = JSON.parse(JSON.parse(raw).messages[1].content);
      if (text === undefined) {
        res.end("{}");
        return;
      }
      reviewed++;
      res.end(
        JSON.stringify({
          message: {
            content:
              text === "unsafe"
                ? "BLOCK"
                : text === "invalid"
                  ? "maybe"
                  : "ALLOW",
          },
        }),
      );
    });
    mock.listen(0, "127.0.0.1");
    await once(mock, "listening");
    t.after(() => {
      mock.close();
      mock.closeAllConnections();
    });
    const addr = mock.address();
    if (!addr || typeof addr === "string") throw Error();
    const proc = spawn(process.execPath, ["server.ts"], {
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: "0",
        DB_PATH: ":memory:",
        NODE_ENV: "test",
        MANUAL_BALLS: "1",
        ADMIN_EMAIL: "",
        ADMIN_PASSWORD: "",
        OLLAMA_URL: "http://127.0.0.1:" + addr.port + "/api/chat",
      },
    });
    t.after(() => {
      proc.kill();
    });
    proc.stderr.pipe(process.stderr);
    const port = String((await once(proc.stdout, "data"))[0])
      .trim()
      .split(" ")
      .pop();
    const base = "http://127.0.0.1:" + port + "/api/";
    const path = "matches/demo/chat";
    const post = (endpoint: string, body: object, token = "") =>
      fetch(base + endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(body),
      });
    const signup = async (name: string) =>
      (
        await (
          await post("auth/signup", {
            name,
            email: name + "@example.test",
            password: "test-pass",
          })
        ).json()
      ).token;
    const a = await signup("One"),
      b = await signup("Two");
    const send = (text: string, token = a) =>
      post(path, { text, name: "forged" }, token);
    const sockets = [1, 2].map(
      () =>
        new WebSocket("ws://127.0.0.1:" + port + "/ws?matchId=demo&since=1"),
    );
    t.after(() => sockets.forEach((s) => s.terminate()));
    await Promise.all(sockets.map((s) => once(s, "open")));
    const events = sockets.map(() => [] as string[]);
    sockets.forEach((s, i) =>
      s.on("message", (raw) => {
        const item = JSON.parse(String(raw));
        if (item.type === "chat") events[i].push(item.text);
      }),
    );
    assert.equal((await send("nice", "")).status, 401);
    assert.equal((await send("   ")).status, 400);
    assert.equal((await send("x".repeat(281))).status, 400);
    assert.equal(
      (await post("matches/unknown/chat", { text: "Hi" }, a)).status,
      404,
    );
    assert.equal((await send("unsafe")).status, 422);
    assert.equal((await send("invalid")).status, 503);
    assert.equal((await send("you idiot")).status, 422);
    assert.equal((await send("Good game")).status, 201);
    assert.equal((await send("Six!")).status, 201);
    const denied = await send("Another");
    assert.equal(denied.status, 429);
    assert.ok(denied.headers.get("retry-after"));
    assert.equal(reviewed, 5);
    const received = sockets.map((s) => once(s, "message"));
    assert.equal((await send("Great shot", b)).status, 201);
    await Promise.all(received);
    const history = (await (await fetch(base + path)).json()).messages;
    assert.deepEqual(
      history.map((m: { name: string }) => m.name),
      ["One", "One", "Two"],
    );
    for (const list of events)
      assert.deepEqual(list, ["Good game", "Six!", "Great shot"]);
    assert.equal(history[0].email, undefined);
  },
);
