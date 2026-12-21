# Local architecture

```text
React ── HTTP ──> Express ──> SQLite users, sessions, balls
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

GET /api/matches gives the current sequence. The UI initially requests a short tail. On reconnect /ws?matchId=demo&since=N receives stored rows above N in ascending order. The server adds the socket to live delivery immediately after the synchronous replay loop. The client discards duplicates and reconnects on gaps. This relies on synchronous single-process execution.

## Scaling risks

Long replays can block the event loop. Slow sockets can grow send queues. Before public scale, bound queues, batch replay with a live-event buffer, check heartbeats, use shared persistent storage and coordinate a single simulator writer. Multiple instances need cross-instance delivery and shared rate limits. Redis Pub/Sub alone cannot recover missed balls. The local 50-client test does not measure public internet latency.
