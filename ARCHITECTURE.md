# SuperOver architecture

The Node backend runs one looping match under the public ID `demo`. Each new match gets its own cycle and toss. The delivery sequence continues across innings, cycles and restarts. The browser route `/demo` is a separate fixture experience.

## Data flow

```mermaid
flowchart LR
  subgraph Domain["Cricket domain"]
    Config["Original match config"] --> Scorer["Pure scoring transition"]
    State["Current match state"] --> Scorer
    Weights["Caller-supplied weights and RNG"] --> Generator["Weighted proposal generator"]
    Generator --> Scorer
    Scorer --> Facts["Canonical credit, next state, and closure facts"]
    Credits["Stored credits for one cycle"] --> Replay["Replay and verify state"]
    Config --> Replay
  end

  subgraph Backend["Live backend"]
    Timer["Simulator · 2.7 s target"] --> Generator
    Facts --> Store["Store.commitBall"]
    Store --> DB["Supabase Postgres"]
    Store --> Files["Local JSON files"]
    DB --> Credits
    Files --> Credits
    Store --> History["HTTP history and WebSocket replay"]
    Store -->|After persistence and checkpoint checks| Hub["WebSocket hub"]
    History --> Hub
    History --> Live
    Hub --> Live
  end

  subgraph Web["Web match centre"]
    Fixtures["/demo · Deterministic fixtures"] --> Transport["MatchTransport"]
    Live["/ · HTTP and WebSocket client"] --> Transport
    Transport --> Connection["Connection controller"]
    Connection --> Reducer["Scoreboard reducer and applied cursor"]
    Reducer --> View["Scorecard and delivery feed"]
  end
```

The scorer validates a proposal against the current match. Accepted deliveries return a canonical credit, immutable next state, and any over, innings, or match closure facts. A credit keeps the original striker and bowler attribution even when the active participants change. Replay starts from the original match configuration and applies canonical credits, so a change in weights or randomness cannot rewrite history.

### From a delivery to a connected fan

1. The [simulator](packages/backend/src/simulator.ts) targets one delivery every 2.7 seconds, counting write time toward the interval. The next tick advances a completed innings or starts a new cycle. Wides and no-balls consume a sequence number but leave the legal-ball count unchanged.
2. The simulator waits for storage, updates its in-memory state and verifies replay at over, innings and match closures. Coincident closures share one check. A mismatch halts scoring. A crash after commit can interrupt broadcast, but the committed delivery remains available for replay.
3. The [history reader](packages/backend/src/store.ts) captures the current highest sequence once. It reads every delivery after `since` through that sequence in batches of up to 512, rejecting gaps. The fixed endpoint lets a long replay finish while the simulator continues.
4. The [WebSocket hub](packages/backend/src/wsHub.ts) registers the socket before reading history. It queues live deliveries during replay, then drains only frames above the last sequence sent. A ball committed during the handoff can appear in both sources, so the hub checks the sequence before sending it again.
5. The [live route](packages/web/src/live-transport.ts) loads `GET /api/matches/:id/balls?since=0`, derives the current innings score and opens `/ws?matchId=...&since=...` with the last applied sequence. On reconnect it keeps the confirmed score and sends that cursor again. The [reducer](packages/web/src/reducer.ts) ignores duplicates and buffers gaps until the next contiguous frame arrives.

### Browser behavior

The lazy-loaded `/demo` route runs on deterministic fixtures. Both routes share the match-centre layout. At 900 px and above, predictions appear in a sticky sidebar. At smaller widths, they appear in a tab. Redline tokens support dark and light themes.

The demo surface owns the fixture controls and passes only the selected previews and scripted outcomes to the shared panels. Demo predictions arm a target on the first click and submit the selected bucket on confirmation. The fixture response either displays the recorded bucket or locks the window with an over-started alert. The flow has no live prediction endpoint or countdown.

BallFeed shows three decorative skeleton rows and a short loading message during the first snapshot request. Empty and retryable error states have their own presentations, and reconnect keeps the last confirmed feed visible.

The live route suppresses scripted commentary. Fan interactions and Ask the Match use local UI or fixtures. Ball frames carry the innings number but lack a chase target. Web tests exercise fixtures and mocked transport.

