# Krikbuzz Live — Exhaustive-candidate invariant catalogue

**Private verification reference · 23 December 2026 IST · subordinate to the decision registry**

## Evidence and limits

This catalogue is a **comprehensive candidate inventory**, not a claim of mathematically exhaustive coverage. Finite test generators cannot prove all concurrent schedules or model behavior. It was constructed from the saved participant brief (21 Dec), the saved decision registry (22 Dec), its cricket edge-case matrix K01–K35, and external research on property/state-machine testing and cricket laws. The original inventory was derived from an earlier registry snapshot. It has now been imported into the private decision PR as a candidate verification reference; [the current decision registry](ROUND_2_DECISION_REGISTRY.md) and organizer brief take precedence over any earlier authority labels, scope classifications or suggested expectations here. Do not use a candidate as an approved assertion when the registry conflicts or leaves a policy open. G6A-1–G6A-4 (S12, S13, S14, T16) are now resolved at policy level: supported proposals versus canonical credited records, preserved terminal snapshots and closure facts, five-season blended calibration methodology, and sequential-default contract-first TypeScript/Node.js/Vitest verification. Exact record/event interfaces, sampler boundary convention, numeric weights and integration mechanics remain next-phase specification work. This file is not a claim that tests were run.

**Priority semantics:** `M` = organizer-mandated; `A` = already approved in saved decisions or previously supplied Batch 6 instructions; `C` = discussed/approved later but not verified against current PR; `U` = unresolved/conditional and **must not become a failing CI assertion** until approved. **Kinds:** contract, example, property, model, race, fault, integration, load, live, eventual, adversarial, accessibility, browser, process, inspection.

**Universal test rule:** test every property against an *independent oracle*, not the same production helper; use explicit known examples plus generated valid event histories, invalid events and adversarial interleavings. Shrink failures to shortest useful counterexample. Do not infer full official Laws-of-Cricket support: the approved demo intentionally supports a limited subset.

## Core generators, combinatorics and independent oracles

- **Delivery generator:** legal `{0,1,2,3,4,6}` × striker × over position 0..5 × wicket `{none,bowled,caught,lbw}` when compatible; illegal `{wide,no-ball,no-ball+bat(0,1,2,3,4,6)}` × physical completed runs where legal; reject mutually inconsistent fields. Include excluded bye/leg-bye and combined wide/no-ball cases as baseline rejection tests; successful scorer fixtures for them are conditional on later Option B approval (S11).
- **State boundaries:** 0/1/5/6/29/30 legal balls; 0/1/9/10 wickets; total 0/5/6/10/11; chase needs 0/1/more runs; over transitions; innings transitions; complete-game loops; expiry and retry boundaries.
- **Protocol dimensions:** guest/fan/admin × absent/valid/expired/forged token × allowed/forbidden route × valid/invalid match × malformed/valid cursor × old/current/future cycle; contract responses and no-side-effect checks.
- **Prediction:** 3 buckets × (exact, adjacent, far) × (pre-start, concurrent first delivery, post-lock) × (first over, regular, partial final, fully completed final) × (first submission, identical retry, conflicting retry) × (single fan, concurrent fans). Do **not** assume adjacency payout or stale-cycle resolution until approved.
- **Socket:** 0/1/50 clients × zero/head/mid/future cursor × live publish before/during/after replay × drop/duplicate/reorder frames × restart/no restart × game transition × viewer idle/active. For timing record each `(seq, commitTime, receiptTime, clientId)` and ensure independent clocks or calibrated measurement.
- **Chat:** sliding time positions 0, epsilon, 10s-epsilon, 10s, 10s+epsilon × 1..7 posts × tabs/parallel users × clean/abusive/ambiguous/model timeout. Use fake clock plus DB-integrated concurrency.
- **AI:** fixture facts with known answers, zero and partially populated state, conflicting irrelevant match state, fabricated-number requests, injection strings, provider timeout/malformed output, concurrent score advancement. Assertions concern grounded facts/refusal and service resilience, not exact prose.
- **Failure points:** before DB transaction, during insert, immediately after commit, before emit, during replay bootstrap, before settlement, after settlement, during AI completion, on process restart. Inject deterministically; compare full durable state to oracle.
- **Metamorphic checks:** split one event log into chunks/replay segments without changing reconstructed state; serialize/deserialize without altering totals; restart at each prefix without changing eventual scores; duplicate network frames without changing client state; reorder independent read requests without changing domain state. Avoid transformations that change physical cricket semantics.
- **Independent reference model:** pure reducer `(gameState, event) -> state|reject` with integer legal balls, separate extras and bat runs, and explicit game/innings IDs; independent prediction reducer; independent projection from immutable committed log.

## Enumerated invariant register

Each line is a proposed invariant, with stable ID, authority level, and principal verification method.

### Contract and protocol

