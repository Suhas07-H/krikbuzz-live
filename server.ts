import { cloudAI } from "./cloud-ai.ts";
import express from "express";
import { connectRelay } from "./relay.ts";
import { recap, enhance } from "./recap.ts";
import { installPush } from "./push.ts";
import { ask, commentary, phrases } from "./match-ai.ts";
import { chatLimiter, moderate } from "./moderation.ts";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import { initial, deliver, randomOutcome, outcomes } from "./game.ts";
import type { Ball, Outcome } from "./game.ts";
import {
  buckets,
  finished,
  nextOver,
  overRuns,
  points,
} from "./predictions.ts";

const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}
const db = new DatabaseSync(process.env.DB_PATH || "krikbuzz.db");
db.exec(`
 PRAGMA journal_mode=WAL;
 PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS recaps(seq INTEGER PRIMARY KEY,payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS chat_attempts(userId INTEGER,at INTEGER);
 CREATE INDEX IF NOT EXISTS attempts_time ON chat_attempts(at);
 CREATE TABLE IF NOT EXISTS users(
   id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT, salt TEXT, hash TEXT,
   role TEXT NOT NULL DEFAULT 'fan' CHECK(role IN ('fan','admin')));
 CREATE TABLE IF NOT EXISTS sessions(
   digest TEXT PRIMARY KEY,userId INTEGER REFERENCES users(id),expires INTEGER);
 CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY, payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS chat(
   id INTEGER PRIMARY KEY,matchId TEXT NOT NULL,userId INTEGER NOT NULL REFERENCES users(id),
   name TEXT NOT NULL,text TEXT NOT NULL,at INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS chat_history ON chat(matchId,id);
 CREATE TABLE IF NOT EXISTS predictions(
   cycle INTEGER NOT NULL, innings INTEGER NOT NULL, overNo INTEGER NOT NULL,
   userId INTEGER NOT NULL REFERENCES users(id),
   bucket TEXT NOT NULL CHECK(bucket IN ('0-5','6-10','11+')),
   runs INTEGER, points INTEGER, settledSeq INTEGER,
   PRIMARY KEY(cycle,innings,overNo,userId));
 CREATE INDEX IF NOT EXISTS fan_history ON predictions(userId,settledSeq DESC);
`);
async function register(
  email: string,
  password: string,
  name: string,
  role: string,
) {
  const salt = randomBytes(16).toString("hex");
  const hash = (await derive(password, salt)).toString("hex");
  return db
    .prepare(
      "INSERT INTO users(email,name,salt,hash,role) VALUES(?,?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id,name,email,role",
    )
    .get(email, name, salt, hash, role);
}
if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
  if (process.env.ADMIN_PASSWORD.length < 12)
    throw Error("Admin password requires 12+ characters");
  await register(
    process.env.ADMIN_EMAIL.trim().toLowerCase(),
    process.env.ADMIN_PASSWORD,
    "Match admin",
    "admin",
  );
}
const app = express();
// Only enable when Caddy is the sole public entry point.
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
const server = createServer(app);
const hub = new WebSocketServer({ server, path: "/ws", maxPayload: 2048 });
app.disable("x-powered-by");
app.use(express.json({ limit: "8kb" }));
app.get("/api/health", (_, res) => res.json({ status: "ok" }));
const authAttempts = new Map<string, number[]>();
app.post(["/api/auth/signup", "/api/auth/login"], async (req, res) => {
  const now = Date.now(),
    ip = req.ip || "";
  const attempts = (authAttempts.get(ip) || []).filter((t) => now - t < 60000);
  if (attempts.length >= 20)
    return res.status(429).json({ error: "Try again in a minute." });
  authAttempts.set(ip, [...attempts, now]);
  const { password, email: raw, name } = req.body ?? {};
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 128
  )
    return res
      .status(400)
      .json({ error: "Enter a valid email and an 8–128 character password." });
  let user;
  if (req.path.endsWith("signup")) {
    if (typeof name !== "string" || !name.trim() || name.trim().length > 50)
      return res
        .status(400)
        .json({ error: "Enter your name (up to 50 characters)." });
    user = await register(email, password, name.trim(), "fan");
    if (!user)
      return res
        .status(409)
        .json({ error: "Email already registered. Sign in instead." });
  } else {
    const row = db.prepare("SELECT * FROM users WHERE email=?").get(email);
    const key = await derive(password, String(row?.salt ?? "unknown"));
    if (!row || !timingSafeEqual(key, Buffer.from(String(row.hash), "hex")))
      return res.status(401).json({ error: "Incorrect email or password." });
    user = { id: row.id, email, name: row.name, role: row.role };
  }
  const token = randomBytes(32).toString("hex");
  db.prepare("DELETE FROM sessions WHERE expires<=?").run(now);
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
    digest(token),
    user.id,
    now + 86400000,
  );
  res.set("Cache-Control", "no-store").json({ token, user });
});
const sessionKey = (req: express.Request) =>
  digest(req.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1] ?? "");
