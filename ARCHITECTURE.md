# Local architecture

```text
React ── HTTP ──> Express ──> SQLite users, sessions, balls, predictions
  ↑                   ↑
  └── WebSocket ── broadcast after insert
                      ↑
             deliver(previous, outcome)
                      ↑
              timer or admin POST
```

One Node process owns the demo. Every 2.5 seconds the timer requests a new outcome. game.ts calculates the next immutable snapshot. server.ts inserts it before broadcasting. The last row restores the match on restart. Each ball stores the batter, bowler, outcome, innings, cycle, total, legal count and batting statistics. A snapshot per ball simplifies replay but increases disk use.

- users has a unique normalized email, salt, scrypt hash and server-controlled role.
- sessions maps a digest of a random bearer token to a user and 24-hour expiry. Logout deletes it. The browser stores the token in sessionStorage, so preventing script injection matters.
- balls uses seq as its integer primary key across all innings and match cycles. Only demo is supported.

## Replay

GET /api/matches gives the current sequence. The UI initially requests a short tail. On reconnect /ws?matchId=demo&since=N receives stored rows above N in ascending order up to the local sequence. The server adds the socket to live delivery immediately after synchronous replay. The client discards duplicates and reconnects on gaps.

## Two WebSocket hubs

One process runs the simulator timer. Both processes share a local SQLite database in WAL mode and a Redis channel. Writes acquire a transaction before reading the latest delivery. After commit, the writer broadcasts locally and publishes to Redis. Each process ignores its own sender ID. A remote ball event triggers ordered catch-up from SQLite, preventing duplicates and closing sequence gaps. A five-second reconciliation timer repairs missed ball notifications. During Redis outages delivery can therefore exceed one second. Chat, commentary and recap events relay directly. Clients reload history when reconnecting. There is no automatic simulator failover.

## Predictions

The server checks the next eligible over against the latest delivery, including extras. One SQLite primary key per cycle, innings, over and user prevents duplicate submissions. The single simulator writes the last delivery and settles all pending picks in one transaction. The WebSocket broadcast follows commit. Clients refresh standings on over boundaries and reconnect. This keeps private picks out of the shared stream. At higher traffic, cache the public standings separately to avoid simultaneous aggregation requests.

## Fan chat

The server authenticates and validates the post, reserves a slot in the account’s rolling ten-second window and awaits Ollama without holding a database transaction. It accepts only an explicit ALLOW verdict and also checks a short list of obvious insults. It rechecks the session before inserting the post into SQLite. Approved messages receive database IDs in moderation completion order. The existing WebSocket carries chat events separately from sequenced deliveries. Clients merge recent history with live messages by ID on reconnect so chat cannot advance the ball cursor.

The room follows the persistent demo match ID across simulator cycles. SQLite transactions reserve chat attempts across both instances. Auth and question rate limits remain per process. The local CPU model prioritizes compatibility over throughput.

## AI commentary and answers

Each new delivery includes a factual line before it is inserted. Only after broadcast does a single background worker ask Ollama to compose a clause and ending from that delivery’s allowed phrases. It validates both fields, replaces the payload at the original sequence and sends a commentary event keyed by ballSeq. The client patches that row without moving the delivery cursor. Reconnecting clients requesting commentary=1 also receive available updates for the previous 36 deliveries. A 12-item waiting queue drops the oldest pending work on overload. Timeouts, restarts and dropped jobs leave a score-based line.

Ask reads committed snapshots newest first up to the current cycle boundary and freezes the result before awaiting inference. The supported question patterns determine the statistic. TypeScript computes numbers from the snapshot and supplies verified answer variants. Ollama can select a variant but cannot add an unverified number. Invalid model responses fall back to the computed answer. Unknown scopes receive a refusal. No model-generated SQL is executed.

## Recaps, offline mode and alerts

The final delivery and recap are written together. The model can select an opening and order three verified facts about batting, overs and boundaries. A later event replaces the initial recap by final sequence. Each browser stores public delivery snapshots locally. The versioned service worker cache is restricted to the shell and build assets. API responses, tokens and chat are excluded. The browser converts voice to text before the existing question flow.

Only the writer of a wicket queues an alert. Web Push requests use a persistent VAPID identity. Subscriptions are limited to supported browser push hosts. Expired endpoints returning 404 or 410 are removed. The demo sends in small batches without a durable job queue.

## Scaling risks

Match replay uses GET /api/matches/demo/timeline to read a chronological snapshot of the current cycle, including both innings when available. It shares the database query with Ask. The replay slider holds its own index and never writes to the WebSocket cursor. One full T20 match is small enough for an on-demand snapshot here. Larger archives would benefit from pagination and cached over summaries.

Long replays can block the event loop. Slow sockets can grow send queues. Before public scale, bound queues, batch replay with a live-event buffer, check heartbeats, use shared persistent storage and coordinate a single simulator writer. Multiple instances need cross-instance delivery and shared rate limits. Redis Pub/Sub alone cannot recover missed balls. The local 50-client test does not measure public internet latency.