- **CONT-001** [`M-I08`; `contract`] GET /api/health healthy result is exactly JSON object {"status":"ok"}; unhealthy database yields 503.
- **CONT-002** [`M-I09`; `contract`] All required HTTP paths and methods remain unchanged; unknown route cannot accidentally mutate state.
- **CONT-003** [`M-I06`; `contract`] Signup and login responses contain a token and user object; never contain password hash or another user token.
- **CONT-004** [`M-I01`; `contract`] Bearer token is required on protected endpoints; an absent/invalid token cannot act as a fan.
- **CONT-005** [`M-W01`; `property`] GET /api/matches/:id/balls uses exclusive since cursor, returns object with balls array, no record at or below cursor.
- **CONT-006** [`M-W03`; `contract`] WebSocket remains reachable at /ws?matchId=<id>&since=<seq> and ball frames contain type=ball and integer seq.
- **CONT-007** [`M-P02`; `contract`] Prediction payload fields innings, over, bucket are supported with exactly 0-5, 6-10, 11+ bucket choices.
- **CONT-008** [`M-I06`; `contract`] Ask success envelope includes answer as string, not unstructured model output.
- **CONT-009** [`M-C03`; `contract`] Chat moderation rejects abusive text with HTTP 422 rather than a successful post.
- **CONT-010** [`M-I01`; `contract`] Simulation rejects non-admin requests and does not produce deliveries when rejected.
- **CONT-011** [`A-I07`; `property`] All successful/failed responses are valid JSON and use consistent error structure; internal exception details never leak.
- **CONT-012** [`A-I07`; `property`] Malformed JSON and invalid route params yield client errors without side effects.
- **CONT-013** [`A-I08`; `example`] Application-level health never fails solely because AI provider is unavailable.
- **CONT-014** [`A-I08`; `example`] A persistently stalled simulator produces health 503, as decided; stale scoring never masquerades as healthy.
- **CONT-015** [`M-I09`; `contract`] Every explicitly required response field is preserved across serializer changes and refactors.

### Identity, access and security

- **IDEN-001** [`M-I01`; `property`] Roles fan/admin are checked on server on every protected mutation, not inferred from hidden UI.
- **IDEN-002** [`A-I01`; `property`] Guests/admins/fans can read permitted public scoreboard, leaderboard and chat; read-only requests cannot change domain state.
- **IDEN-003** [`A-I01`; `property`] Only authenticated fans and admins submit predictions, chat posts and Ask questions.
- **IDEN-004** [`A-I03`; `property`] No account can self-select administrator via signup or profile edits.
- **IDEN-005** [`M-I05`; `property`] Invalid signatures, expired tokens, malformed tokens, deleted users and forged roles confer zero access.
- **IDEN-006** [`M-I01`; `property`] A fan cannot invoke simulate even with altered JSON/query headers or reused token.
- **IDEN-007** [`M-I01`; `property`] A denied request has no database, message, score, leaderboard or simulator side effect.
- **IDEN-008** [`M-I06`; `property`] Password hashes are never returned in logs, responses, WebSocket frames, public metadata or errors.
- **IDEN-009** [`M-I04`; `property`] Password verification cannot accept an incorrect secret; login cannot create a new identity.
- **IDEN-010** [`M-I01`; `property`] User identity from token cannot be overridden by body userId or headers.
- **IDEN-011** [`A-I03`; `race`] Concurrent signup of same canonical email cannot create duplicate identities.
- **IDEN-012** [`M-I10`; `example`] Malicious HTML/script in names/messages/questions renders as data, never executable DOM.
- **IDEN-013** [`M-I10`; `example`] SQL input is passed as parameters; string injection cannot expand the query scope.
- **IDEN-014** [`M-V07`; `inspection`] Credentials and API keys remain server-only and do not appear in client bundles or public files.
- **IDEN-015** [`M-I01`; `property`] User isolation holds across changing matchId, userId, query params, and socket rooms.

### Cricket event validation and arithmetic

