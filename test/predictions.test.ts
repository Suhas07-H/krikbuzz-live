import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { buckets, points } from "../predictions.ts";

test("both bucket boundaries and adjacent points", () => {
  for (const n of [0, 5, 6, 10, 11, 20]) {
    assert.deepEqual(
      buckets.map((b) => points(b, n)),
      n <= 5 ? [10, 3, 0] : n <= 10 ? [3, 10, 3] : [0, 3, 10],
    );
  }
});
test("one pick per fan, opening wide locks, extras count, innings transitions and new match", async (t) => {
  const credentials = {
    email: "admin@example.test",
    password: "local-only-test123",
  };
  const server = spawn(process.execPath, ["server.ts"], {
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: "0",
      DB_PATH: ":memory:",
      NODE_ENV: "test",
      MANUAL_BALLS: "1",
      ADMIN_EMAIL: credentials.email,
      ADMIN_PASSWORD: credentials.password,
    },
  });
  t.after(() => {
    server.kill();
  });
  server.stderr.pipe(process.stderr);
  const port = String((await once(server.stdout, "data"))[0])
    .trim()
    .split(" ")
    .pop();
  const base = "http://127.0.0.1:" + port + "/api/";
  const post = (path: string, body: object, token = "") =>
    fetch(base + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
  const admin = (await (await post("auth/login", credentials)).json()).token;
  const users: string[] = [];
  for (const name of ["A", "B", "C", "D"]) {
    users.push(
      (
        await (
          await post("auth/signup", {
            name,
            email: name + "@example.test",
            password: "test-pass",
          })
        ).json()
      ).token,
    );
  }
  const pick = (token: string, bucket: string, over = 2, innings = 1) =>
    post("matches/demo/predictions", { innings, over, bucket }, token);
  const board = async (token = "") =>
    (
      await fetch(base + "matches/demo/leaderboard", {
        headers: token ? { Authorization: "Bearer " + token } : {},
      })
    ).json();
  async function bowl(outcomes: string[]) {
    for (const outcome of outcomes)
      assert.equal(
        (await post("matches/demo/simulate", { outcome }, admin)).status,
        200,
      );
  }
  assert.equal((await pick("", "0-5")).status, 401);
  assert.equal((await pick(users[0], "5-8")).status, 400);
  assert.equal((await pick(users[0], "0-5", 3)).status, 409);
  assert.deepEqual(
    (await Promise.all([pick(users[0], "0-5"), pick(users[0], "0-5")]))
      .map((r) => r.status)
      .sort(),
    [201, 409],
  );
  await pick(users[1], "6-10");
  await pick(users[2], "11+");
  await bowl(["0", "0", "0", "0", "0", "Wd"]);
  assert.equal((await pick(users[3], "0-5")).status, 409);
  await bowl(["Nb", "4", "0", "0", "0", "0"]);
  assert.deepEqual((await board()).leaderboard, []);
  await bowl(["0"]);
  const result = await board(users[0]);
  assert.deepEqual(
    result.leaderboard.map((r: any) => [r.name, r.points]),
    [
      ["B", 10],
      ["A", 3],
      ["C", 3],
    ],
  );
  assert.equal(result.mine[0].runs, 6);
  assert.deepEqual((await board()).mine, []);
  await bowl(["W", "W", "W", "W", "W", "W"]);
  await pick(users[0], "11+", 5);
  await bowl(["W", "W", "W", "W"]);
  assert.equal((await board(users[0])).mine.length, 1);
  assert.equal((await pick(users[0], "6-10", 1, 2)).status, 201);
  await bowl(["6", "Wd"]);
  assert.equal((await board()).leaderboard[0].points, 13);
  assert.equal((await pick(users[0], "0-5", 1, 1)).status, 201);
  await bowl(["0"]);
  assert.deepEqual((await board()).leaderboard, []);
});
