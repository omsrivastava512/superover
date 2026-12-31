# SuperOver architecture

The Node backend runs one looping match under the public ID `demo`. Each new match gets its own cycle and toss. The delivery sequence continues across innings, cycles and restarts. The browser route `/demo` is a separate fixture experience.

## Data flow

```mermaid
---
config:
  flowchart:
    nodeSpacing: 26
    rankSpacing: 29
    curve: linear
    padding: 11
---
flowchart TD
    S["Simulator · 2.7 s target"] --> D["Generate and score a delivery"]
    D --> P[("Commit to Postgres or local JSON")]
    P --> H["HTTP snapshot"]
    P --> W["WebSocket replay and live feed"]
    H --> L["Live match"]
    W --> L
    L --> R["Scoreboard reducer"]
    F["Demo fixtures"] --> R
    R --> V["Scorecard and delivery feed"]
    classDef source fill:#182a3a,stroke:#5893c4,color:#e3f2ff
    classDef storage fill:#163632,stroke:#52b9a0,color:#dcfff4
    classDef view fill:#1e293b,stroke:#8ca5c4,color:#f3f6ff
    class S,D source
    class P storage
    class H,W,L,F,R,V view
```

<details>
<summary>Detailed data flow and authentication</summary>

Blue outlines show the cricket domain, teal the backend, purple authentication and gray the web client.

```mermaid
---
config:
  flowchart:
    nodeSpacing: 26
    rankSpacing: 40
    curve: basis
    padding: 8
    wrappingWidth: 225
---
flowchart TD
Timer["Simulator · 2.7 s target"] --> Generator["Weighted proposal<br/>generator"]
Weights["Caller-supplied<br/>weights and RNG"] --> Generator
Generator --> Scorer["Pure scoring transition"]
State["Current match state"] --> Scorer
Config["Original match config"] --> Scorer
Scorer --> Facts["Canonical credit,<br/>next state and<br/>closure facts"]
Facts --> Store["Store.commitBall"]
Store --> DB[("Supabase Postgres")]
Store --> Files["Local JSON files"]
DB --> Credits["Stored credits<br/>for one cycle"]
Files --> Credits
Credits --> Replay["Replay and verify state"]
Config --> Replay
Store --> History["HTTP history and<br/>WebSocket replay"]
Store -->|After persistence and checkpoint checks| Hub["WebSocket hub"]
History --> Hub
History --> Live["/ · HTTP and<br/>WebSocket client"]
Hub --> Live
Live --> Transport["MatchTransport"]
Fixtures["/demo · Deterministic<br/>fixtures"] --> Transport
Transport --> Connection["Connection controller"]
Connection --> Reducer["Scoreboard reducer<br/>and applied cursor"]
Reducer --> View["Scorecard and<br/>delivery feed"]
Routes["index.ts<br/>createAuthHandler"] --> Provider["provider.ts"]
Provider -->|"/auth/v1/signup, /token, /user"| SupaAuth["Supabase Auth"]
Routes --> Profiles["profiles.ts"]
Profiles -->|"auth.sessions, auth.users"| DB
Profiles -->|"public.users"| DB
Guards["requireAuth /<br/>requireAdmin"] --> Provider
Guards --> Profiles
classDef domain fill:#101c29,stroke:#69b2ff,color:#e3f2ff
classDef auth fill:#211b30,stroke:#c3a3ff,color:#f1e5ff
classDef backend fill:#102524,stroke:#53bba6,color:#dcfff4
classDef web fill:#1b2330,stroke:#9baec6,color:#f3f6ff
class Config,State,Generator,Weights,Scorer,Facts,Credits,Replay domain
class Routes,Profiles,Provider,Guards,SupaAuth auth
class Timer,Store,DB,Files,History,Hub backend
class Fixtures,Live,Transport,Connection,Reducer,View web
```

</details>

The scorer validates a proposal against the current match. Accepted deliveries return a canonical credit, immutable next state, and any over, innings, or match closure facts. A credit keeps the original striker and bowler attribution even when the active participants change. Replay starts from the original match configuration and applies canonical credits, so a change in weights or randomness cannot rewrite history.

### Simulator tick

The [simulator](packages/backend/src/simulator.ts) recovers the active cycle or starts a new one. It targets one delivery every 2.7 seconds, counting processing time toward the interval. Wides and no-balls consume a sequence number but leave the legal-ball count unchanged.