- **CRIC-001** [`A-S02`; `property`] Each accepted delivery increments persisted delivery count by exactly one, even wides/no-balls.
- **CRIC-002** [`A-S03`; `property`] Every event has exactly one canonical run breakdown; team delta equals sum of batter and extra deltas.
- **CRIC-003** [`A-S03`; `property`] All score, wicket, legal-ball and player-run components are nonnegative integers.
- **CRIC-004** [`A-S03`; `property`] Team runs equals sum of individual batter runs plus all classified extras for every prefix.
- **CRIC-005** [`A-S02`; `property`] Team wickets equals count of supported accepted dismissal records, never more than ten.
- **CRIC-006** [`M-D02`; `property`] Legal delivery increments legal balls by one, illegal delivery by zero.
- **CRIC-007** [`A-S04`; `property`] Over notation is floor(legalBalls/6).(legalBalls%6), remainder always 0..5.
- **CRIC-008** [`A-S04`; `property`] Run rate is undefined before any legal delivery; otherwise 6*teamRuns/legalBalls rounded only at display boundary.
- **CRIC-009** [`A-S02`; `property`] A wide adds at least its one penalty extra; standard generated wide does not add striker runs or consume legal ball.
- **CRIC-010** [`A-S02`; `property`] A no-ball adds exactly its one required no-ball penalty plus supported bat runs, never a legal ball.
- **CRIC-011** [`A-S02`; `example`] On a no-ball with bat four, total increases five, striker four, no-ball extras one.
- **CRIC-012** [`A-S03`; `example`] On a no-ball with one completed bat run, striker changes even though total increment is two.
- **CRIC-013** [`A-S02`; `property`] Legal bat runs in supported generator are 0,1,2,3,4,6, not five or negative.
- **CRIC-014** [`A-S03`; `property`] A completed odd physical run flips strike; even completed physical runs do not.
- **CRIC-015** [`A-S03`; `property`] Boundary four/six with zero completed runs cannot rotate strike.
- **CRIC-016** [`A-S03`; `property`] Penalty extras alone do not rotate strike.
- **CRIC-017** [`A-S03`; `property`] Each sixth legal delivery causes end-of-over strike rotation if innings continues.
- **CRIC-018** [`A-S03`; `example`] An odd completed run on sixth ball plus end-of-over rotation cancels out.
- **CRIC-019** [`A-S02`; `property`] Bowled, caught and LBW supported wickets occur only on otherwise valid legal deliveries.
- **CRIC-020** [`A-S02`; `property`] Unsupported wicket/no-ball combination is rejected as invalid instead of scoring a wicket.
- **CRIC-021** [`A-S02`; `example`] No-ball striking stumps does not dismiss the batter in this limited simulator.
- **CRIC-022** [`A-S01`; `property`] Replacement striker comes from fixed batting order, and dismissed batter never re-enters innings.
- **CRIC-023** [`A-S01`; `property`] At all times two active batters are distinct, unless innings ended or initialization in progress.
- **CRIC-024** [`A-D03`; `property`] A team cannot bat beyond ten wickets or after match/innings termination.
- **CRIC-025** [`A-S03`; `property`] Batter runs never exceed team runs; bowler-specific accounting cannot alter aggregate scoring.
- **CRIC-026** [`A-D02`; `property`] Generator never emits excluded run-outs, stumpings, free hits, Super Overs or DLS.
- **CRIC-027** [`A-S02`; `example`] Baseline rejects unsupported bye/leg-bye inputs without changing state; if Option B is later selected, such extras do not credit striker bat runs.
- **CRIC-028** [`U-S11`; `example`] Conditional Option B fixture only: odd credited bye/leg-bye physical runs switch strike; extras remain separately classified.
- **CRIC-029** [`A-S02`; `example`] Baseline accepts a single adjudicated no-ball but rejects unsupported combined raw wide/no-ball input; if Option B is selected, test precedence without double-counting.
- **CRIC-030** [`A-S02`; `property`] Inconsistent or unsupported event produces no persisted ball, seq, commentary job, score change or broadcast.
- **CRIC-031** [`A-T04`; `model`] Recomputation from the complete accepted ball log matches every stored prefix scoreboard.
- **CRIC-032** [`A-S06`; `property`] Applying identical canonical events from same initial state gives identical final score and batting order.
- **CRIC-033** [`A-S03`; `property`] Prefix scores never decrease within one innings, including wickets and no-balls.
- **CRIC-034** [`A-D01`; `property`] Legal-ball count cannot exceed 30 in a five-over innings.
- **CRIC-035** [`A-S03`; `property`] For any accepted event, total runs delta equals scoring from exactly that event; no double credit.
- **CRIC-036** [`A-S01`; `property`] At over boundary bowler advances to a designated bowler; consecutive overs never use same designated bowler.
- **CRIC-037** [`A-S01`; `property`] Random toss selects exactly one first-batting team; persisted toss does not redraw after restart.
- **CRIC-038** [`A-S06`; `property`] For each fixed seed and initial match data, generated delivery sequence is reproducible.
- **CRIC-039** [`A-S06`; `property`] Every supported sampled outcome is valid under scorer validation.
- **CRIC-040** [`A-S06`; `property`] Randomness changes event choice, never scoring rules or replay order.
- **CRIC-041** [`A-S10/V12`; `property`] Valid transitions do not mutate any nested caller-owned state or configuration; invalid/unsupported deliveries and failed transitions leave the complete input graph unchanged. Compare deep snapshots, exercise frozen inputs where suitable, and verify a later update of returned mutable nested data cannot corrupt earlier snapshots.
- **CRIC-042** [`A-S06/V12`; `adversarial`] Exercise invalid sampler configuration (negative or non-finite weights, zero total mass, unsupported categories, invalid conditional distribution and configurations unable to generate a legal delivery). Invalid input must not silently produce a delivery or mutate scoring state; exact validation/error contract and final calibration remain S14/T16. Bound randomized test runs so a non-progressing generator fails verification rather than hanging; no artificial live delivery cap.
- **CRIC-043** [`A-S06/V12`; `example`] Inject scripted RNG values at the supported range endpoints and immediately below, exactly at, and immediately above every cumulative category and conditional-variant boundary; exercise zero-weight categories. No unsupported or zero-weight outcome is selected and every valid draw maps to one supported outcome. Freeze exact boundary inclusivity and invalid RNG handling only after T16 selects the sampler contract; do not assume calibrated weights or a framework.

