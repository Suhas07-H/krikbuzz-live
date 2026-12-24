import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import express from "express";
import * as push from "web-push";
import { installPush } from "../push.ts";
import { initial, deliver } from "../game.ts";
import { recap } from "../recap.ts";

test("innings summary contains exactly three grounded highlights even for a short chase", () => {
  const b = deliver({ ...initial(), target: 1, innings: 2 }, "Wd");
  const summary = recap([b]);
  assert.equal(summary.result, "Australia win.");
  assert.equal(summary.highlights.length, 3);
  assert.match(summary.highlights[0], /No runs/);
  assert.match(summary.highlights[1], /1 runs?/);
});
test("push opt-in, request construction, expiry and unsubscribe without sending to an external service", async (t) => {
  const app = express();
  app.use(express.json());
  const db = new DatabaseSync(":memory:");
  const delivered: string[] = [];
  let expire = false;
  const wicket = installPush(app, db, async (sub, payload, options) => {
    const request = push.generateRequestDetails(sub, String(payload), options);
    assert.equal(request.method, "POST");
    delivered.push(String(payload));
    if (expire) throw { statusCode: 410 };
    return { statusCode: 201, body: "", headers: {} };
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    db.close();
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error();
  const base = "http://127.0.0.1:" + addr.port + "/api/push/";
  const endpoint = "https://fcm.googleapis.com/fcm/send/test-fixture";
  const keys = {
    auth: randomBytes(16).toString("base64url"),
    p256dh: push.generateVAPIDKeys().publicKey,
  };
  const post = (action: string, url = endpoint) =>
    fetch(base + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: url, keys }),
    });
  const key = await (await fetch(base + "key")).json();
  assert.deepEqual(Object.keys(key), ["publicKey"]);
  assert.equal(
    (await post("subscribe", "https://example.invalid/test")).status,
    400,
  );
  assert.equal((await post("subscribe")).status, 204);
  assert.equal((await post("subscribe")).status, 204);
  const b = deliver(initial(), "W");
  await wicket(b);
  assert.equal(delivered.length, 1);
  assert.match(JSON.parse(delivered[0]).body, /dismisses/);
  assert.equal((await post("unsubscribe")).status, 204);
  await wicket(b);
  assert.equal(delivered.length, 1);
  await post("subscribe");
  expire = true;
  await wicket(b);
  await wicket(b);
  assert.equal(delivered.length, 2);
});