The HTTP snapshot starts at the latest opening marker (`0.1` for a legal delivery or `0.0` for a wide or no-ball). The live reducer resets totals when the innings number changes. Its marker check misses both labels when consecutive cycles share innings number 1. In a synthetic check, a new match opening with four runs after three runs in the previous cycle showed seven live and four after a fresh snapshot.

## Data model

| Type | Owned by | Contents |
| --- | --- | --- |
| `MatchConfig`, `MatchState` | Cricket domain | Initial teams and toss, active innings and score, batter stats, completed innings, result, and last credit. |
| `CreditedDelivery`, closure facts | Cricket domain | Match, innings, pre-delivery attribution, legal-ball status, run deltas, dismissal and chase facts, plus an optional sequence supplied by a caller. |
| `BallFrame` | Backend and web transport | `type: "ball"`, `seq`, `inningsNumber`, delivery type, run and wicket deltas, label and an optional first-of-over label. A wicket counts as a legal delivery. |
| `MatchSnapshot` | Web transport | Current innings totals, last sequence and up to 20 recent rows derived from HTTP history. |
| `ScoreboardState` | Web reducer | Display totals, connection status, last applied cursor, recent rows, and frames waiting for missing sequences. |

### Postgres V2

The [Postgres store](packages/backend/src/postgresStore.ts) uses five tables for the live feed.

| Table | Role |
| --- | --- |
| `seq_counters` | One row per public match ID. `last_seq` is the highest committed delivery sequence. |
| `simulator_leases` | One holder and expiry per match ID. The writer renews its three-second lease on each commit. |
| `match_cycles` | Cycle number, initial configuration including toss, result and end time. The first ball of the next cycle closes the previous row. |
| `deliveries` | Keyed by `(match_id, seq)` and linked to a cycle. Stores attribution, scoring deltas, legality, dismissal, innings, over and opening marker. |
| `over_summaries` | One closure per cycle, innings and over number. Records runs, legal balls, wickets, extras and closure kind, including an over cut short by the innings ending. |

**Commit.** A guarded update locks the sequence counter and increments it only if the stored value matches the writer's last sequence. The transaction then checks the lease, handles rollover and writes the ball, any over summary and any match result. A stale counter or competing lease rolls back the transaction. If the commit response is lost, the store reloads history and checks the sequence, cycle and credit before accepting the write.

**Restart.** The store checks that the counter matches the highest delivery, verifies the active cycle's contiguous history and checks its boundary with the previous cycle. It replays the saved configuration and credits and compares the result with the stored result. The [domain adapter](packages/backend/src/domain.ts) numbers credits from one within the cycle for replay while preserving the public sequence. The simulator draws fresh outcomes only for future deliveries.

**Rolling restart.** A replacement process follows committed deliveries and forwards them to its sockets while the previous writer holds the lease. It can take over after release or expiry once the next tick is due. After downtime the simulator resumes at the next delivery without generating a backlog.

## Trade-offs and integration boundaries

- **Storage and recovery.** The local JSON store flushes `balls.ndjson` before replacing `state.json` and can replay an active cycle whose log is ahead of the snapshot. Postgres keeps the active score in memory and reconstructs it from committed history. This avoids a full score write per ball at the cost of replay on startup.
- **History growth.** Postgres caches the active cycle and reads older deliveries in batches. A cold browser visit still downloads the full history. Long-running matches increase storage, transfer and initial parsing costs even though the feed displays only 20 rows.
- **Fan-out.** One process sends each serialized frame to every matching socket. Work grows with the number of connections. Large reconnect bursts add history reads and per-socket queues. The lease coordinates writers. The hub has no shared pub/sub or explicit slow-reader eviction policy.
- **Hosting.** Render Free can sleep during idle periods. A simulator timer alone cannot guarantee continuous delivery. The deployment still needs a viewer-free cadence check and a public 50-client test.
- **Configuration supplied by the caller.** The generator validates the calibrated table in root `data/` and can be tested with a seeded RNG. The experiment in the verification report uses a fixed test table.
- **Fixture and live-client reuse.** Both browser modes exercise the same reducer and connection interface. This supports offline work and deterministic tests while leaving real-server behavior to integration verification. The browser currently formats run rate independently and still rounds and pads it. The domain formatter truncates and removes padding.

See the [domain contract](packages/cricket-domain/CONTRACT.md) for supported outcomes and terminal rules, and the [verification report](packages/cricket-domain/VERIFICATION_REPORT.md) for executable evidence and limitations.