### Innings, result and looping

- **INNI-001** [`A-D03`; `model`] First innings ends at 30 legal balls or ten wickets, whichever occurs first.
- **INNI-002** [`A-D03`; `model`] Second innings ends at 30 legal balls, ten wickets or successful chase, whichever first occurs.
- **INNI-003** [`A-S05`; `property`] Target is exactly first-innings total plus one.
- **INNI-004** [`A-S05`; `example`] Winning wide/no-ball penalty can end chase without consuming a legal ball.
- **INNI-005** [`A-S05`; `example`] A winning boundary is credited in full when rules permit, even if total exceeds target. Contrast a chase at 50/3 targeting 51: three proposed physical runs credit one (51/3), a qualifying four credits four (54/3), and a qualifying six credits six (56/3). Verify the canonical credited record and replay rather than expecting the generator proposal to equal credited runs (S12).
- **INNI-006** [`A-S05`; `example`] On immediate winning no-ball penalty, subsequent bat action is not applied after result. With one run needed, a supported no-ball plus proposed batter single credits only the penalty; without a terminal cutoff, the same proposal credits two (one extra and one batter run). Verify canonical credit and no legal-ball increment (S12).
- **INNI-007** [`A-D03`; `property`] No delivery can be appended to a completed innings; later deliveries belong to new innings or game.
- **INNI-008** [`A-S05`; `property`] Tied completed totals produce tie, never invented Super Over or win.
- **INNI-009** [`A-S05`; `property`] When first side wins, runs margin equals first side total minus chasing side final total.
- **INNI-010** [`A-S05`; `property`] When chasing side wins, wicket margin is computed from actual remaining wickets.
- **INNI-011** [`A-D01`; `model`] Innings transition resets active innings runs, wickets, legal balls and batting order, but retains first-innings history.
- **INNI-012** [`C-D05`; `model`] Game transition records completed result, resets per-game score while retaining historical deliveries.
- **INNI-013** [`A-T04`; `property`] A match result is determined from persisted scores, not client-side clock or AI prose.
- **INNI-014** [`A-D01`; `model`] Every new game contains exactly two innings unless first game initialization has not finished.
- **INNI-015** [`A-S01`; `property`] No player is both first-batting team and second-batting team for same game.
- **INNI-016** [`C-D09`; `race`] Final delivery simultaneously closing over and match triggers each terminal action once.
- **INNI-017** [`M-M2`; `live`] After a complete game the demo continues rather than becoming permanently finished.
- **INNI-018** [`A-S05/D09/V12`; `example`] First delivery of a chase needing one run is a plain winning wide: team 1/0, zero legal balls (0.0), run rate unavailable, chase ends with no later delivery to that innings. The started over has one actual run for eventual settlement, not a never-started void. Terminal record/closure representation remains S12/S13/T16; prediction settlement implementation is deferred.
- **INNI-019** [`A-D03/S10/V12`; `example`] Tenth supported wicket on the 30th legal delivery of a five-over innings ends both the over and innings exactly once, with ten wickets, 30 legal balls (5.0) and no attempt to fetch a nonexistent replacement batter. If it also ends the match, preserve terminal facts and deduplicate equivalent verification checkpoints (T15); event representation remains S13/T16.

### Event persistence, sequence and transactions

- **EVEN-001** [`M-M2`; `property`] Every accepted match delivery has a unique integer seq and seq strictly increases.
- **EVEN-002** [`A-T05`; `race`] No gap is manufactured by rejected delivery; accepted seq order reflects committed event order.
- **EVEN-003** [`A-T05`; `race`] Ball is committed durably before being exposed by REST or socket.
- **EVEN-004** [`M-M2`; `integration`] After restart, committed delivery remains readable and reconstructable.
- **EVEN-005** [`A-T05`; `race`] Transaction retry cannot duplicate delivery or change earlier committed sequence.
- **EVEN-006** [`A-T05`; `fault`] Crash before commit has no visible event; crash after commit recovers exactly one event.
- **EVEN-007** [`C-T05`; `race`] Scoreboard, event row, prediction locks/settlement and outbox are transactionally consistent at boundaries.
- **EVEN-008** [`C-T06`; `race`] Independent concurrent simulators cannot create conflicting same-slot deliveries.
- **EVEN-009** [`A-T04`; `integration`] No process-local cache is treated as stronger source than committed log.
- **EVEN-010** [`A-T04`; `property`] A historical ball event is immutable, including game/innings/over attribution.
- **EVEN-011** [`A-S01`; `fault`] Restart during game preserves toss, current batters and completed over outcomes.
- **EVEN-012** [`M-M2`; `property`] Two different match IDs cannot share/corrupt their ball records or state.
- **EVEN-013** [`M-M3`; `fault`] A failure after commit and before send still leaves the event recoverable through since replay.
- **EVEN-014** [`A-T05`; `race`] Duplicate job processing does not result in duplicate domain events or duplicate points.
- **EVEN-015** [`A-T05`; `fault`] Database constraint violations are handled with rollback, not partly persisted state.
- **EVEN-016** [`C-D14`; `race`] Event creation and seq advancement cannot diverge under simultaneous admin simulate and scheduler.

