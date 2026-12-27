# SuperOver architecture

The Node backend connects the cricket domain to durable storage and the SuperOver web app.

## Data flow

```mermaid
flowchart LR
  subgraph Domain["Cricket domain"]
    Config["Original match config"] --> Scorer["Pure scoring transition"]
    State["Current match state"] --> Scorer
    Weights["Caller-supplied weights and RNG"] --> Generator["Weighted proposal generator"]
    Generator --> Scorer
    Scorer --> Facts["Canonical credit, next state, and closure facts"]
    Facts --> Replay["Replay credits and compare state"]
    Config --> Replay
  end

  subgraph Backend["Live backend"]
    Timer["Simulator · 2.7 s target"] --> Generator
    Facts --> Store["Store · one transaction per ball"]
    Store --> DB["Supabase Postgres"]
    DB --> Feed["HTTP history and WebSocket replay"]
    Store -->|After commit| Feed
    Feed --> Live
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

The live route at `/` fetches `GET /api/matches/:id/balls?since=0` to derive a snapshot, then subscribes to `/ws?matchId=...&since=...` with the last applied cursor. It defaults to match `demo` at `http://localhost:5198`. The reducer ignores stale or duplicate frames and buffers gaps before advancing the cursor. Reconnect keeps the last confirmed score.

The lazy-loaded `/demo` route runs on deterministic fixtures. Both routes share the match-centre layout. At 900 px and above, predictions appear in a sticky sidebar. At smaller widths, they appear in a tab. Redline tokens support dark and light themes.

The demo surface owns the fixture controls and passes only the selected previews and scripted outcomes to the shared panels. Demo predictions arm a target on the first click and submit the selected bucket on confirmation. The fixture response either displays the recorded bucket or locks the window with an over-started alert. The flow has no live prediction endpoint or countdown.

BallFeed shows three decorative skeleton rows and a short loading message during the first snapshot request. Empty and retryable error states have their own presentations, and reconnect keeps the last confirmed feed visible.

Live scoring requires a compatible backend. The live route suppresses scripted commentary. Fan interactions and Ask the Match still use local UI or fixtures. The ball response lacks innings and chase metadata, so the client defaults to innings 1 and leaves chase figures unavailable. Web tests exercise fixtures and mocked transport.

## Data model

| Type | Owned by | Contents |
| --- | --- | --- |
| `MatchConfig`, `MatchState` | Cricket domain | Initial teams and toss, active innings and score, batter stats, completed innings, result, and last credit. |
| `CreditedDelivery`, closure facts | Cricket domain | Match, innings, pre-delivery attribution, legal-ball status, run deltas, dismissal and chase facts, plus an optional sequence supplied by a caller. |
| `MatchSnapshot`, `BallFrame` | Web transport | Client-facing totals, delivery rows and sequence numbers. These are separate wire shapes from domain credits. |
| `ScoreboardState` | Web reducer | Display totals, connection status, last applied cursor, recent rows, and frames waiting for missing sequences. |

The [Postgres Store](packages/backend/src/postgresStore.ts) updates `seq_counters` first, checks the simulator lease, then records the delivery, cycle and any over closure or match result in one transaction. The delivery key is `(match_id, seq)`. A new cycle starts with the next global sequence. The original match configuration and credited deliveries are the durable scoring state. The simulator holds the current score in memory and reconstructs it on restart after checking the sequence and result. The client keeps the last applied sequence and receives the missing suffix before queued live frames.

## Trade-offs and integration boundaries

- **Pure scoring and replay.** Keeping RNG, clocks, storage, and delivery scheduling outside the scorer makes scoring deterministic and testable. The database path caches the active cycle and reads older history in bounded batches. Local development can use the JSON store.
- **Hosting.** A single Render Free process can sleep after 15 minutes without incoming traffic. An external health check is needed during quiet periods. During a rolling restart the replacement follows committed deliveries until the previous writer releases its lease. After an interruption the simulator resumes from the committed score without inventing missed balls. Retained history consumes database capacity.
- **Two sequence contracts.** Domain replay accepts strictly increasing sequences with gaps when sequences are present. The web reducer expects contiguous stream frames between applied cursors. The backend adapter must supply a client-facing stream consistent with that expectation.
- **Configuration supplied by the caller.** The generator validates the calibrated table in root `data/` and can be tested with a seeded RNG. The experiment in the verification report uses a fixed test table.
- **Fixture and live-client reuse.** Both browser modes exercise the same reducer and connection interface. This supports offline work and deterministic tests while leaving real-server behavior to integration verification. The browser currently formats run rate independently and still rounds and pads it. The domain formatter truncates and removes padding.

See the [domain contract](packages/cricket-domain/CONTRACT.md) for supported outcomes and terminal rules, and the [verification report](packages/cricket-domain/VERIFICATION_REPORT.md) for executable evidence and limitations.
