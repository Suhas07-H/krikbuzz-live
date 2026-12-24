# Day 1 · Explain one delivery

Open the app in two tabs. Watch the score change together. Then follow one delivery through game.ts → server.ts → src/main.tsx.

## Try these questions aloud first

1. Why have both seq and legal? At 4.5 overs, a wide adds one run and increments seq. The display stays at 4.5. The next legal ball changes it to 5.0. Using overs as an event ID could lose the wide.
2. How does a fan catch up? If 105 was the last processed event, the client requests since=105. The server sends 106 onward in order before subscribing the socket to live broadcasts. Explain why adding an await in the wrong place could create a gap.
3. Can I become an admin by sending role=admin? Signup always inserts fan. The simulation endpoint looks up the session and role server-side. A missing or expired session gets 401. A fan gets 403.
4. What happens if the app restarts? The latest stored snapshot restores the score and sequence. The timer resumes. No deliveries are generated while the process is offline.
5. What did AI help with? Describe the code generation and tests accurately. Reproduce the signup/logout bug from the development notes in your own words and explain how resetting the form mode fixed it.

## Hands-on

Run npm.cmd test and find the forged role in test/app.test.ts. Next, trace an over of 1, Wd, 0, 4, 0, 2, 1 on paper. Starting at zero, expect 7 events, 6 legal balls, 9 runs and a run rate of 9.00. Explain why 4.5 overs represents 29 legal balls.

## Predict the over

1. Two tabs pick different ranges simultaneously. What stops both scoring? Trace the primary key and INSERT ON CONFLICT in server.ts. One insert succeeds and the other gets HTTP 409.
2. Why lock on a wide? The fan has already seen an outcome. The over number advances at the first delivery even though the legal ball counter stays unchanged.
3. Why commit scores before broadcasting? A browser may request the leaderboard as soon as it sees ball six. It should read the settled scores even if the process restarts.
4. Predict the result of Wd, Nb, 4, 0, 0, 0, 0, 0. Six legal balls plus two extras produce six runs. The three ranges earn 3, 10 and 3 points respectively. Find this example in test/predictions.test.ts.

## Fan chat

1. Why reserve a rate-limit slot before waiting for AI? Simultaneous requests could otherwise pass the same limit check while the first five are still pending.
2. Can a rejected post appear briefly? The server waits for approval before saving or broadcasting. A refusal returns 422. A model failure returns 503. The UI keeps the draft.
3. Why use two different IDs? Balls use seq for gap-free replay. Chat uses its own message ID to merge the recent history, POST response and WebSocket events without duplicates.
4. How do you know the model works? Explain the separate stub tests and the real two-browser test. A few examples do not establish accuracy across languages.

## AI commentary and questions

1. How does a slow model affect the scoreboard? Follow tick in server.ts. The server commits and broadcasts a ball first. A later commentary event updates the matching row by ballSeq. It never becomes a second delivery.
2. Can the model invent a top score? Read calculate and choose in match-ai.ts. The server counts runs off the bat, excludes extras, handles ties and limits the model to verified answer variants. An injected answer of 999 runs is rejected in test/ai.test.ts.
3. Why show the sequence with an answer? A fan can ask at 0/0 and see a six before the response arrives. The answer describes the original snapshot.
4. Explain a limitation. The English question patterns cover a fixed list of stats. A valid but unfamiliar paraphrase may be refused. A slow or offline model leaves deterministic commentary visible.

## Match replay and accessibility

1. Open Replay and use Home, then ArrowRight. Why does the score change without sending another request? The browser holds a snapshot of this match and moves an index through it.
2. Wait for two live balls, then press Escape. The replay dialog closes and the live score has already advanced. Explain why the replay index and the socket sequence must stay independent.
3. Demo the empty wickets filter, keyboard navigation, theme switch and optional screen-reader score announcements. Explain why score announcements are opt-in during a fast simulation.

## Redis, summaries and offline behavior

1. Why keep SQLite when using Redis? Pub/Sub signals that a delivery exists. SQLite keeps the ordered history even when a hub is disconnected. Only one instance drives the timer.
2. What happens if the model is slow at the innings break? The scorebook recap is already saved. The next ball can arrive before the enhanced recap.
3. Disconnect the browser and reload. Show the timestamp and saved batting card. Reconnect and watch it resume. Explain the difference between the cached app shell and local delivery snapshots.
4. How do alerts avoid duplication? Only the server writing the wicket sends push requests. Peers relay scores. Each notification uses a delivery-specific tag.
5. Voice input produces an editable transcript. It uses the same question endpoint and validation as manual input.