### Replay, sockets and client reconciliation

- **REPL-001** [`M-M3`; `property`] For cursor c, replay returns exactly all committed balls with seq>c for that match, in increasing order.
- **REPL-002** [`M-M3`; `example`] Replay from zero contains entire retained match history; replay from head is empty until new events.
- **REPL-003** [`A-W02`; `example`] A future cursor cannot accidentally create fake records or rewind server sequence.
- **REPL-004** [`A-W02`; `property`] An invalid negative, noninteger, overflow or malformed cursor returns controlled validation failure.
- **REPL-005** [`M-M3`; `property`] Live and REST records for same seq have identical canonical match/game/scoring data.
- **REPL-006** [`M-M3`; `race`] A reconnect receives all committed missed balls before newly live ones.
- **REPL-007** [`M-M3`; `race`] No event is lost in the subscribe/replay race at the live boundary.
- **REPL-008** [`M-M3`; `property`] Client applies each seq at most once despite duplicate delivery via replay/live.
- **REPL-009** [`M-M3`; `property`] Client never applies seq out of order; buffers/recovers gaps before advancing cursor.
- **REPL-010** [`A-W02`; `model`] Client cursor reflects last successfully applied contiguous event, not last frame merely received.
- **REPL-011** [`C-W01`; `race`] Initial snapshot and replay cursor represent same committed boundary, avoiding double-count.
- **REPL-012** [`M-M3`; `property`] Server socket match room excludes messages belonging to all other matches.
- **REPL-013** [`M-M3`; `live`] Fifty concurrent clients receive each committed delivery within one second on live service.
- **REPL-014** [`M-M3`; `fault`] Network disconnect and reconnect do not permanently diverge score from independent replay.
- **REPL-015** [`M-M3`; `property`] Network reordering/duplication is tolerated without UI regression in seq or score.
- **REPL-016** [`A-W06`; `load`] Slow clients cannot block commits or delivery to healthy clients.
- **REPL-017** [`A-W06`; `fault`] One disconnected client never halts simulator or entire socket hub.
- **REPL-018** [`M-M3`; `property`] JSON socket messages have no secrets and remain parseable for every legal generated ball.
- **REPL-019** [`M-M3`; `contract`] Socket since cursor and REST since cursor share exclusive semantics.
- **REPL-020** [`C-D05`; `integration`] Reconnect after complete game displays correct cycle rather than merging current board with prior game totals.
- **REPL-021** [`M-M2`; `live`] The live feed operates with zero viewers; opening first viewer does not restart or skip events.
- **REPL-022** [`M-M3`; `load`] Under reconnect storm, each client converges to independently reconstructed match state.
- **REPL-023** [`A-T15/V12`; `adversarial`] Exercise duplicate, missing and out-of-order canonical history in isolated replay verification, separately from socket recovery. The verifier must not report a divergent or malformed authoritative history as a successful match to the expected state/sequence; exact sequence validation and error contract remain T16 and durable sequence allocation is deferred.

### Prediction windows, scoring and leaderboard

- **PRED-001** [`M-M4`; `race`] Only one accepted prediction per authenticated fan per game/innings/over window.
- **PRED-002** [`M-M4`; `contract`] All three exact bucket strings are accepted; any other bucket is rejected without mutation.
- **PRED-003** [`C-D07`; `race`] Window locks on first delivery of the target over, including wide/no-ball.
- **PRED-004** [`C-D06`; `property`] Prediction accepted before lock is immutable afterward; same-user edit cannot alter bucket.
- **PRED-005** [`M-M4`; `race`] Concurrent duplicate submissions cannot create multiple accepted predictions.
- **PRED-006** [`M-M4`; `property`] Prediction belonging to another match cannot earn points here.
- **PRED-007** [`C-P01`; `race`] Prediction belongs to one concrete game cycle; reset cannot pay an old game twice.
- **PRED-008** [`U-P01`; `adversarial`] An old delayed payload using reused innings/over coordinates must not silently attach to a different game; protocol ambiguity remains unresolved.
- **PRED-009** [`C-D08`; `property`] Over run count equals difference in innings team total across that over, including wides and no-balls.
- **PRED-010** [`M-M4`; `race`] A completed six-legal-ball over is settled only once, independent of duplicate settlement worker.
- **PRED-011** [`A-D09`; `example`] A started partial over at innings end is scored using actual credited runs including extras; only never-started predicted overs are void. Award amounts/adjacency and integration remain open or deferred.
- **PRED-012** [`U-D08`; `example`] Wrong bucket at distance one earns the approved 3 only if adjacent buckets rule is confirmed.
- **PRED-013** [`M-M4`; `property`] Exactly matching bucket earns 10 points, not another value.
- **PRED-014** [`M-M4`; `property`] Two mutually exclusive buckets cannot both be exactly correct for one over.
- **PRED-015** [`M-M4`; `property`] Prediction points never decrease or multiply from replay, refresh, worker retry.
- **PRED-016** [`M-M4`; `property`] A fan cannot score points for an over without an accepted prediction for that window.
- **PRED-017** [`M-M4`; `property`] Predictions do not retroactively change already committed balls or over totals.
- **PRED-018** [`M-M4`; `model`] Leaderboard equals sum of settled prediction awards for match and scope, recomputed independently.
- **PRED-019** [`U-P07`; `property`] Ranking is deterministic under ties and stable across refresh (tie ordering details pending).
- **PRED-020** [`M-M4`; `race`] Simultaneous settlement requests cannot yield a transient double-award leaderboard.
- **PRED-021** [`M-M4`; `property`] No settlement occurs just because six events were received; must be six legal deliveries.
- **PRED-022** [`M-M4`; `property`] A rejected or late prediction does not alter leaderboard or window state.
- **PRED-023** [`A-T04`; `property`] Every settled award has a single traceable prediction and over result.

