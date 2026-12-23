# Round 2 — Architecture Discussion Log

**Classification: private development only · supporting, non-normative record.**

## Purpose and authority

This document preserves architectural deliberations, interpretations, alternative proposals, rejected approaches, trade-offs, and unresolved questions arising during Round 2 planning. It supports the rationale behind the [decision registry](../../requirements/ROUND_2_DECISION_REGISTRY.md); it is not a competing registry or an implementation specification. The organizer brief and approved decisions take precedence. See the [requirements analysis](../../requirements/ROUND_2_STEP_2_REQUIREMENTS.md) and [invariant catalogue](../../requirements/KRIKBUZZ_LIVE_INVARIANT_CATALOG.md) for their respective roles. Reconcile any newly approved outcomes with the registry before implementation; use relevant rationale to inform the eventual ARCHITECTURE.md.

Historical alternatives and assistant recommendations below are retained even when superseded. They do not authorize contacting organizers (registry U02), implementing or publishing anything. The current repository is private; this working record must not be included in the public submission or its history without appropriate review and authorization. Removing a file in a later commit alone does not remove it from Git history.

The following is the preserved discussion handoff as of 23 December 2026 IST.

---

**Working handoff — 23 December 2026 (IST)**

Project: Superover / Krikbuzz Live, India AI Open Round 2. This is the consolidated record of the ambiguity discussion, Claude's supplied responses and subsequent clarifications, ChatGPT's assessments and Om's own proposals. It is a collaborative working record, not an approved replacement for the competition brief, decision registry or invariant catalogue. No repository changes are authorized by this handoff.

Attribution throughout: **Om** = entrant's stated position; **Claude** = recommendation from the responses pasted into this conversation; **ChatGPT** = assessment or alternative raised in this conversation. A recommendation or favorable assessment is not an approved decision. One explicit position from Om is opposition to adding an optional cycle identifier to the prediction payload; distinguish this from the internal cycle identifier.

Relevant existing baseline: Five-over matches, two innings, automatic looping demo, 2.7-second delivery cadence, predictions opening at the beginning of the preceding over and locking at the first delivery including extras, server-side enforcement, scoring every started over even if terminated early, voiding an over that never begins, one immutable prediction per fan per over, and previously approved match-specific leaderboard. These are context from the prior planning, subject to the authoritative latest registry. Cross-boundary prediction windows have since been approved in principle (section 4); retention and payload ambiguity remain under discussion.

# 1. Brief and contract anchors

The saved original brief, India_AI_Open_Round_2_Krikbuzz_Live (1).md (21 December 2026), was consulted during the discussion. Its material requirements are:

- One always-live demo match with public ID `demo`, generating at least one delivery every three seconds and looping forever.

- Every delivery stored with a sequence number, correct live scoreboard; legal deliveries alone advance the over count.

- WebSocket fan-out of every ball to every fan within one second. Reconnect with last sequence and receive every missed ball in order before live ones.

- `GET /api/matches/:id/balls?since=<seq>` returns balls after the cursor; WebSocket `/ws?matchId=<id>&since=<seq>` emits increasing integer `seq` and type `ball`.

- `POST /api/matches/:id/predictions` requires `innings`, `over` and `bucket`; buckets are `0-5`, `6-10`, `11+`. M4 requires prediction before the next over, lock when it starts, one per fan per over, scoring after the over and live leaderboard. It awards ten points for a correct bucket and three for the next one; the scoring interpretation is a separate decision.

- M5 requires realtime chat per match, a rate limit of five messages per ten seconds, and AI moderation blocking abuse with HTTP 422.

- M6(a) says: “one line of AI commentary for every ball, generated from the ball data only and never blocking the live feed”. M6(b) requires grounded Ask answers from stored data, no invented numbers and refusal when data cannot answer.

- The architecture mentions an LLM for commentary, Q&A and moderation; persistent storage for users, balls, predictions and chat. It does not explicitly require separate permanent commentary records.

- The evaluation specifies 50 clients on the deployed application and one-second delivery fan-out. The live link must remain functional until January 31, 2027. The submission checklist says “Required endpoints and tool names kept exactly” and requests README setup, environment example, test logins, feature status and AI usage log; ARCHITECTURE.md must cover diagram, data model and trade-offs.

Source: saved brief in Library, originally captured from the participant dashboard. This handoff records the excerpts checked during the prior conversation; it is not a new organizer ruling or latest-repository inspection.

# 2. Match identity, numbering and delivery sequence

**Claude — initial response.** Let normal cricket innings and over numbers reset on each complete match loop. Identify an over by `matchId + cycle + innings + over`. A contiguous sequence counter should not reset for the public demo stream; a sequence gap reveals missed deliveries.

**ChatGPT assessment.** Separate the stable public stream identifier from the individual match instance. A `cycle` or unique `matchInstanceId` can identify one match; both are unnecessary if they serve the same purpose. The visible scoreboard should display ordinary cricket numbering. Predictions, balls, results and match-specific points should belong to the corresponding match instance. The delivery sequence must increase across innings and cycle boundaries under the same public stream. For instance, the final ball of cycle 1 might have sequence 60 and the first ball of cycle 2 sequence 61; this is illustrative, assuming 60 deliveries in the preceding full match without extras or early termination. Reconnect after sequence 59 must be able to recover 60 onward across the boundary.