```mermaid
flowchart TD
    Tick["Scheduled tick"] --> Sync{"Sync needed?"}
    Sync -->|Yes| CatchUp["Sync and catch up"]
    CatchUp --> Ready{"Writer ready?"}
    Ready -->|No| Retry["Retry in 200 ms"]
    Ready -->|Yes| Phase
    Sync -->|No| Phase{"Previous ball"}
    Phase -->|Match ended| Match["Start a new cycle"]
    Phase -->|Innings 1 ended| Innings["Advance to the chase"]
    Phase -->|Neither| Score
    Match --> Score
    Innings --> Score
    Score["Propose, score and format the delivery"] --> Commit["Commit delivery and cycle state"]
    Commit -->|Writer conflict| Retry
    Commit -->|Success| Update["Update active cycle"]
    Update --> Closed{"Closure?"}
    Closed -->|No| Notify
    Closed -->|Yes| Verify{"Replay matches?"}
    Verify -->|No| Halt["Halt scoring"]
    Verify -->|Yes| Notify["Notify the hub and schedule the next tick"]
```

Stores that support writer synchronization check the lease before scoring. If another writer advanced the sequence, the simulator refreshes its cycle and forwards missed deliveries even when it must wait for the lease. A writer conflict or unavailable lease triggers a retry. Other tick errors halt the simulator. The simulator verifies replay only when an over, innings or match closes. Coincident closures share one check. A crash after commit can interrupt broadcast, but the committed delivery remains available for replay.

### WebSocket replay and live handoff

The [hub](packages/backend/src/wsHub.ts) registers the socket before the [history reader](packages/backend/src/store.ts) captures the highest committed sequence. The reader sends deliveries after `since` through that fixed endpoint in batches of up to 512 and rejects gaps. The hub queues live frames during replay, then sends only those above the last sequence sent.

In this example the browser last applied ball 40. Ball 42 arrives after registration but before the history read, so it appears in both sources.

```mermaid
sequenceDiagram
    participant Browser
    participant Hub
    participant Store
    participant Simulator
    Browser->>Hub: Reconnect with since=40
    Hub->>Hub: Register socket and queue live frames
    Simulator->>Hub: Committed ball 42
    Hub->>Hub: Queue 42
    Hub->>Store: Read history after 40
    Store-->>Hub: Capture upper bound 42
    Simulator->>Hub: Committed ball 43
    Hub->>Hub: Queue 43
    Store-->>Hub: Return balls 41 and 42
    Hub-->>Browser: Replay 41 and 42
    Hub->>Hub: Skip queued 42, already sent
    Hub-->>Browser: Send queued 43
    Hub->>Hub: Switch to live delivery
    Simulator->>Hub: Committed ball 44
    Hub-->>Browser: Send 44 directly
```

### Browser behavior

The [live route](packages/web/src/live-transport.ts) loads `GET /api/matches/:id/balls?cycle=current` and derives the score from the active cycle. It opens `/ws?matchId=...&since=...` with the last applied sequence. On reconnect it keeps the confirmed score and sends that cursor again. The [reducer](packages/web/src/reducer.ts) ignores duplicates and buffers gaps until the next contiguous frame arrives.

The **Live** and **Demo** links switch between two dark-themed views. The lazy-loaded `/demo` route runs on deterministic fixtures. Both routes share the match-centre layout. At 900 px and above, predictions appear in a sticky sidebar. At smaller widths, they appear in a tab.

The demo surface owns the fixture controls and passes only the selected previews and scripted outcomes to the shared panels. Demo predictions arm a target on the first click and submit the selected bucket on confirmation. The fixture response either displays the recorded bucket or locks the window with an over-started alert. The flow has no live prediction endpoint or countdown.

BallFeed shows three decorative skeleton rows and a short loading message during the first snapshot request. Empty and retryable error states have their own presentations, and reconnect keeps the last confirmed feed visible.

The live route shows the current over and innings history and animates new deliveries. It suppresses scripted commentary. Live predictions are unavailable. Chat and Ask the Match use local UI or fixtures. Web tests exercise fixtures and mocked transport.

Ball frames carry the innings number without a chase target. When the browser has the complete first innings, it adds one to that total to derive the target and uses the remaining runs and legal balls to calculate the required rate. The reducer resets innings totals when the innings number changes or an opening marker arrives (`0.1` for a legal delivery or `0.0` for a wide or no-ball). This also handles consecutive cycles that start in innings 1. The global delivery cursor continues across the reset.

### Applying a delivery in the browser

The [scoreboard reducer](packages/web/src/reducer.ts) requires a loaded snapshot and a valid frame. It applies only consecutive frames. A gap leaves the score and cursor in place until the missing delivery arrives. On the transition to innings 2, the reducer retains the first innings and derives the target if it has the opening delivery. A new cycle clears the previous innings and target.