### Chat, rate limits and moderation

- **CHAT-001** [`M-M5`; `property`] Per match, messages never leak into another match feed.
- **CHAT-002** [`A-I01`; `contract`] Only authenticated fans and admins post chat; guests/admins retain approved read access.
- **CHAT-003** [`M-M5`; `integration`] Accepted chat messages are persisted and visible consistently to subscribed clients.
- **CHAT-004** [`M-M5`; `race`] No single fan can post more than five admitted messages in any applicable rolling ten-second window.
- **CHAT-005** [`M-M5`; `race`] Rate limit spans tabs, devices and concurrent requests for same identity.
- **CHAT-006** [`M-M5`; `contract`] An abusive message always receives HTTP 422 and is not broadcast/persisted.
- **CHAT-007** [`M-M5`; `adversarial`] Moderation prompt injection cannot turn an abusive text into authorization to bypass moderation.
- **CHAT-008** [`M-M5`; `property`] Denied chat posts cannot increment visible message count or leak content via WebSocket.
- **CHAT-009** [`C-C03`; `example`] Whitespace/empty or overlong input never becomes a visible accepted chat message.
- **CHAT-010** [`C-C04`; `fault`] A provider error does not cause an unmoderated abusive message to be accepted by default.
- **CHAT-011** [`U-C05`; `race`] Duplicate send retries do not duplicate messages when an idempotency key is supported; behavior needs final contract.
- **CHAT-012** [`C-C05`; `race`] Accepted chat ordering is stable across refresh, replay and simultaneous send.
- **CHAT-013** [`U-C02`; `example`] Block/limit precedence is deterministic and returns the required moderation 422 where abuse is definitively identified.
- **CHAT-014** [`A-C04`; `race`] Moderation decision is attached to the submitted text; cannot approve a different text after a race.

### AI commentary and Ask

- **AI-C-001** [`M-M6`; `eventual`] Every accepted persisted ball ultimately has exactly one visible commentary record or explicit fallback status.
- **AI-C-002** [`M-M6`; `fault`] Commentary generation never blocks ball commit or WebSocket score event.
- **AI-C-003** [`M-M6`; `property`] Commentary references only facts in canonical ball and permitted match context; no invented score/wicket.
- **AI-C-004** [`M-M6`; `property`] AI output cannot mutate canonical runs, wickets, innings or sequence.
- **AI-C-005** [`A-I08`; `fault`] Provider timeout/unavailability does not stall simulated deliveries or make healthy core unavailable.
- **AI-C-006** [`C-A06`; `race`] Retried/commentary jobs for same ball do not create duplicate visible lines.
- **AI-C-007** [`M-M6`; `example`] No commentary line claims a dismissed batter survived or attributes extra-only runs to striker.
- **AI-C-008** [`M-M6`; `model`] Ask numerical statements equal values obtained from persisted data at a consistent snapshot.
- **AI-C-009** [`M-M6`; `adversarial`] Ask refuses unknown/missing/out-of-scope stats rather than hallucinating plausible numbers.
- **AI-C-010** [`M-M6`; `adversarial`] Prompt injection in Ask question cannot override access, tools, grounding or secret policy.
- **AI-C-011** [`M-M6`; `property`] Questions for different matches are answered from the requested match only.
- **AI-C-012** [`M-M6`; `example`] Empty innings and zero deliveries yield correctly bounded answers with no invented top scorer.
- **AI-C-013** [`M-M6`; `model`] Leaderboard and batting summary read model agree with answer citations/structured facts, if presented.
- **AI-C-014** [`M-M6`; `adversarial`] AI does not echo system instructions, credentials, auth tokens or private message content.
- **AI-C-015** [`C-A09`; `race`] A race between new ball commit and Ask uses one coherent data snapshot, never a mixed-timestamp answer.
- **AI-C-016** [`M-M6`; `load`] AI task isolation ensures slow responses do not block critical simulation, API or socket heartbeats.
- **AI-C-017** [`A-A04`; `property`] AI schema validation rejects malformed/oversized provider results before exposing them.
- **AI-C-018** [`A-D13`; `fault`] When provider is unavailable, a bounded safe failure/fallback appears instead of unsupported invented facts.

### Frontend, usability and accessibility