**Claude — clarification.** Keep a single integer cycle counter in simulator state, persist it across restarts and increment on a new match. Stamp the cycle onto both balls and predictions. The internal database cycle is required by this design regardless of whether the request carries a cycle.

**ChatGPT assessment of clarification.** Agrees with the persistent cycle counter as a cheap, simple identity mechanism. Keep progression durable and do not reset it on a process restart. Exact public identifier semantics must remain compatible with the required demo ID and sequence API.

**Status:** Strong agreement between the assistants on internal unique match identity and continuous sequence; no new explicit entrant approval of the implementation details was recorded in this conversation. Om's objection in section 6 is to the request payload, not necessarily the internal cycle.

# 3. Ordinary prediction windows

**Claude.** Open predictions for over N+1 when over N begins. Lock at the first delivery of N+1, even a wide or no-ball. Enforce the window from server state, not from a client's clock. The opening-to-lock interval is approximately 18 seconds at a three-second cadence for six ordinary deliveries; at the approved 2.7-second cadence it is approximately 16.2 seconds for a normal complete preceding over, varying with extras or early innings termination.

**ChatGPT.** This matches the earlier approved preceding-over approach. A started over is scored against actual runs even when the innings ends mid-over; void the prediction for an over that never starts. Do not change ordinary prediction locking to accommodate the opening-over exception.

**Status:** Previously agreed baseline; cross-innings and cross-match opening windows require their own rule.

# 4. First over of an innings or match; concurrent windows

**Claude — initial response.** Keep a prediction window for the first over of an upcoming innings open throughout the preceding innings, then lock it at the first delivery. For innings 2, open it during innings 1 of the same cycle. For innings 1 of the next match, open it during innings 2 of the previous cycle. A separate pre-innings break would be tidier but a useful break might violate the continuous one-delivery-per-three-seconds constraint; waiting specifically for the final over is unreliable because innings may finish unexpectedly.

**ChatGPT — initial assessment.** Opening-over predictions would have longer windows than ordinary predictions. Their interaction with regular next-over windows needed to be resolved. Claude's first answer did not explicitly handle the very first match after initial deployment.

**Claude — clarification.** Under the discussed timing rules, the combination of a single open window, predictable opening overs and uninterrupted play is problematic. Give up the single-window constraint. While over N is in progress, retain the ordinary N+1 window when that over could occur, and also allow over 1 of the next innings. When in the second innings, this second window targets the next cycle's first innings. Both lock at their target's first delivery.

Example: During innings 1, over 2, a fan can predict innings 1, over 3 and separately innings 2, over 1. As the current innings advances, the ordinary window rotates; the upcoming innings window remains open. Both are independent predictions, not two selections for the same over.

- If the current innings ends early, void the pending ordinary window for a subsequent over that never happens. The already-open next-innings prediction remains valid.

- At the innings boundary, lock the opening-over window as soon as its first delivery occurs, including any illegal delivery.

- At the very first launch, skip the first over's predictions as a one-off bootstrap exception. Claude attributes this suggestion to Om; the earlier direct message proposing it was not included in the pasted exchange.

- Simpler alternative: skip predictions for every opening over. This would remove two of ten opportunities in a full five-over-per-innings match (20%).

**ChatGPT assessment.** Two simultaneous windows are a reasonable way to preserve opportunities and continuous play. They require a UI capable of distinguishing the targets and server-side identity/lock enforcement, but use much of the same underlying prediction logic. Skipping opening overs could conflict with M4's before-each-over wording. The bootstrap exception is reasonable if documented and applied only to first initialization, not to every backend restart.

**Qualification:** Claude's “cannot have all three” argument is tied to the currently discussed opening and cadence rules; it is not a general mathematical impossibility under every alternative predictive scheduler. The longer window may affect product fairness or how the brief's “next over” is interpreted.

**Om — original alternative and decision (23 December).** Considered a natural cricket-style break of 30 seconds, then settled on a proposed 15-second countdown before every new innings and match, including a 15-second initial countdown on first server launch. This would give fans a dedicated opening-over prediction window, with UI copy such as “Match starts in 15 seconds” or “Next innings starts in 15 seconds”. Om rejected this alternative for compliance risk: a 15-second interruption could violate the always-live loop and at-least-one-delivery-per-three-seconds requirement. Om explicitly chose the two-window architecture instead and wants the rejected 15-second countdown alternative and rationale documented in the eventual ARCHITECTURE.md.

**ChatGPT assessment.** The trade-off is appropriate to record. The decision is to retain uninterrupted delivery cadence and concurrent ordinary/next-innings opening-over windows rather than use an innings/match pause. A one-time first-launch bootstrap exception was discussed earlier; the precise initial-opportunity behavior under the chosen architecture should be explicitly recorded in implementation planning rather than silently introducing a countdown.

**Status:** Om approved the two-window architecture and rejected scheduled 15-second innings/match pauses for compliance reasons. Exact opening-over initialization, window lengths, and implementation details are to be documented during planning.