app.post("/api/auth/logout", (req, res) => {
  db.prepare("DELETE FROM sessions WHERE digest=?").run(sessionKey(req));
  res.sendStatus(204);
});
const read = (row: Record<string, unknown>) =>
  JSON.parse(String(row.payload)) as Ball;
const last = db
  .prepare("SELECT payload FROM balls ORDER BY seq DESC LIMIT 1")
  .get();
let current = last ? read(last) : initial();
const pushWicket = installPush(app, db);
function saveRecap(summary: ReturnType<typeof recap>) {
  const payload = JSON.stringify(summary);
  db.prepare("INSERT OR REPLACE INTO recaps VALUES(?,?)").run(
    summary.seq,
    payload,
  );
  broadcast(payload);
}
app.get("/api/matches/demo/summaries", (_, res) => {
  res.set("Cache-Control", "no-store").json({
    summaries: db
      .prepare("SELECT payload FROM recaps ORDER BY seq DESC LIMIT 2")
      .all()
      .map(read),
  });
});
const pending: Ball[] = [];
let generating = false;
async function generateLines() {
  if (generating) return;
  generating = true;
  try {
    while (pending.length) {
      const ball = pending.shift()!;
      try {
        const line = await commentary(ball);
        const enriched: Ball = {
          ...ball,
          commentary: line,
          commentarySource: "ai",
        };
        db.prepare("UPDATE balls SET payload=? WHERE seq=?").run(
          JSON.stringify(enriched),
          ball.seq,
        );
        if (current.seq === ball.seq) current = enriched;
        broadcast(
          JSON.stringify({
            type: "commentary",
            ballSeq: ball.seq,
            commentary: line,
          }),
        );
      } catch {
        // The immediately persisted score-based line remains available on errors.
      }
    }
  } finally {
    generating = false;
  }
}
function settle(ball: Ball) {
  if (!finished(ball)) return;
  const runs = overRuns(ball.thisOver);
  const update = db.prepare(`UPDATE predictions SET runs=?,points=?,settledSeq=?
    WHERE cycle=? AND innings=? AND overNo=? AND bucket=? AND settledSeq IS NULL`);
  for (const bucket of buckets)
    update.run(
      runs,
      points(bucket, runs),
      ball.seq,
      ball.cycle,
      ball.innings,
      ball.over,
      bucket,
    );
  // An early finish can leave a prediction for an over that never starts.
  if (ball.done)
    db.prepare(
      "DELETE FROM predictions WHERE cycle=? AND innings=? AND overNo>?",
    ).run(ball.cycle, ball.innings, ball.over);
}
function tick(outcome: Outcome = randomOutcome()) {
  db.exec("BEGIN IMMEDIATE");
  let ball: Ball;
  let payload: string;
  let summary: ReturnType<typeof recap> | undefined;
  try {
    synchronize();
    ball = deliver(current, outcome);
    ball.commentary = phrases(ball).lines[0] + ".";
    ball.commentarySource = "stats";
    payload = JSON.stringify(ball);
    if (ball.done) {
      const innings = currentMatch().filter(
        (b) => b.cycle === ball.cycle && b.innings === ball.innings,
      );
      summary = recap([...innings, ball]);
      db.prepare("INSERT INTO recaps VALUES(?,?)").run(
        ball.seq,
        JSON.stringify(summary),
      );
    }
    db.prepare("INSERT INTO balls VALUES(?,?)").run(ball.seq, payload);
    settle(ball);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  current = ball;
  broadcast(payload);
  if (summary) {
    broadcast(JSON.stringify(summary));
    if (!cloudAI() || hub.clients.size > 0)
      void enhance(summary)
        .then(saveRecap)
        .catch(() => console.warn("Using scorebook recap"));
  }
  if (outcome === "W")
    setImmediate(
      () =>
        void pushWicket(ball).catch(() =>
          console.warn("Wicket delivery failed"),
        ),
    );
  // Hosted commentary only enriches completed overs while someone is watching.
  // Every delivery still receives its immediate scorebook commentary.
  if (!cloudAI() || (hub.clients.size > 0 && ball.legalBall && ball.legal % 6 === 0)) {
    if (pending.length >= 12) pending.shift();
    pending.push(ball);
    setImmediate(generateLines);
  }
  return ball;
}
function broadcast(payload: string) {
  local(payload);
  publish?.(payload);
}
function local(payload: string) {
  for (const socket of hub.clients) {
    if (socket.readyState === WebSocket.OPEN && ready.has(socket))
      socket.send(payload);
  }
}
const ready = new WeakSet<WebSocket>();
function cursor(value: unknown) {
  return typeof value === "string" &&
    /^\d+$/.test(value) &&
    Number.isSafeInteger(+value)
    ? +value
    : -1;
}
const history = db.prepare(
  "SELECT payload FROM balls WHERE seq>? ORDER BY seq",
);
function synchronize() {
  for (const row of history.iterate(current.seq)) {
    current = read(row);
    local(String(row.payload));
  }
}
const publish = await connectRelay((payload) => {
  const event = JSON.parse(payload);
  if (event.type === "ball") synchronize();
  else if (["commentary", "chat", "summary"].includes(event.type))
    local(payload);
});
if (publish) {
  setInterval(synchronize, 5000).unref();
  app.use("/api/matches", (_req, _res, next) => {
    synchronize();
    next();
  });
}
app.get("/api/matches", (_, res) =>
  res.json({
    matches: [
      {
        id: "demo",
        name: "India vs Australia",
        status: "live",
        latest: current,
        nextPrediction: nextOver(current),
      },
    ],
  }),
);
app.use("/api/matches/:id", (req, res, next) =>
  req.params.id === "demo"
    ? next()
    : res.status(404).json({ error: "Match not found" }),
);
app.get("/api/matches/demo/balls", (req, res) => {
  const since = cursor(req.query.since ?? "0");
  if (since < 0) return res.status(400).json({ error: "Invalid sequence" });
  res.json({ balls: history.all(since).map(read) });
});
function session(req: express.Request) {
  return db
    .prepare(
      "SELECT userId,role,name FROM sessions JOIN users ON users.id=sessions.userId WHERE digest=? AND expires>?",
    )
    .get(sessionKey(req), Date.now());
}
function currentMatch() {
  const snapshot: Ball[] = [];
  for (const row of db
    .prepare("SELECT payload FROM balls ORDER BY seq DESC")
    .iterate()) {
    const ball = read(row);
    if (ball.cycle !== current.cycle) break;
    snapshot.push(ball);
  }
  return snapshot.reverse();
}
app.get("/api/matches/demo/timeline", (_, res) => {
  res.set("Cache-Control", "no-store").json({ balls: currentMatch() });
});
const askLimit = chatLimiter();
app.post("/api/matches/demo/ask", async (req, res) => {
  const question = req.body?.question;
  if (typeof question !== "string" || !question.trim() || question.length > 240)
    return res
      .status(400)
      .json({ error: "Enter a question up to 240 characters." });
  const user = session(req);
  {
    const retry = askLimit(
      user ? Number(user.userId) : "guest:" + req.ip,
      Date.now(),
    );
    if (retry)
      return res
        .status(429)
        .json({ error: "Please wait " + retry + "s before asking again." });
  }
  // Scan only the latest demo cycle. The descending primary key stops at its boundary.
  const snapshot = currentMatch();
  const { seq, cycle, overs, innings } = current;
  res.json({
    ...(await ask(question, snapshot)),
    seq,
    cycle,
    overs,
    innings,
  });
});
function checkChatLimit(id: number, now: number) {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM chat_attempts WHERE at<=?").run(now - 10000);
    const attempts = db
      .prepare("SELECT at FROM chat_attempts WHERE userId=? ORDER BY at")
      .all(id);
    if (attempts.length < 5)
      db.prepare("INSERT INTO chat_attempts VALUES(?,?)").run(id, now);
    db.exec("COMMIT");
    return attempts.length < 5
      ? 0
      : Math.ceil((Number(attempts[0].at) + 10000 - now) / 1000);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
const room = "demo";
app.get("/api/matches/demo/chat", (_, res) => {
  const messages = db
    .prepare("SELECT * FROM chat WHERE matchId=? ORDER BY id DESC LIMIT 50")
    .all(room)
    .reverse();
  res.set("Cache-Control", "no-store").json({ messages });
});
app.post("/api/matches/demo/chat", async (req, res) => {
  const user = session(req);
  if (!user) return res.status(401).json({ error: "Sign in to chat." });
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (
    !text.replace(/\p{Cf}/gu, "").trim() ||
    text.length > 280 ||
    /\p{Cc}/u.test(text)
  )
    return res
      .status(400)
      .json({ error: "Enter one line of up to 280 characters." });
  const retry = checkChatLimit(Number(user.userId), Date.now());
  if (retry)
    return res
      .set("Retry-After", String(retry))
      .status(429)
      .json({
        error: "Five messages per 10 seconds. Try again in " + retry + "s.",
      });
  try {
    if (!(await moderate(String(user.name), text)))
      return res.status(422).json({
        error: "Please keep your message and display name respectful.",
      });
  } catch {
    return res.status(503).json({
      error: "Moderation is unavailable. Message not posted. Please retry.",
    });
  }
  if (!session(req))
    return res.status(401).json({ error: "Sign in again to chat." });
  const message = db
    .prepare(
      "INSERT INTO chat(matchId,userId,name,text,at) VALUES(?,?,?,?,?) RETURNING *",
    )
    .get(room, user.userId, user.name, text, Date.now());
  broadcast(JSON.stringify({ type: "chat", ...message }));
  res.status(201).json(message);
});
app.post("/api/matches/demo/predictions", (req, res) => {
  const user = session(req);
  if (!user) return res.status(401).json({ error: "Sign in to predict." });
  const { innings, over, bucket, cycle } = req.body ?? {};
  if (
    ![1, 2].includes(innings) ||
    !Number.isInteger(over) ||
    over < 1 ||
    over > 20 ||
    !buckets.includes(bucket)
  )
    return res
      .status(400)
      .json({ error: "Invalid innings, over or run range." });
  // Serialize the lock check and insertion with deliveries from either process.
  db.exec("BEGIN IMMEDIATE");
  try {
    synchronize();
    const next = nextOver(current);
    if (
      innings !== next.innings ||
      over !== next.over ||
      (cycle !== undefined && cycle !== next.cycle)
    ) {
      db.exec("ROLLBACK");
      return res
        .status(409)
        .json({ error: "That over is closed. Check the next over." });
    }
    const result = db
      .prepare(
        "INSERT INTO predictions(cycle,innings,overNo,userId,bucket) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
      )
      .run(next.cycle, innings, over, user.userId, bucket);
    db.exec("COMMIT");
    if (!result.changes)
      return res
        .status(409)
        .json({ error: "You already predicted this over." });
    res.status(201).json({ ...next, bucket });
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
});
app.get("/api/matches/demo/leaderboard", (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const user = session(req);
  if (req.get("authorization") && !user)
    return res.status(401).json({ error: "Sign in again." });
  const leaderboard = db
    .prepare(
      `SELECT userId,name,sum(points) AS points, count(*) AS played,
    sum(points=10) AS exact FROM predictions JOIN users ON users.id=userId
    WHERE cycle=? AND settledSeq IS NOT NULL GROUP BY userId
    ORDER BY points DESC, exact DESC,userId ASC`,
    )
    .all(current.cycle);
  const mine = user
    ? db
        .prepare(
          `SELECT cycle, innings, overNo AS "over", bucket, runs, points
    FROM predictions WHERE userId=? ORDER BY cycle DESC,innings DESC,overNo DESC LIMIT 3`,
        )
        .all(user.userId)
    : [];
  res.json({ cycle: current.cycle, leaderboard, mine });
});
app.post("/api/matches/demo/simulate", (req, res) => {
  const user = session(req);
  if (!user) return res.status(401).json({ error: "Sign in first." });
  if (user.role !== "admin")
    return res.status(403).json({ error: "Admin only." });
  const outcome = req.body?.outcome;
  if (outcome !== undefined && !outcomes.includes(outcome))
    return res.status(400).json({ error: "Unknown outcome." });
  res.json(tick(outcome));
});
hub.on("connection", (socket, req) => {
  socket.on("error", () => socket.terminate());
  const query = new URL(req.url!, "http://localhost").searchParams;
  const since = cursor(query.get("since") ?? "0");
  synchronize();
  if (query.get("matchId") !== "demo" || since < 0 || since > current.seq)
    return socket.close(1008, "Invalid match or cursor");
  // Replay through the local high-water mark only. A peer may commit while we replay.
  for (const row of db
    .prepare("SELECT payload FROM balls WHERE seq>? AND seq<=? ORDER BY seq")
    .iterate(since, current.seq))
    socket.send(String(row.payload));
  if (query.get("commentary") === "1" && since > 0) {
    const recent = db
      .prepare(
        "SELECT payload FROM balls WHERE seq<=? ORDER BY seq DESC LIMIT 36",
      )
      .all(since);
    for (const row of recent) {
      const b = read(row);
      if (b.commentarySource === "ai")
        socket.send(
          JSON.stringify({
            type: "commentary",
            ballSeq: b.seq,
            commentary: b.commentary,
          }),
        );
    }
  }
  ready.add(socket);
});
app.use("/api", (_, res) =>
  res.status(404).json({ error: "Unknown endpoint" }),
);
app.use(express.static("dist"));
app.use(((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res
    .status(status)
    .json({ error: status >= 500 ? "Server error" : "Invalid request" });
}) as express.ErrorRequestHandler);
if (
  process.env.NODE_ENV === "test" &&
  process.env.DB_PATH === ":memory:" &&
  process.env.MANUAL_BALLS === "1"
) {
  tick("0");
} else if (process.env.HUB_ONLY !== "1") {
  if (!last) tick();
  setInterval(() => tick(), 2500);
} else if (!publish || !last)
  throw Error("Start the simulator with the same DB_PATH and REDIS_URL first.");
server.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || "127.0.0.1",
  () => {
    const addr = server.address();
    if (addr && typeof addr === "object")
      console.log("Krikbuzz listening on " + addr.port);
  },
);