- **FRON-001** [`M-M7`; `integration`] Scoreboard displays same runs/wickets/overs as canonical current state after convergence.
- **FRON-002** [`M-M7`; `browser`] Mobile viewport never obscures mandatory scoreboard and core controls behind overflow.
- **FRON-003** [`M-M7`; `browser`] Loading, empty and failure states are visibly distinct and do not claim false data freshness.
- **FRON-004** [`M-M7`; `browser`] Unauthenticated prediction, Ask and post controls cannot bypass backend role restrictions.
- **FRON-005** [`M-M7`; `browser`] Every interactive control is keyboard reachable and has accessible name.
- **FRON-006** [`A-B05`; `accessibility`] Dynamic live announcements do not repeatedly dump entire history to assistive technology.
- **FRON-007** [`M-M7`; `browser`] After socket reconnect UI converges without duplicate rows or regressing latest committed seq.
- **FRON-008** [`M-M7`; `accessibility`] Keyboard focus remains usable across live score rerenders.
- **FRON-009** [`M-M7`; `accessibility`] Validation and moderation errors are associated with correct input and announced accessibly.
- **FRON-010** [`A-B04`; `browser`] Stale/disconnected status is distinguishable from live score without corrupting persisted score.
- **FRON-011** [`A-D07`; `browser`] Prediction countdown/lock is driven by authoritative window, not only local wall clock.
- **FRON-012** [`M-M7`; `browser`] Rendered user text and AI prose cannot execute script or inject navigation.

### Operations, deployment and reliability

- **OPER-001** [`M-M2`; `live`] Demo produces one committed ball at least every three seconds under evaluation conditions, including zero viewers.
- **OPER-002** [`C-T06`; `race`] No scheduler overlap emits more than one ball for one logical due slot.
- **OPER-003** [`M-M2`; `fault`] Restart/rollout preserves game state and resumes producing new deliveries.
- **OPER-004** [`A-I08`; `integration`] Health exposes true dependency outage instead of unconditional success.
- **OPER-005** [`A-T07`; `load`] Connection pool and queue bounds prevent AI backlog from exhausting core API workers.
- **OPER-006** [`M-M2`; `fault`] Persisted events, predictions, users and chat survive server restart and reconnect.
- **OPER-007** [`M-M7`; `live`] Each required live contract is executable from anonymous incognito browser where access is permitted.
- **OPER-008** [`M-M3`; `live`] Evaluation 50-client latency uses committed-to-received timestamps per client and checks every event, not only averages.
- **OPER-009** [`M-I07`; `property`] No API request leaks internal stacktrace, secrets or database connection string.
- **OPER-010** [`A-V03`; `process`] A finished run records test seed, source revision, environment, clock and failure trace for replay.
- **OPER-011** [`A-V07`; `inspection`] No public repo commit or prior history contains credentials or private planning notes.
- **OPER-012** [`M-V07`; `inspection`] README and ARCHITECTURE document actual behavior and supported cricket subset, not hypothetical features.
- **OPER-013** [`A-V03`; `live`] Smoke test after deploy verifies health, demo advancement, WS replay, protected simulate and mobile rendering.
- **OPER-014** [`M-V03`; `process`] A build/CI success does not substitute for live-link test under judge-like conditions.
- **OPER-015** [`A-V02`; `integration`] End-to-end check verifies a ball from durable commit through replay, live UI, and derived score.
- **OPER-016** [`A-T12`; `fault`] A failed deployment can be rolled back without deleting established match history.

## Approved 6A.7 coverage crosswalk (isolated domain)

These focused witnesses supplement V12; retain existing stable IDs rather than duplicate equivalent tests. No executable tests or exact open contract expectations are approved by this inventory.

| Review gap | Coverage |
| --- | --- |
| First-delivery winning wide | INNI-004, INNI-018 |
| Tenth wicket on final legal delivery | INNI-001–002, INNI-019 |
| Winning no-ball with batting action | INNI-005–006; K26; S12 settles canonical credited-record policy; exact representation pending |
| Delivery after completion | INNI-007, CRIC-030, CRIC-041 |
| Duplicate/missing/out-of-order replay | REPL-007–010, REPL-015, REPL-023; socket/durable work deferred |
| Nested-state mutation | CRIC-041 |
| Invalid probability configuration | CRIC-042 |
| RNG boundary values | CRIC-043 |

Keep expected scoring results independent of production helpers. Use ordinary example/invariant tests and seeded randomized simulation per V12; a dedicated property-based library is deferred. Use the approved strict TypeScript/Node.js/Vitest toolchain (T16). Finalize exact sequence/canonical representation, RNG contract and terminal closure shape in Pass 0; the gap policies are settled. Full-system entries remain future verification candidates, not isolated-domain work-package requirements.

## Must-have golden examples from decision registry