# 5. History retention, leaderboards and absence of fans

## Retention (D05 / W05)

**Claude — first response.** Initially suggested around ten cycles of balls plus all predictions and scores. The quoted duration of about two hours used a T20 loop, which was inconsistent with the approved five-over format. Claude noted that pruning conflicts with M2 storing deliveries and returning every later ball after a cursor, and that retaining all deliveries through January 31 would be safer if storage permits.

**Claude — clarification.** Replace cycle-count-based retention with retention by data type:

- Keep all fans' predictions, including cycle, actual runs and points, without deleting them when old delivery history expires.

- Keep balls and commentary for the last two hours.

- Do not store a separate leaderboard; compute totals from retained predictions.

Ten five-over matches would be around half an hour under the simplified full-match timing (60 legal deliveries × 2.7 seconds = 162 seconds per match, about 27 minutes for ten); extras and short innings alter the duration.

**Om.** When discussing AI costs, questioned whether the organizers expect long-term retention of entire previous matches or every AI interpretation. Believes commentary history need not necessarily be generated/preserved for unattended matches. This was an argument for demand-based generation, not explicit approval of deleting all deliveries after a specific period.

**ChatGPT assessment.** Separate ball retention from commentary persistence. The brief explicitly demands stored deliveries and missed-ball recovery; a two-hour cutoff would leave a fan with an older sequence unable to receive every missed ball. Prefer retaining all delivery records through the evaluation period unless measured storage limits justify pruning and the resulting contract deviation is resolved/documented. At 2.7 seconds, roughly 2,667 deliveries occur in two hours and 32,000 in a day. Roughly 1.28 million over an illustrative 40-day run is not intrinsically a large PostgreSQL row count, but actual row sizes, indexes and free-tier storage limits must be measured rather than assumed. At the brief's three-second maximum interval, 28,800 deliveries/day. Earlier Claude estimates of ~1.1 million rows reflected that cadence and a different time horizon.

**Status:** Retention remains unresolved. Two hours is Claude's revised proposal, not an approved rule.

## Leaderboard scope and persistence

**Claude — clarification.** Provide two tabs, This Match and All Time, without a match-by-match history UI. This Match totals points in the current cycle; All Time totals points over all cycles. Derive both from the retained prediction records. Return all-time results by default from the mandatory leaderboard endpoint, with an optional current-match filter. The motivation is that evaluator points should not seemingly disappear when a short match resets while they are exploring the app.

**ChatGPT assessment.** Two tabs are useful, and calculating the totals from predictions avoids a redundant independently maintained score source. However, all-time default would change the previously agreed match-specific leaderboard. Decide explicitly what the mandatory endpoint defaults to; an optional additional scope is a separate product choice. Do not silently change the approved semantics.

**Status:** Tab design, default API scope and persisted/derived implementation are proposed, not finalized.

## Empty demo and bots

**Claude.** Skip bots or synthetic fans; the brief does not require them. Use a clear empty leaderboard state when no fans make predictions.

**ChatGPT.** Agrees. Bots are unnecessary and could make evaluation less transparent. Example empty message: “No predictions yet. Make your first prediction to join the leaderboard.”

**Status:** Both assistants favor no bots. No separate entrant approval recorded here.

# 6. Delayed predictions, stale screens and the optional cycle field

The prediction API contract is:

`POST /api/matches/:id/predictions`

Example required request body:

```json
{
  "innings": 1,
  "over": 3,
  "bucket": "6-10"
}
```

No cycle, match-instance ID, timestamp or window ID is explicitly required. The only allowed buckets listed are `0-5`, `6-10`, and `11+`. The public demo identifier repeats while the normal innings/over combinations recur in later cycles.

**Claude — initial proposal.** Accept an optional `cycle` request field. Our frontend sends it; if it refers to a stale target, reject with HTTP 409. If omitted by an evaluator or other client, resolve the request against a matching open window. Do not make this field mandatory because automated tests may use exactly the documented payload.

**ChatGPT — initial assessment.** This is backward-compatible in principle if implemented without changing the original required contract. An explicit cycle prevents misrouting when supplied, but it cannot disambiguate two identical three-field requests if a compatible client omits it. No server algorithm can infer an old versus new intended target from identical input and indistinguishable context alone.

**Claude — clarification.** In an example involving a delayed prediction for innings 1 arriving in innings 2, mismatched innings alone can cause rejection when no such window is open. But the long opening-over window can already refer to the following match during innings 2, so an old opening-over request may match the new cycle after only one innings. A stale screen (phone locked, tab suspended, minutes pass, fan returns and submits) is more likely than a multi-minute network delay. Disable prediction controls until the client has resynchronized with current state after stale/disconnected periods. Claude still prefers an optional cycle because it is cheap, but says it can be omitted; a database cycle is essential, a request cycle is not.

**ChatGPT — clarification assessment.** Recommended both resynchronization and optional server-side cycle validation while supporting the three-field required payload. Client resynchronization addresses ordinary stale-screen behavior but cannot eliminate an in-flight ambiguous request from an unextended client. Under concurrent opening-over windows, stale request handling must refer to the target window, not simply the current batting innings.