```mermaid
flowchart TD
    Receive["BALL_RECEIVED"] --> Valid{"Valid frame?"}
    Valid -->|No| Ignore["Return unchanged state"]
    Valid -->|Yes| Seq{"Sequence"}
    Seq -->|Already applied| Ignore
    Seq -->|Gap| Buffer["Buffer once and return"]
    Seq -->|Next| Check["Detect innings boundary and check wickets"]
    Check -->|Over 10 wickets| Stop["Keep only valid changes"]
    Check -->|Valid| Boundary{"New innings?"}
    Boundary -->|Yes| Reset["Update history and target, then reset totals"]
    Boundary -->|No| Apply
    Reset --> Apply["Update innings, runs, wickets and legal balls"]
    Apply --> Save["Append delivery, advance cursor and remove pending copy"]
    Save --> Pending{"Next buffered?"}
    Pending -->|Yes| Check
    Pending -->|No| Return["Return updated state"]
    Stop --> Return
```

The reducer keeps the current innings in `chatBalls` and limits the recent feed in `balls` to the latest 20 deliveries. A frame without an innings number that would take the wicket count above ten is rejected before buffering.

### Authentication boundary

The backend handles signup and login itself and delegates account storage and token issuance to Supabase Auth. `createAuthHandler` in [auth/index.ts](packages/backend/src/auth/index.ts) runs before the public feed routes and owns `POST /api/auth/signup` and `POST /api/auth/login`. [auth/input.ts](packages/backend/src/auth/input.ts) reads the JSON body, enforces the 16 KiB limit, validates fields and applies per-process 15-minute rate limits. [auth/provider.ts](packages/backend/src/auth/provider.ts) calls Supabase `/auth/v1/signup`, `/auth/v1/token?grant_type=password` and `/auth/v1/user` with a five-second timeout and maps provider errors to backend statuses. [auth/profiles.ts](packages/backend/src/auth/profiles.ts) reads and writes `auth.sessions`, `auth.users` and `public.users` through the Postgres store's separate reader pool. Auth is wired only when `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are set and the Postgres store is active; otherwise auth routes return 503 and public reads continue.

`createBackendServer` passes the provider and profile adapter to `createHttpHandler`, which also adds `FRONTEND_ORIGIN` to the allowed CORS origins and permits the `Authorization` header. Signup and login return only `{ token, user }` with `id`, `email`, `name` and `role`, and set `Cache-Control: no-store`. No refresh token is returned. A missing profile is inserted from verified account data with `ON CONFLICT (id) DO NOTHING`; a failed write returns 503 without a token, and login can repair it later.

**Request checks.** `requireAuth` and `requireAdmin` are exported from the same module for protected routes and are not yet called by any route. For a bearer token, `requireAuth` first checks the JWT shape and the payload `session_id` UUID and `exp` locally. It then verifies the token with `/auth/v1/user` and requires an active matching session: `auth.sessions.id` equals the token session ID, the session belongs to the verified user, and `not_after` is null or in the future. A missing or expired session returns 401. The resolved user is `{ userId, email, name, role }`.

**Roles.** A user is admin only when both the provider response `app_metadata.role` and current `auth.users.raw_app_meta_data.role` are exactly `admin`. The role mirror in `public.users.role` is profile data and never grants authorization. Signup returns a token only for a fan account. `requireAdmin` calls `requireAuth` and returns 403 for a non-admin. The M1 implementation applies the owner's I01 override: admins inherit fan capabilities, while simulation stays admin-only. Failures return `{ error }` with 400, 401, 403, 409, 413, 429 or 503, and the guards send the response themselves so callers stop on a null result.

The [live auth form](packages/web/src/components/AuthView.tsx) calls the backend for signup and login. Demo uses browser fixtures. See [the M1 authentication note](packages/backend/AUTH.md) for the schema findings, rate limits and downstream guard usage.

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
- **Authentication.** Access tokens are short-lived Supabase sessions with no refresh token issued by the backend, so clients log in again after expiry. Rate limits live in process memory and reset on restart. Every guarded request calls Supabase and the session table, which trades latency for immediate role changes and revocation. The live signup, role-change and revocation paths still need a live check against a synthetic account.
- **Configuration supplied by the caller.** The generator validates the calibrated table in root `data/` and can be tested with a seeded RNG. The experiment in the verification report uses a fixed test table.
- **Fixture and live-client reuse.** Both browser modes exercise the same reducer and connection interface. This supports offline work and deterministic tests while leaving real-server behavior to integration verification. The browser and domain format run rate independently. Both truncate to at most two decimal places and omit trailing zeros.

See the [domain contract](packages/cricket-domain/CONTRACT.md) for supported outcomes and terminal rules, and the [verification report](packages/cricket-domain/VERIFICATION_REPORT.md) for executable evidence and limitations.