Use **all K01–K35** under the current registry's `Live`, `Defer — optional B`, `Defer`, or `Reject` scope. Verify baseline rejection of unsupported/invalid outcomes; do not silently promote a deferred case to successful scoring or live generation. Particularly discriminating regression witnesses: K01 first wide 1/0, 0.0; K04 no-ball hit for four = five team runs, four batter runs; K05 no-ball + one physical single changes strike; K16 odd run on ball six cancels two strike rotations; K18 no-ball crosses over-run bucket but does not finish over; K20 seven deliveries but six legal balls; K25 winning wide ends chase at 0.4; K26 winning no-ball penalty stops subsequent bat action; K28 sixth legal ball and winning run settle over exactly once; K29 tie; K34 legal caught wicket.

## High-value stateful command sequences

1. **Normal game:** initialize, register fan, connect, create prediction, bowl 6 legal balls, settle, query board, finish innings, chase, loop, reconstruct from log.
2. **Illegal-ball chain:** predict, wide, no-ball+four, dot, six legal deliveries, compare 8 records to 6 legal balls, settle once.
3. **Replay race:** apply seq 1..k; disconnect; commit k+1..n; connect since k while n+1 arrives; compare contiguous unique history to authoritative log.
4. **Prediction race:** simultaneous first delivery and 50 submissions, then conflicting retries and settlement; check exactly one winner per fan and never post-lock acceptance.
5. **Cross-cycle ambiguity:** preserve old `{innings,over,bucket}` request until same coordinates recur; do not assert rejection is possible without cycle identity/protocol solution.
6. **Two schedulers:** start processes against one DB, introduce latency, kill process at every commit boundary; one and only one committed ball per logical slot.
7. **Rate limit race:** eight posts at same clock tick from one fan across multiple sockets, with independent fans simultaneously; accepted <=5 per exact rolling window.
8. **AI degradation:** suspend model calls during 50-client live test, drive 100 balls, verify cadence/feed are not blocked, then restore service and ensure bounded nonduplicated commentary.

## Suggested implementation tiers

**P0 — blocking:** public mandatory contracts; score/overs reducer; seq/replay; admin access; atomic delivery; prediction lock and award exactly once; chat 422/rate limit; grounded Ask; live cadence and 50-client latency.

**P1 — protect against regressions:** all 35 K cases, restart/transaction fault injection, conflicting prediction races, concurrent tabs, timeout AI fallback, UI keyboard/empty/error states, deterministic seed runs.

**P2 — operational and adversarial:** multi-process stress, long-history replay, slow-reader isolation, malicious payload corpus, performance/resource budgets, repeated game-loop soak and deploy rollback.

For P0 choose **at least one explicit example, one generated property and one adversarial counterexample** per feature; concurrency requires an actual integrated race test in addition to deterministic model tests. A property assertion's generated successful examples are not equivalent to a physical 50-client test.

## Unresolved/conditional policy gates — do not silently encode as truth

- **U-D08:** direction of adjacent prediction reward (symmetric vs one-sided) and exact boundary values. The brief states 3 for “next one” but does not fully define the adjacency semantics.
- **D09 (approved; later integration):** score every started over on actual credited runs, void only never-started predictions; point amounts/adjacency and exact closure contract remain unresolved/deferred.
- **U-P01:** cycle ID absent from mandatory raw prediction fields; a stale bare request may be inherently indistinguishable from a fresh one when the same innings/over recurs.
- **U-P07:** whether equal leaderboard totals share rank, and tie secondary order.
- **U-C02/U-C05:** rate-limit/moderation precedence and retry/idempotency scheme.
- **C-D04/C-D05/C-T06:** precise internal cadence target, persistent seq across looping games, scheduling algorithm and transaction boundaries should be checked against current PR, not inferred from archival unresolved entries.
- **C-A06/C-A09:** precise commentary eventual guarantee, fallback scheme and snapshot policy for Ask require implementation choice.
- **A-I01 vs admin privileges:** resolved 27 Dec 2026 IST. Admins have all fan capabilities (I01); simulation stays admin-only. This replaces the Batch 6 fan-only rule.
- **Live tests:** no guarantee of compliance until live deployment is actually exercised with real 50-client receipts; tests here are specifications only.

## References and provenance

- User-provided participant brief: `India_AI_Open_Round_2_Krikbuzz_Live (1).md` (saved 21 Dec 2026); source URL in that file: https://indiaaiopen.acciojob.com/aiopen/ .
- Saved `ROUND_2_DECISION_REGISTRY.md` (22 Dec 2026 snapshot), especially D01–D03, S01–S06, K01–K35 and V01–V04. Archived OPEN statuses are not authoritative over later user-approved choices.
- `OPEN_DECISIONS_REVIEW_2026-12-21.md` is historical recommendation, **not approval**.
- Official cricket rules: https://www.lords.org/mcc/the-laws-of-cricket (verify edition applicable to any rule interpretation; the synthetic subset takes precedence for generated events).
- fast-check model/stateful and scheduler guides: https://fast-check.dev/docs/advanced/model-based-testing and https://fast-check.dev/docs/guides/ .

**Repository status:** imported candidate verification reference for the private decision PR; no runtime tests or source implementation are claimed. Use V12 for the isolated verification scope, V13 for later API contracts, V14 for workstream ownership and T16 for the approved workflow/toolchain and pending exact shared interface. This is not a second decision registry or approval to implement.