**Om — latest explicit position (23 December).** Not in favor of the optional cycle ID in the prediction request. Organizers may run validation tests using only the three-field specification and will not necessarily provide any cycle or match-instance ID. Om prefers sticking to the specified prediction payload rather than leaning on an optional field evaluators may never send.

**Status / decision boundary:** Preserve Om's latest objection as the current entrant preference. The two assistant recommendations remain recorded for comparison, but must not be treated as authorization to add the field. The mandatory payload must remain supported in all cases. Om has not objected to the persistent internal cycle concept itself. If the request remains exactly three fields, define the server's open-window resolution and client resync behavior, and acknowledge the residual same-number cross-cycle ambiguity honestly. Do not claim complete stale-request protection under the unextended contract.

# 7. Realtime latency and exact tool names

## Latency (W07)

**Claude.** Choose the strictest practical target: less than one second from ball generation to client receipt, encompassing database persistence and broadcasting. Save the ball before broadcasting. Emit AI commentary separately and asynchronously; it must not hold up scoring or live delivery. Test the deployed link with 50 connected clients.

**ChatGPT.** Reiterated this recommendation in the summaries. The brief says fan-out within one second but does not define its starting measurement point (generation, database commit, server broadcast or client receipt). Generation-to-client-receipt is the conservative design target, not an explicitly defined organizer measurement protocol.

**Status:** Proposed timing convention; test methodology should specify observed timestamps and measurement assumptions.

## Tool names (I09)

**Om.** Asked what the tool names question even meant.

**Claude.** The rules page did not settle it and the brief lists none. Suspects generic template wording; asks organizers for clarification if needed. Keep endpoint names exact and do not invent supposed official tool names; this need not block the build.

**ChatGPT.** Confirmed the saved submission checklist wording and absence of mandated AI function names in the supplied problem statement. In an AI application, tools might be internal functions called by a model, such as `get_top_scorer`, `get_match_score`, `get_player_statistics` or `get_recent_deliveries`. These are illustrative, not competition-mandated names. A generic checklist across tracks is a plausible explanation, not a verified fact. Choose sensible internal names, preserve explicit HTTP/WS contract names and ask the organizer only if necessary.

**Status:** No explicit required LLM tool names established; non-blocking ambiguity.

# 8. AI cost and the meaning of M6

**Claude — initial risk.** One LLM request per delivery at three-second cadence produces 28,800 requests per day. Provider quotas may make this infeasible. At the approved 2.7-second cadence, roughly 32,000 per day, 22 per minute, or 1.28 million over an illustrative 40 days. This is one shared commentary stream, not per spectator.

