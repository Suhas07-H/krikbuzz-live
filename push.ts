import * as webpush from "web-push";
import type { DatabaseSync } from "node:sqlite";
import type { Express } from "express";
import type { Ball } from "./game.ts";

export function allowedEndpoint(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.hash &&
      ([
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
        "web.push.apple.com",
        "push.services.mozilla.com",
      ].includes(url.hostname) ||
        url.hostname.endsWith(".notify.windows.com"))
    );
  } catch {
    return false;
  }
}
export function installPush(app: Express, db: DatabaseSync,send=webpush.sendNotification) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS vapid(id INTEGER PRIMARY KEY,publicKey TEXT,privateKey TEXT); CREATE TABLE IF NOT EXISTS subscriptions(endpoint TEXT PRIMARY KEY,subscription TEXT NOT NULL)",
  );
  if (!db.prepare("SELECT 1 FROM vapid").get()) {
    const keys = webpush.generateVAPIDKeys();
    db.prepare("INSERT OR IGNORE INTO vapid VALUES(1,?,?)").run(
      keys.publicKey,
      keys.privateKey,
    );
  }
  const keys = db
    .prepare("SELECT publicKey,privateKey FROM vapid WHERE id=1")
    .get()!;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "https://github.com/Suhas07-H/krikbuzz-live",
    String(keys.publicKey),
    String(keys.privateKey),
  );
  app.get("/api/push/key", (_, res) =>
    res.set("Cache-Control", "no-store").json({ publicKey: keys.publicKey }),
  );
  app.post("/api/push/subscribe", (req, res) => {
    const { endpoint, keys } = req.body ?? {};
    const valid = (value: unknown, size: number) =>
      typeof value === "string" &&
      /^[\w-]+$/.test(value) &&
      Buffer.from(value, "base64url").length === size;
    if (
      !allowedEndpoint(endpoint) ||
      !valid(keys?.p256dh, 65) ||
      !valid(keys?.auth, 16)
    )
      return res.status(400).json({ error: "Invalid push subscription." });
    const subscription = {
      endpoint,
      keys: { p256dh: keys.p256dh, auth: keys.auth },
    };
    db.prepare("INSERT OR REPLACE INTO subscriptions VALUES(?,?)").run(
      endpoint,
      JSON.stringify(subscription),
    );
    res.sendStatus(204);
  });
  const remove = db.prepare("DELETE FROM subscriptions WHERE endpoint=?");
  app.post("/api/push/unsubscribe", (req, res) => {
    if (!allowedEndpoint(req.body?.endpoint)) return res.sendStatus(400);
    remove.run(req.body.endpoint);
    res.sendStatus(204);
  });
  return async (ball: Ball) => {
    const data = JSON.stringify({
      title: "Wicket · " + ball.runs + "/" + ball.wickets,
      body:
        ball.bowler + " dismisses " + ball.batter + " · " + ball.overs + " ov",
      seq: ball.seq,
    });
    const rows = db.prepare("SELECT * FROM subscriptions").all();
    for (let i = 0; i < rows.length; i += 10) {
      await Promise.all(
        rows.slice(i, i + 10).map(async (row) => {
          try {
            await send(
              JSON.parse(String(row.subscription)),
              data,
              { TTL: 60, timeout: 8000 },
            );
          } catch (e) {
            if ([404, 410].includes((e as { statusCode: number }).statusCode))
              remove.run(row.endpoint);
            else console.warn("Push delivery unavailable");
          }
        }),
      );
    }
  };
}