**Om.** Wants to avoid a million-plus external calls and paying for an almost unattended competition demo. Raised free models (including an uncertain reference to ChatGPT's “Luna”, Gemini Flash-class models) and requested verification of whether caching is permitted. Would favor hybrid generation if the brief reasonably allows it.

**ChatGPT — brief interpretation.** M6 demands a line of AI commentary per ball, derived only from ball data, without blocking the feed. The architecture calls for an LLM. Neither the supplied M6 wording nor the saved brief explicitly dictates distinct or fresh inference for every ball, exact inference timing, permanent storage of all commentary or bans caching/reuse/batching. AI-generated reusable templates combined with cached or fresh inference are defensible, provided each line remains grounded in the corresponding delivery. Purely handwritten templates described as AI-generated would be much harder to defend. Organizer acceptance of pre-generated or cached AI lines is not confirmed; the word “live” in the app and mandatory per-ball AI requirement remain relevant. This is architectural flexibility, not permission to misrepresent AI usage.

**ChatGPT — free model assessment.** Free chatbot access does not automatically imply free API access. Selected Gemini Developer API models have a free tier and Groq offers a free plan with model-specific limits. OpenAI API billing is separate from ChatGPT subscriptions. The exact model referred to as Luna was not identified or verified. Free tiers and account quotas change; verify actual model availability, project request/token quotas, billing behavior and rate limits before selection. Gemini or Groq were suggested initially as practical candidates for lightweight tasks; no provider was selected. References discussed: [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing), [Gemini rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [AI Studio quota view](https://aistudio.google.com/rate-limit), [Groq rate limits](https://console.groq.com/docs/rate-limits).

**Claude — later rate-limit clarification.** Reported approximate free-tier daily quotas of 20 calls for Gemini Flash and 500 for Flash-Lite, and 100 per day per Groq chat model (it noted unclear table labelling). Free ChatGPT access is not an API entitlement. Claude suggested checking the actual project dashboard.

**ChatGPT assessment.** Treat the quoted figures as provisional, not verified limits. Model-specific request, token and project quotas can differ. Provider and quota verification is deferred to implementation, as Om requested.

**Status:** Cost avoidance and hybrid preference are clear user priorities; cached-generation compliance and chosen provider/account quotas remain open.

# 9. Commentary options brainstormed (brief reference)

ChatGPT explored the following options before Om proposed demand-driven activation. This is the short record of that brainstorm, not a list of requirements.

- Pre-generate many AI-written variants of supported cricket outcomes (dot, singles, boundary, six, extras, dismissal types); insert only verified names/facts at runtime. Near-zero ongoing calls and instant output; M6 interpretation uncertainty.

- Cache AI output using deterministic keys for all relevant delivery characteristics, not embeddings or a vector database. Generate missing patterns on demand; reuse only when the facts match. The key must cover every condition the line depends on.

- Batch multiple real deliveries into one request, returning a separate line per delivery. Ten deliveries per request gives 3,200 requests/day instead of 32,000 but the earliest line may wait about 24.3 seconds before inference. Request reduction does not proportionally guarantee output-token cost reduction.

- Precompute a small private future delivery buffer and generate batched commentary before scheduled publication. This reduces visible delay but introduces future-result confidentiality, prediction fairness, admin-command invalidation and restart recovery complexity. Settlement/public access must depend only on released deliveries.

- Self-host a small language model: no external per-request cost, but infrastructure, throughput and continuous reliability costs remain.

- Hybrid routine cached AI lines plus occasional fresh contextual generation, bounded by budget. The initially mentioned important events included wickets, innings endings and match-winning deliveries.

ChatGPT initially favored a pre-generated library, deterministic caching, batched cache-miss generation, fallback during provider failures and selective fresh generation. If organizers insist on fresh inference for every ball, batching (potentially ahead of release) is an alternative, subject to its risks. Om subsequently focused on conditional, hybrid commentary rather than these alternatives independently.

# 10. Om's demand-driven hybrid commentary architecture

**Om's proposal.** The cricket simulator should remain continuously active even when nobody watches. Fresh AI commentary could activate only if a real WebSocket connection exists. A stronger cost-saving variant enables commentary inference only when somebody actually opens a dedicated AI commentary tab/component, rather than when anybody opens the scoreboard.

Om proposed allowing a small loading delay on entry to that tab, displaying a spinner or “generating/retrieving AI commentary”. When the first spectator opens it, send one batch for the deliveries already played in the current innings. Backfill could itself be hybrid: use deterministic templates for many events and invoke AI for a subset of events, then generate live lines while the spectator stays subscribed. Om considered optional randomized refresh so the same class of event sometimes receives a cached/template line and sometimes receives a fresh AI line; does not want to overengineer this and regards randomization as optional. Stop generating fresh AI lines when no one is using commentary. Om questioned whether there is any need to persist every AI interpretation across every previous match and innings, and suggested avoiding such calls when nobody was watching.

**ChatGPT assessment and refinement.** Demand-driven generation (lazy inference) is the key practical optimization. Distinguish a generic WebSocket spectator connection from an explicit commentary subscription. Prefer the latter for fresh inference, but keep a grounded AI-generated cached line associated with every delivery, even during idle mode, to better meet M6.

Proposed processing flow:

1. Simulator generates the canonical ball on its existing 2.7-second cadence. Commit it, then broadcast it immediately, independently of AI availability.

2. Assign an AI-generated, cached, factually compatible line to every delivery. Use a deterministic template identifier and canonical data to render it. Do not introduce unsupported shot direction, intent, score or wicket details.

3. With no commentary subscribers, use cached lines only; no ongoing external inference.

4. On entry to commentary, display cached lines for the current innings immediately rather than blocking the user behind an LLM request. A loading/refresh state can accompany optional asynchronous enrichment.

5. Optionally batch selected already-played deliveries to produce fresher lines. Then generate selective fresh commentary within budget for incoming deliveries.

6. All subscribers share one generation pipeline and one commentary result per ball. Fifty viewers must not multiply provider calls by fifty.

7. Stop fresh generation when the last subscriber leaves; a grace period is optional to avoid subscription churn. Keep simulator and non-commentary realtime features running.

8. Isolate provider errors/timeouts and bound retries so the delivery stream never stalls. Use explicit fallback/provenance where necessary rather than falsely claiming a handwritten line is fresh AI output.

**Important distinction:** Om's initial lazy-only concept could result in no AI line existing for unattended balls. ChatGPT's refinement assigns cached AI-derived lines to all balls and gates only fresh inference. This is a substantive design difference, driven by the mandatory per-ball commentary wording. Both would save external requests, but the latter is more defensible under the brief.

**Illustrative savings discussed:** At 32,000 deliveries/day and 40 days, unconditional individual inference requires 1,280,000 requests. If commentary is watched only 30 minutes/day, fresh inference for every watched delivery would be about 26,667 calls total. If fresh inference is used for 10% of watched deliveries, about 2,667 calls (99.8% fewer than unconditional per-ball inference). These figures are hypothetical and exclude library creation, cache misses/backfill, moderation and Ask. Actual savings depend on usage, refresh selection and quotas. No claim that these patterns have yet been implemented or measured.

## Later clarification — activation, batching and final commentary

**Claude — revised direction.** Activate commentary when a spectator connects to WebSocket, not only after clicking a separate commentary tab. An evaluator could interpret a spinner or absent commentary as missing functionality. Generate once, share with everyone. Batch one request per over rather than one per ball, approximately three calls/minute at a three-second cadence. Claude estimated 500 requests would cover about 2.5 hours of watched play. Keep a bank of AI-written lines by delivery type, use it when nobody is watching, when quota is exhausted, or when fresh inference is late; it replaces handwritten templates and makes randomized freshness unnecessary. Document the bank because evaluators may still interpret it as templating.

**ChatGPT assessment at that point.** WebSocket activation is simpler and reduces the risk of evaluators overlooking commentary. At 2.7 seconds a normal six-delivery over takes about 16.2 seconds, approximately 3.7 requests per minute if batching once per over; 500 such calls would cover about 2.25 hours of full six-delivery overs, ignoring extras, partial overs and overhead. The earliest delivery in an over would wait 13.5 seconds after its generation even before an end-of-over request, hence the earlier recommendation to show an immediate cached line and optionally enrich it later.

**Om — latest direction.** Approves demand-driven hybrid commentary. When nobody is watching, the simulator must still assign AI-derived pre-generated/regenerated-bank lines; avoid fresh external inference. Activation may be a commentary-tab opening or a real WebSocket connection; Om leans toward the simpler, more reliable WebSocket trigger, but expressly leaves both possible. Once activated, only subsequent eligible deliveries should trigger fresh AI generation; continue using pre-generated lines for ordinary events and use fresh AI selectively for events that benefit from it. The criteria for which event types qualify, the applicable budget and selection mechanics are open. Wickets, innings endings and winning deliveries were earlier illustrative candidates, not an approved exhaustive set.

**Om — rejects retroactive enrichment.** Do not change commentary after it has already been submitted or shown to a fan. The earlier proposal to replace a visible cached line with fresh commentary, or batch-enrich previously displayed deliveries, is rejected. Preserve one final, stable commentary line per delivery; subsequent spectators/reconnects see the same line. The earlier tab-open historical batch idea is not authorization to rewrite published lines.

**Implementation-planning implication (ChatGPT):** A selected live delivery can have a brief pending commentary state independent of the canonical ball broadcast, then receive either one validated fresh line or one cached fallback at a bounded deadline; once published, neither a late provider response nor a retry overwrites it. Whole-over batching for fresh lines remains a Claude proposal, not an approved mechanism: if used, it must avoid visible retroactive rewriting and preserve M6's per-ball coverage. Decide how to reconcile freshness, latency and cost before implementing.

**Status:** Om approves the demand-driven hybrid direction with AI-derived idle commentary, selective future fresh inference, and no retroactive enrichment. WebSocket activation is preferred but tab-triggering is still an option; event-selection rules, batching, fallback deadlines and precise activation mechanics remain open.

# 11. Commentary retention, idempotency and cost boundaries

**Om.** Unattended historical matches likely do not need freshly generated commentary and maybe do not require every prior AI interpretation to be persisted. A current-innings batch plus live updates could be sufficient for the active viewer.

**ChatGPT.** M6 specifies a line per ball but the storage list does not explicitly demand storing full commentary text indefinitely. Recommend retaining the selected commentary association: for cached content, store template ID/version plus canonical ball facts or equivalent stable rendering information; for fresh inference, store the produced text. This avoids repeat calls on revisit or reconnect, permits consistent history/replay and is straightforward to explain. Storage is not necessarily the main expense; repeated inference is. The retention decision in section 5 still applies independently to canonical delivery history.

Existing invariant catalogue excerpts checked earlier include eventual exactly-one visible commentary record or explicit fallback status for each accepted ball, no blocking of ball commit/WS, grounding, inability to mutate scores, provider failure isolation, retry idempotency, and no fabricated player/extra facts. Treat these as verification context to reconcile with any final architecture, not as permission to weaken M6. Earlier discussions considered upgrading a cached line; Om subsequently rejected any replacement of already-published commentary (section 10). Preserve exactly one stable visible line per delivery, including after retries or reconnects.

**Additional budget controls ChatGPT raised:** configurable daily budget, bounded timeouts/retries, shared requests/results, graceful degradation, no generation on reconnect solely because a new viewer appeared, and compact inputs. Ask should run only when actually invoked. These controls protect free quotas even if the demo sees unexpected use.

**Claude — subsequent clarification.** Keep commentary only as long as its corresponding ball. **ChatGPT assessment:** agree with coupling commentary retention to ball retention rather than maintaining an independent lifecycle; the decision about how long to retain canonical balls themselves remains unsettled. This is an assistant recommendation, not a separate explicit entrant retention approval.

**Status:** Retention and representation are unsettled; do not infer that all old balls can be deleted just because commentary inference is lazy.

# 12. Chat moderation, profanity censorship and product tone

**Om's proposal.** Profanity is not equivalent to harassment. A passionate fan might drop an F-bomb in an otherwise positive/normal message. Rather than rejecting the entire message just because it contains a curse word, censor specific words with a playful replacement, such as colorful hearts, flowers or cricket-themed bat/ball/wicket symbols, analogous to chat filters in Steam, Among Us or Clash of Clans. These are examples of the desired behavior, not a request to copy those products. Use regex/normalization or an existing profanity library to catch repeated letters and obfuscated spellings, rather than build everything from scratch. For truly abusive messages, such as bullying or harassment, block them and consider light cricket-themed product copy (“Message redacted because the fan was a little too passionate for cricket”). Om questioned which messages should trigger AI in a multi-pass architecture: if every deterministic pass is followed by AI, it does not save much on AI. Given the low expected chat volume, Om also considered using AI for all valid requests instead of overengineering a classifier-trigger policy.

**ChatGPT assessment.** Distinguish normal criticism/banter, non-abusive profanity and actual abuse. A bare profanity filter cannot reliably recognize abuse without curse words or harmless profanity without context. M5 explicitly mandates AI moderation blocking abuse with HTTP 422.

Examples discussed:

- “What a fucking incredible six!” is profanity but not targeted abuse; censor the word and preserve the meaning.

- “You are worthless and nobody wants you here.” can be abusive without profanity.

- “That was a terrible bowling decision.” is legitimate criticism; allow.

**Proposed four-stage pipeline:**

1. Deterministic validation first: authentication, nonempty text, permitted length, existing server-side rate limit (five messages per ten seconds). Invalid or excessive requests should not consume inference.

2. AI classifies the original valid, uncensored text using context, returning one of `ALLOW` (normal chat, criticism or banter), `CENSOR` (non-abusive profanity) or `BLOCK` (targeted harassment, bullying, threats, hateful or other prohibited abuse). Classifying original text avoids masking abuse before the AI sees it.

3. The server enforces the structured classification. For censoring, use deterministic word-position detection/replacement, not arbitrary LLM rewriting of messages or direct LLM database privileges. A library can handle normalization and repeated-letter variants; test its limitations. If a result cannot be safely enforced, do not pass through unmoderated content.

4. Persist and broadcast only allowed or appropriately censored chat. Block abuse with HTTP 422 and no public persistence/broadcast of the rejected message. The classification must apply to the actual submitted text.

**Product feedback.** ChatGPT suggested returning a private message to the sender, e.g. “That delivery was a little too aggressive. Keep the banter sporting.” A public “message redacted” placeholder for each rejection could let spammers flood the live feed with moderation notices. Example accepted censored message: “What a [cricket-symbol replacement] incredible six!” The exact symbols, replacement scheme and copy are optional product refinements, not requirements.

**Cost recommendation.** Use AI for every valid admitted chat submission initially, since chat is on-demand and the demo likely has low actual volume. Deterministic validation saves calls from invalid/rate-limited submissions. Obvious abuse can potentially be rejected before inference, but a profanity match alone must not mean abuse. A complicated confidence-based bypass for other messages is premature at this stage. Exact-message moderation caching, a global AI budget and timeout/fail-closed handling were also discussed. If the provider is unavailable, temporarily reject messages that cannot be safely moderated; do not default to accepting them unmoderated. Any cache must respect relevant moderation context and policy version.

**Candidate JavaScript/TypeScript libraries discussed; not tested or selected:**

- [Obscenity](https://www.npmjs.com/package/obscenity): initial ChatGPT preference; customizable transformations and dictionaries, potential repeated-letter and obfuscation support.

- [2Toad Profanity](https://github.com/2Toad/Profanity): candidate for multilingual dictionaries, censoring and Unicode-aware word boundaries.

- [AllProfanity](https://github.com/ayush-jadaun/allprofanity): candidate for normalization, obfuscation detection and position-aware censorship.

Test English, Hindi (Devanagari) and Romanized Hindi plus word-boundary false positives and repeated letters. No dictionary or library should be assumed exhaustive. Library capabilities and maintenance suitability should be verified before implementation.

## Later updates — moderation decisions and message presentation

**Om — clarified initial intention.** Originally meant a public redaction placeholder in the chat room marking that a named user sent something and it was redacted for being too passionate. Reconsidered because the brief requires abuse to be rejected, not published. Om's revised direction: reject abusive content completely; it should not enter the chat database, be broadcast, or create a public placeholder. Return HTTP 422. The sender alone receives a dismissible moderation notification displayed inside their own chat interface, explaining rejection (e.g., a sporting reminder). This is client-side feedback, not a saved chat message or public redaction entry.

**Claude — subsequent recommendation.** Rate-limit first, make one AI classification call yielding allow/block and any words to mask; if allowed, mask AI-identified words and any library matches, then save and send. Abuse must return HTTP 422 and never reach the room. Use Obscenity's repeated-letter normalization instead of reinventing regex filtering. Claude noted its standard list is English and Hinglish abuse may depend on AI. If moderation provider fails, try a secondary provider; if both fail, reject with HTTP 503. Separate moderation and Ask from commentary using different models to avoid exhausting their quota.

**ChatGPT assessment.** Allow/block with masking metadata can be a simpler wire representation of the earlier three-category policy. Validate AI-supplied masking positions/tokens against the original message and preserve non-offensive text. Reuse filtering libraries subject to actual coverage tests; a different model does not necessarily isolate quotas if they are shared at project/account level. Verify actual quota separation during implementation. Provider fallback must be bounded and fail closed; distinguish known abuse (422) from temporary moderation unavailability (503).

**Om — latest explicit direction.** Inclines toward ChatGPT's original semantic policy: AI determines whether the message is abusive/harassing and blocks that content outright; distinguish non-abusive profanity from harassment, allow the former as conversation but censor the detected profane spans. Ask the AI to identify where profanity occurred in the original message so the server can censor those words without discarding the entire message. Word masking is an extension; the central policy is context-sensitive abuse rejection vs permitted non-abusive profanity. Exact response schema (three statuses or allow/block plus masking metadata), replacement symbols, additional library matches, provider fallback and quota mechanism are implementation choices, not yet finalized. No library or quota verification requested during this planning update.

**Status:** Om approves the core distinction between abuse/harassment (block, HTTP 422, no persistence/broadcast, sender-only dismissible in-chat notification) and non-abusive profanity (allow with censorship of AI-identified spans). Exact schema, library, censoring representation and provider implementation remain open.

# 13. Ask the Match

This is not a new major design discussion in this conversation, but it is relevant to AI usage.

**Brief:** Respond to queries such as top scorer using stored data, never invent numbers, and refuse questions the available data cannot answer.

**ChatGPT:** Unlike commentary, Ask is user-triggered. Only invoke AI when a valid authenticated user submits a question; retrieve authoritative match statistics, do not let the model invent them, and bound request budget and retries. No additional proposed function names are mandatory; use sensible internal tools if needed. Existing invariant references include match-scoped facts, coherent snapshots, no prompt-injection override and safe failure when providers are unavailable.

**Status:** No additional Ask design decision was approved in this discussion.

# Hosting — always-live simulator

**Claude — additional risk.** A host that sleeps when idle will stop the delivery simulator, violating the always-live demo requirement.

**ChatGPT assessment.** Always-on operation is a mandatory infrastructure selection criterion. The canonical feed must remain active even with no connected spectators; commentary inference may be idle but the simulator may not.

**Om — fallback proposal.** If suitable always-on hosting cannot be obtained, consider running an automated local curl request against the deployed URL/API to keep it from becoming dormant. This is a proposed contingency, not a verified hosting solution or an implemented task.

**Implementation-planning caveat (ChatGPT):** Periodic HTTP requests may not prevent every hosting platform's suspension and can stop if the local computer sleeps, loses internet or shuts down. Verify the provider's idle behavior, terms and availability guarantees before relying on keep-alive traffic; prefer a genuinely supported always-on worker. No provider has been selected, no keep-alive is scheduled and no infrastructure has been changed.

# 14. Remaining decision register for the next discussion

- **Internal identity:** Persistent cycle or equivalent match-instance identity plus monotonically increasing demo delivery sequence. Both assistants support; confirm exact schema/lifecycle if not already decided.

- **Prediction request:** Om opposes optional cycle in the request and prioritizes the exact documented three-field payload. Resolve this with Claude/implementation agent, preserving the internal cycle and documenting residual stale-request ambiguity; client resync remains useful.

- **Opening-over prediction windows (P03):** Two-window architecture approved by Om; 15-second breaks rejected for continuous-feed compliance risk. Document alternative and rationale in ARCHITECTURE.md. Determine precise opening/initialization exception and unequal window behavior during implementation planning.

- **Delivery retention (D05 / W05):** Decide full retention through January 31 versus Claude's two-hour data-type policy. Measure storage and account for old replay cursors before pruning.

- **Leaderboard:** Confirm whether to extend previous match-scoped behavior with an all-time tab and whether the mandatory endpoint default must stay match-specific or change. Keep player points traceable to settled predictions.

- **Realtime measurement (W07):** Confirm generation-to-client timing target, commit-before-broadcast, asynchronous commentary and 50-client test.

- **Tool names (I09):** No specified AI function names in the supplied problem statement; preserve exact endpoint contract, document non-blocking ambiguity if needed.

- **Commentary M6 compliance:** Demand-driven hybrid approved in principle; use AI-derived cached lines while idle, fresh calls only for subsequent selected events when active, never replace published commentary. WebSocket trigger preferred but commentary-tab remains an option. Resolve M6 caching interpretation, selection criteria, batching, deadlines and persistence representation.

- **AI provider:** Verify free-tier account/model quotas, billing, isolation between commentary and moderation/Ask, and secondary-provider fallback during implementation; figures quoted by Claude are provisional.

- **Moderation:** Abuse/harassment blocked with 422, not persisted/broadcast, private dismissible notification in sender's chat. Allow non-abusive profanity with AI-identified spans censored. Resolve classification schema, library, masking UI, bounded secondary-provider/503 handling and quota isolation in implementation planning.

- **No bots:** Both assistants recommend an honest empty leaderboard instead of synthetic users.

- **Always-live hosting:** Select an always-on platform; Om proposed local automated curl as a contingency, subject to checking actual host behavior and terms. Simulator must remain running independently of spectators.

- **Documentation:** Claude proposed recording actual chosen rules in ARCHITECTURE.md. Once Om approves individual decisions, reconcile them with the latest decision registry, mandatory requirements and invariant catalogue before making PR changes. Keep settled rules distinct from unresolved interpretations.

This conversation records explicit product-direction approvals and rejected alternatives where stated, but gives no authorization to implement, commit, push or merge. Verification of provider quotas, host behavior, library suitability, and actual implementation is deferred until implementation planning.
