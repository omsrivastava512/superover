# Krikbuzz Live decision registry

Started 21 December 2026 IST · Private working record · Full Stack Developer, Build

Use the ID in discussion, for example “D04 — choose 2.7 seconds.” Start with [the product decisions](#product-decisions). Search for `· OPEN ·` to find pending questions. Group headings link each question to its evidence and affected checks.

## Sections

- [Step 2 comparison](#step-2-comparison) · [Product comparison](#product-comparison) · [Acceptance comparison](#acceptance-comparison)
- [Cricket edge-case matrix](#cricket-edge-case-matrix) · [Decision batch](#decision-batch)
- [Entrant instructions](#entrant-instructions)
- [Organizer questions and permissions](#organizer-questions-and-permissions)
- [Product decisions](#product-decisions)
- [Product scope and experience](#product-scope-and-experience)
- [Cricket and simulation](#cricket-and-simulation)
- [Predictions and ranking](#predictions-and-ranking)
- [Accounts and interfaces](#accounts-and-interfaces)
- [Realtime delivery and replay](#realtime-delivery-and-replay)
- [Chat and moderation](#chat-and-moderation)
- [AI behaviour and cost](#ai-behaviour-and-cost)
- [Architecture and operations](#architecture-and-operations)
- [Verification and delivery](#verification-and-delivery)

## How to resolve a decision

- Keep one entry per question. When the entrant makes a decision, update that entry in this file immediately. Change OPEN to RESOLVED and replace the pending line directly below the question with the exact choice, conditions, date and who decided. Include the reason if given.
- A suggestion, an assumption and a research recommendation all remain OPEN. If only part is settled, split the remainder into a new ID. For a disputed external fact, record the evidence needed. Only an authoritative source can settle what the organizer requires.
- If a decision changes, keep the earlier wording and date beneath the new decision as history. Reopen affected entries and identify affected acceptance checks. Keep IDs stable. Append newly discovered questions under the relevant heading.
- RESOLVED records a decision within its stated scope. It does not prove implementation, compliance, test success or permission to perform a separate action. The initial resolved entries record the entrant’s instructions from this conversation on 21 December.
- Keep this file and the participant archive out of public submission materials unless separately reviewed and approved. Do not record credentials, private links or tokens here.

## Sources and navigation

- **Brief** — [participant dashboard transcription](India_AI_Open_Round_2_Krikbuzz_Live.md), checked against the saved portal. Lines 36–67 define architecture, exact interfaces and M1–M7. Lines 69–114 and 130–162 cover scoring, submission and FAQ. Those explicit requirements stand without a vote.
- **Step 2** — [two independent readings and AC01–AC58](ROUND_2_STEP_2_REQUIREMENTS.md). The checks are proposed. This registry tracks subsequent decisions. The historical analysis stays intact.
- **Rules** — [public rules](https://acciojob.com/aiopen/rules) §§02, 04–06 and 08 and [event timeline](https://acciojob.com/aiopen), as reviewed on 21 December.
- **Research** — [feasibility notes](<file:///C:/Users/HP/Documents/ChatGPT/AI%20Delivery%20Research/readiness/ROUND_2_RESEARCH_FINDINGS.md>) and [preparation runbook](<file:///C:/Users/HP/Documents/ChatGPT/AI%20Delivery%20Research/readiness/ROUND_2_ACTION_PLAN.md>). Local references only. Sizing examples and provider terms need verification before reliance.
- **Discussion order** — settle product behaviour, then access and contracts, then feasibility and architecture, then test and release choices. Budget or eligibility can block a design earlier.

## Entrant instructions

Conversation · Scope of decisions already made. See the separate organizer questions below.

### U01 · RESOLVED · Which deadline governs our planning?

**Decision** — Plan for 26 December 2026 at 11:59 PM IST. This is the entrant’s final instruction after discussing both dates. *(Entrant, 21 Dec 2026 IST)*

### U02 · RESOLVED · Should we contact the organizers?

**Decision** — Do not contact the organizers for clarification. Preserve outstanding uncertainties. *(Entrant, 21 Dec 2026 IST)*

### U03 · RESOLVED · When should the repository become public?

**Decision** — Keep the repository private during development. Make it public for submission, before sending the links. Publication requires separate authorization. *(Entrant, 21 Dec 2026 IST)*

### U04 · RESOLVED · How should commits be scheduled?

**Decision** — Follow the actual work as it happens. The entrant will manage the timing. No fixed daily schedule was agreed. *(Entrant, 21 Dec 2026 IST)*

### U05 · RESOLVED · How extensively may we use AI for development?

**Decision** — The entrant wants extensive AI assistance and takes responsibility for understanding the work. A separate Codex review was approved for Step 2. Opus was an option, not a requirement. *(Entrant, 21 Dec 2026 IST)*

### U06 · RESOLVED · What is the entrant’s position on reuse?

**Decision** — The entrant is willing to reuse personal code and npm libraries and accepts responsibility. Eligibility of specific material remains open under R05–R07. *(Entrant, 21 Dec 2026 IST)*

### U07 · RESOLVED · May development begin?

**Decision** — No. Continue requirements and decision work only. Wait for approach approval and specific authorization before building, creating a repository or modifying Git. *(Entrant, 21 Dec 2026 IST)*

### U08 · RESOLVED · Where should decisions live?

**Decision** — Maintain this single registry in requirements/. Mark each decided question resolved and put its exact decision immediately beneath it. *(Entrant, 21 Dec 2026 IST)*

## Organizer questions and permissions

Rules · Brief lines 5–28, 69–114, 130–162 · U01–U07. These questions remain separate from entrant preferences.

### R01 · OPEN · Which submission cutoff officially controls?

**Decision** — Pending.

**Discussion** — Rules give 26 December, dashboard and FAQ give 27 December at 11:59 PM IST. Event timeline also says 27 December. U01 governs planning.

### R02 · OPEN · When does the interview start and close?

**Decision** — Pending.

**Discussion** — After submission, one attempt, camera and mic, allow 20 uninterrupted minutes. Immediate start, separate cutoff, recording and retention are unspecified. No separate video upload appears in the reviewed materials.

### R03 · OPEN · What qualifies as commits across five days?

**Decision** — Pending.

**Discussion** — The portal also lists 21–27 December. Exact qualifying days, count and effect of squashing are unclear. Preserve genuine history.

### R04 · OPEN · Is private development permitted throughout the build?

**Decision** — Pending.

**Accepted entrant policy** — Private development; make public before submission only with separate authorization. Organizer permission for private development remains unverified. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Public GitHub access at submission is explicit. Earlier visibility timing and boundaries on sharing before submission are unclear.

### R05 · OPEN · Can previously written personal code be reused?

**Decision** — Pending.

**Accepted entrant policy** — Fresh project-specific implementation; reuse knowledge, patterns and conventions, not previously written project-specific implementations. Organizer treatment of personal-code reuse remains unverified. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Fresh in-window work is required. The organizer prohibits copied or shared code. A new commit date alone cannot establish eligibility. Keep prior code out pending a supported interpretation.

### R06 · OPEN · Which libraries, templates, snippets, assets and licenses are acceptable?

**Decision** — Pending.

**Accepted entrant policy** — Allow standard licensed dependencies and licensed UI assets, checking provenance and licensing. Avoid complete cricket-app templates, copied implementations and unlicensed assets. Specific contest eligibility remains unverified. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Distinguish normal published dependencies from imported implementations. Check provenance, license obligations and contest compatibility per item before adoption.

### R07 · OPEN · Which preparation materials may carry over?

**Decision** — Pending.

**Accepted entrant policy** — Reuse and revalidate planning artifacts, concepts, designs and contracts; distinguish them from executable implementation. Organizer boundaries remain unverified. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Procedural learning is the conservative option. Decide separately about prompts, instructions, tests, generated scaffolds and reference projects.

### R08 · OPEN · What may be shared with AI services or others?

**Decision** — Pending.

**Accepted entrant policy** — Extensive AI-assisted research, architecture, implementation, testing, debugging and review; understand and defend code. Do not share credentials, secrets or personal data. Disclose only explicitly required AI usage; attached brief line 112 requires a README AI usage log, so use a concise factual tool/task summary rather than an exhaustive prompt history or contribution percentage. Remaining organizer/provider boundaries unverified. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Any AI tool is allowed for building. Solo work still applies. Define permitted inputs, retention, agent access and disclosure boundaries for the brief, source, private files and user content.

### R09 · OPEN · Which repository qualifies as fresh?

**Decision** — Pending.

**Discussion** — Existing local master had no commits or remote at preflight. Local creation metadata alone cannot establish GitHub eligibility. Decide whether to use it or a separate clean location and verify creation after unlock.

### R10 · OPEN · May paid infrastructure be used?

**Decision** — Pending.

**Discussion** — The FAQ mentions free tiers. No authoritative host list or explicit paid-route ruling was supplied. Evaluate eligibility separately from affordability.

### R11 · OPEN · How are optional points distributed?

**Decision** — Pending.

**Discussion** — Core totals 100. Bonus up to 30, project capped at 100. Individual awards, stacking, G1/G2 credit and any prize ranking differences are unclear.

### R12 · OPEN · What changes are allowed after submission?

**Decision** — Pending.

**Accepted entrant policy** — Freeze implementation after submission; retain operational recovery, no new features. Exact organizer post-submission change permissions unverified. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Links lock. One inaccessible-link correction is stated. No general edit window is established for code, deployments or fixes.

## Product decisions

Step 2 D01–D15 in original order. Every default below awaits approval. Check D04, D12 and D14 against the competing research proposals.

### D01 · RESOLVED · What match format should the demo use?

**Decision** — Use a short synthetic match: one innings per team, maximum five overs (30 legal balls) per innings, with 11 players per side. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Two innings of five overs each offer a short viewing cycle. At 2.5 seconds per delivery, 60 legal balls take about 150 seconds without extras.

### D02 · RESOLVED · Which cricket rules should we simulate?

**Decision** — Document the limited supported cricket ruleset: six legal balls per over; legal bat runs 0/1/2/3/4/6; wides, no-balls (including supported bat-run combinations); legal bowled, caught and LBW wickets. Use Option A as the baseline: the simulator and scoring engine share the implemented delivery-outcome set (S02). Byes, leg-byes and complex extras are valid cricket but not supported in the baseline; Option B is a possible later scorer-only extension, not baseline scope or an organizer requirement. Exclude run-outs, stumping, other dismissal types, free hits (including flag-only support), Super Overs, DLS and other tournament-specific mechanics. Do not claim full cricket simulation. *(Entrant, 22 Dec 2026 IST; scope revised 23 Dec 2026 IST, Batch 6A.4)*

**History (22 Dec 2026)** — Earlier decision classified byes and leg-byes as scorer/validation fixtures only. The 6A.4 approval supersedes that requirement: do not build unused valid-outcome handling merely to test it.

**Discussion** — Six legal balls per over, wickets, wides, no-balls, extras and individual batter records. Define the supported subset in S01–S05.

### D03 · RESOLVED · When does an innings finish?

**Decision** — Finish an innings at 30 legal balls, ten wickets, or (chase only) the target being reached. Declare a tie for equal completed totals; no Super Over. Incomplete-over prediction settlement remains D09. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — At the over limit, all out or a successful chase. Define ties and incomplete overs separately.

### D04 · RESOLVED · How often should deliveries be generated?

**Decision** — Target 2.7 seconds per delivery (32,000 deliveries/day). The brief explicitly requires at least one ball every three seconds: three seconds is the maximum gap, not the timer target. Reduce to 2.5 seconds if necessary for measured compliance. This design choice is not evidence of compliant live intervals. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Step 2 proposes 2.5 seconds, 34,560 deliveries/day. Research models 2.7 seconds, 32,000/day. More scheduling margin costs more AI and storage. Maximum gap remains three seconds.

### D05 · OPEN · What resets when demo loops?

**Decision** — Pending.

**Batch 4–6 discussion update** — Deferred explicitly. Discussed automatically looping under the same demo identifier and exposing the two most recent completed matches. No retention policy is approved: distinguish visible scorecard/leaderboard history from actual persisted delivery retention, since deleting balls could violate mandatory replay. The recommendation to expose two prior matches while retaining every delivery is not approved. Sequence and lifecycle choices remain subject to D05 and the replay discussion; S07/S08 govern immediate transitions and durable restart. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Start the next game automatically under demo. Reset current score, keep history and continue increasing seq across loops and restarts.

### D06 · RESOLVED · When may a fan predict or edit?

**Decision** — During a normal innings, open predictions for the upcoming over at the beginning of the preceding over. Allow one immutable accepted prediction per fan per over; no changes after acceptance. Opening-over windows across innings and match boundaries remain OPEN under P03. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Offer only the next over. First accepted choice is final. Editing before lock is an alternative consistent with one stored prediction.

### D07 · RESOLVED · What locks the prediction window?

**Decision** — Lock predictions when the first delivery of the target over starts, including a wide or no-ball. Enforce on the server and serialize the race atomically with the simulator (P04), not merely in the UI. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — First delivery including a wide or no-ball. Waiting for the first legal ball gives fans information about runs already scored.

### D08 · OPEN · What counts toward the bucket and which misses earn three points?

**Decision** — Pending.

**Batch 4–6 discussion update** — Exact predictions earn 10 points (brief). Extras count toward the actual team total (D09). Symmetric adjacent scoring vs directional adjacent scoring is undecided: symmetric gives a middle-bucket pick a minimum 3 points; directional scoring removes the guarantee but biases prediction choices. The brief's '3 for the next one' is ambiguous. Do not set adjacent payout yet. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Include extras. Propose 10 exact, 3 for either adjacent bucket, 0 otherwise. If actual is 11+ and prediction is 6–10, symmetric scoring gives 3. Only rewarding the bucket above the actual gives 0.

### D09 · RESOLVED · What happens to an unfinished over?

**Decision** — Settle every started over using its actual total team runs including extras, even if the innings terminates early because of a successful chase or all-out. Settle completed overs normally. Only legal deliveries advance the over count. Void only predictions for an over that never starts. Anticipating an early innings ending is a legitimate strategy. D08 remains open for the points awarded. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Void it without points if the innings ends before six legal balls. Alternative is scoring actual runs at early closure.

### D10 · RESOLVED · How long does the leaderboard last?

**Decision** — Each match has its own independent leaderboard. Points do not carry forward to the next match. Historical leaderboard visibility and retention remain dependent on D05; tie-breaking and participation remain P07. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Reset points per game, retain previous results. A cumulative demo leaderboard changes the meaning of rank.

### D11 · OPEN · Which actions require login?

**Decision** — Pending.

**Batch 4–6 discussion update** — Guests, fans and admins may read the scoreboard, leaderboard and fan chat; predictions, chat posting and Ask are authenticated-fan-only; simulation admin-only; server-side enforcement. Whether guests may access AI commentary is deferred pending architecture and cost. Evaluator admin credential delivery is still I02. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)* **Update 27 Dec 2026 IST:** admins also have fan capabilities (I01).

**Discussion** — Public match viewing, scores, commentary, history, subscription and leaderboard. Require fan login for predictions, chat posting and Ask. Anonymous Ask is unresolved.

### D12 · OPEN · Which messages count toward five in ten seconds?

**Decision** — Pending.

**Discussion** — Step 2 counts accepted messages per fan per match in a rolling window. Research counts admitted attempts including abuse and timeouts to limit AI usage. Four accepted plus one blocked produces different sixth-send behaviour.

### D13 · OPEN · What should happen during AI failure?

**Decision** — Pending.

**Discussion** — Keep balls flowing, recover missing lines, withhold unmoderated chat and show Ask unavailability. Distinguish an outage from an unsupported question.

### D14 · OPEN · What does authorized simulation do?

**Decision** — Pending.

**Batch 4–6 discussion update** — Defer final semantics pending an independent assessment from Claude; the brief specifies admin-only but does not define the effect. Options: advance one delivery via the existing pipeline (tentative entrant preference only), start/resume idempotently, or simulate an entire match. No option approved. Preserve S08's single-advancer guarantee and server-side admin authorization. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Step 2 advances one delivery. Research proposes ensuring the simulator is running, with no extra ball on repeat. Neither should erase history or spawn another scheduler.

### D15 · OPEN · When may optional features enter scope?

**Decision** — Pending.

**Discussion** — Defer optional work until all mandatory outcomes pass live. Decide later whether any enhancement justifies the time and regression risk.

## Product scope and experience

Brief M7 and architecture · Step 2 AC50–AC54 · Research E2.

### B01 · OPEN · How many matches and screens are in scope?

**Decision** — Pending.

**Discussion** — One primary mobile match centre for demo. Preserve match isolation without building a multi-match catalogue, external sports feed or extra games.

### B02 · OPEN · Which supporting screens are necessary?

**Decision** — Pending.

**Discussion** — Inline authentication or separate login views. No requested admin dashboard, profiles, social graph or general notification centre.

### B03 · OPEN · How should fans navigate while watching?

**Decision** — Pending.

**Discussion** — Decide score visibility, tabs versus stacked panels, commentary order, chat scroll, prediction feedback and how to return to the live position.

### B04 · OPEN · What should users see when data is missing or stale?

**Decision** — Pending.

**Discussion** — Define initial loading, genuine empty results, reconnecting, failure, retry and recovered states per panel. Preserve the last score with a stale label and avoid invented zeroes.

### B05 · OPEN · How should keyboard and assistive technology handle frequent updates?

**Decision** — Pending.

**Discussion** — Choose focus order, accessible names, text wicket cues, error announcements and adjustable live announcements that do not interrupt typing.

### B06 · OPEN · Which devices, layout and visual style are required?

**Decision** — Pending.

**Discussion** — Choose mobile and desktop breakpoints, browser coverage, typography, controls, contrast and motion behaviour. Research suggests checking 320 CSS pixels, typical phone and desktop.

### B07 · OPEN · Which optional feature would come first if D15 permits it?

**Decision** — Pending.

**Discussion** — Compare G1 two Redis-connected instances, G2 three AI innings highlights, wicket push, offline scorecard and voice Ask. No feature selected.

## Cricket and simulation

Brief M2 · AC07–AC14 · Research S1–S3. See D01–D05.

### S01 · RESOLVED · Who plays and who bats first?

**Decision** — Two fictional teams, 11 players each, fixed batting order/opening pair and five designated bowlers rotating by over, with no consecutive overs by one bowler. Randomize the toss winner and independently randomize the winner's decision to bat or field. Persist the toss winner, decision and resulting batting order once per game; never redraw on restart. Ten wickets means all out. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Choose synthetic teams, player names, roster size, batting order, opening strike, bowling rotation and all-out threshold.

### S02 · RESOLVED · Which deliveries can occur?

**Decision** — Generate and score legal bat runs 0/1/2/3/4/6, wides, no-balls (including no-ball plus supported bat runs), legal bowled, clean caught and LBW dismissals without completed runs. K31 and K34 are live. Adopt Option A: generation and scoring support the same supported outcome vocabulary, while remaining separate responsibilities: generator proposals and canonical scorer-credited records may differ at terminal boundaries (S12). No free-hit state. *(Entrant, 22 Dec 2026 IST; amended 23 Dec 2026 IST, Batch 6A.4)*

- Document three categories explicitly: supported outcomes, valid cricket outcomes not yet implemented, and inconsistent/invalid inputs. A valid-but-unsupported input (e.g. leg-byes or run-out) is not inherently illegal in cricket; it is outside the product's current ruleset.
- Validate at the scoring-engine boundary, independently of the generator. Reject unsupported or invalid input from internal callers or simulator defects before producing a state transition, durable delivery, sequence advancement, points or commentary work; leave the existing state unchanged. E.g. reject negative batter runs or a confirmed bowled dismissal on a no-ball; a no-ball hitting the stumps adjudicated as no dismissal is supported. This is domain validation, not a fan-facing delivery submission API.
- Test all implemented outcomes and their edges, including unsupported/invalid input rejection. Do not implement scoring behavior purely to supply successful test fixtures. Maintain a simple separation of generator and scorer so the scorer can be extended if approved later (S11).

**History (22 Dec 2026)** — Byes/leg-byes and complex extra combinations were designated fixture-only support. The entrant chose Option A over mandatory Option B on 23 Dec.

**Discussion** — Define valid combinations of bat runs, extras, boundaries, byes, wides, no-balls, dismissals and any free-hit rules. Exclude unsupported events from generation.

### S03 · RESOLVED · How are strike and player totals updated?

**Decision** — Maintain team runs, batter runs, extras and completed physical running runs separately. Rotate strike on odd completed physical runs and at the end of each six-legal-ball over. Replace a dismissed striker with the next batter, then rotate if the over ends and the innings continues: the surviving non-striker faces next over and the incoming batter is non-striker. Penalties alone never rotate strike. Every accepted delivery is distinct; invalid outcomes change no state. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Separate completed running runs from penalties. Consider odd runs, end changes, dismissal replacement and extras excluded from batter totals.

### S04 · RESOLVED · How do we present overs and run rate?

**Decision** — Store integer legal-ball counts; display overs by quotient and remainder of division by six. Run rate = 6 × team runs / legal balls; round to two decimal places for display only and show unavailable until the first legal ball. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Propose quotient and remainder for overs, six times runs divided by legal balls for rate, unavailable at zero. Choose rounding and display precision.

### S05 · RESOLVED · How do we handle the chase and a tie?

**Decision** — Target = first innings total + 1. End immediately on winning runs or extras; credit the full winning boundary where applicable, and do not process later action after the result. Equal completed totals tie without a tie-break; otherwise show winning team and correct margin. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Define target, winning extras, last-ball finish, equal scores and whether a tie ends the game without an extra innings.

### S06 · RESOLVED · How should simulated outcomes be distributed?

**Decision** — Keep a simple weighted random generator with configurable, empirically calibrated static outcome probabilities derived offline from historical T20/IPL ball-by-ball data. Normalize across the supported delivery outcomes only (D02/S02), and calibrate the supported dismissal types and no-ball batting-run combinations. Document the statistical provenance and calculation methodology. Do not add player-specific, pitch, pressure, momentum or other context-specific probability models or a runtime dependency on external cricket data. Keep generation separate from the pure scorer (S10). The sample/classification/blending methodology is approved under S14. The finalized production table is the v2.0.0 50/50 opening overs 1–5 + death overs 16–20 blend in `data/krikbuzz_5over_probabilities_final.json`. *(Entrant, 22 Dec 2026 IST; amended and explicitly approved 23 Dec 2026 IST, Batch 6A.6; numeric table finalized 25 Dec 2026 IST)*

- **Testing:** Use an injectable, seeded pseudorandom source for deterministic reproduction; the same algorithm, seed, configuration and order of random draws produce the same sequence. Use fixed/reproducible seeds in tests rather than making the live match repetitive. The particular generator algorithm and test tooling are not selected here (V12/T16).
- **Production and restart:** Generate fresh randomness for future deliveries in production, including after restart. Do not persist RNG internal state, require a saved match seed/sequence to reproduce future outcomes or introduce an index-derived deterministic future sequence. A random outcome that has not been committed is not a historical event. Preserve the last committed match state and resume from it (S08); do not change committed facts or regenerate historical deliveries. Distinguish an uncommitted candidate from an ambiguous commit/retry (T05/T06 remain open).
- **Replay:** Reconstruct solely from the recorded, accepted deliveries and saved initial match configuration (T04/T15), never by running the generator again. The production restart choice does not weaken replay consistency. Toss and batting-choice persistence under S01 remains required.
- **Scope:** Retain a simple configurable sampler and supported outcome limits; test its behavior independently. Neither fresh randomness nor offline calibration authorizes a more capable scorer, new runtime dependencies, historical data import, paid services, or implementation itself.

**History (22 Dec 2026)** — Initial illustrative weights: dot 25%, single 30%, two 10%, three 2%, four 15%, six 8%, wicket 5%, wide 3%, no-ball 2%. The entrant accepted these as a starting point and subsequently approved empirical calibration for the intended production configuration. These numbers have not been validated against historical data and must not be represented as calibrated results. No final numerical distribution is approved in this registry. The prior alternatives of persisting RNG internal state or deriving future outcomes from a durable seed/index were considered and not selected.

**Discussion** — Choose random versus deterministic generation, reproducible test seeds and enough boundary, wicket and illegal-ball coverage for demonstration.

### S07 · RESOLVED · How should transitions appear without breaking cadence?

**Decision** — Transition between innings and games immediately, without scheduled countdowns or breaks. Preserve the finished scorecard while the next innings or match starts. Do not pause the delivery cadence for broadcast realism. Historical visibility and deletion policy remain D05. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Decide how long to retain the prior result, change teams and show a new score without a gap above three seconds. Define current versus historical scorecards.

### S08 · RESOLVED · What happens after downtime or a delayed tick?

**Decision** — Resume from the last successfully persisted delivery after crash, restart or redeploy; retain the current match and its saved state. Resume the normal cadence rather than generating artificial deliveries for missed scheduling opportunities or backdating timestamps. Replay actual persisted missed deliveries to clients. Ensure that only one simulator process can advance the match at a time. Record real outages as interruptions, not retroactive compliance. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Resume durable state automatically even with no viewers. Decide overdue-slot handling, missed-tick accounting and recovery. Backfilled timestamps cannot prove live cadence.

### S09 · RESOLVED · Which cricket state/facts are essential?

**Decision** — Maintain only the domain facts required for the supported cricket rules, core features and approved scope (Batch 6A.3). Include team total, wickets, extras, integer legal-ball count; individual batter runs and dismissal status; current striker, non-striker and bowler; current-over actual team runs including extras and completion/early closure; innings identity/state, chase target, and match result. Retain the initial match facts/order under S01 and the history needed for replay under T04/T15. Preserve prior innings facts to support the match result. Derive overs and run rate from the legal-ball count and team total (S04) rather than treating display values as separate authorities. Keep enough domain facts to answer grounded statistics such as top scorer and produce delivery/over/innings/match facts for downstream consumers (M2, M4, M6). *(Entrant, 23 Dec 2026 IST)*

**Scope** — Do not implement detailed player-statistics tracking or additional cricket analytics by default. Revisit only if explicitly required by the brief, an approved scope decision or a later approved enhancement. This does not define a database schema, wire shape, complete Ask question catalogue (A07–A09), or approve extra UI or bonus features.

### S10 · RESOLVED · How does the scoring engine transition match state?

**Decision** — Use a pure, deterministic, immutable scoring transition: given the current match state and a supported proposed delivery (S12), validate inputs, calculate the next state, and return the new state plus explicit structured domain events. Do not mutate the input (including nested caller-owned structures). The same valid inputs and initial configuration produce the same result. Return relevant facts such as delivery scored, over completed, innings completed and match completed; explicitly distinguish a completed over from early closure of a started over (D09/P06). The original state remains unchanged if validation fails or processing fails. *(Entrant, 23 Dec 2026 IST, Batch 6A.5; initially provisional, then explicitly approved)*

**Boundary** — The generator selects a supported outcome; the scorer alone applies cricket rules. Keep randomness selection, scheduling, persistence, HTTP/WebSocket publication, prediction point awards and AI/provider calls outside the pure transition. Consumers use transition facts rather than independently recalculating cricket rules. Domain events are returned data, not a commitment to an event bus, message broker, event-sourcing framework or additional infrastructure. No full event-sourcing architecture. Use immutable state plus persisted history and deterministic replay verification (T04/T05/T15). Internal event schemas, package layout and integration details require scoped implementation specification; this is not permission to build. The audit refinements are resolved at policy level in S12/S13: canonical credited records and preserved terminal snapshots/closure facts. Exact interfaces remain Pass 0 work (T16).

### S11 · OPEN · Should the scorer later support additional valid outcomes without generating them?

**Decision** — Pending; optional extension only.

**Accepted entrant policy (Batch 6A.4)** — Start with Option A under D02/S02. If time remains after baseline correctness and mandatory features, consider Option B: implement additional valid scoring outcomes in the scorer and verify them with controlled test inputs while the live generator still excludes them. Potential examples: K06–K11 and K21. This may demonstrate extensibility and engineering judgment but offers no explicit mandatory requirement or guaranteed additional competition score; Option A must remain complete on its own. No commitment to implement specific extra cases, introduce external feeds, support historical import, or enable them during live simulation. Option C (generate everything live) was not selected. *(Entrant, 23 Dec 2026 IST)*

### S12 · RESOLVED · How do we distinguish generated proposals from authoritative credited deliveries?

**Decision (entrant approved, 23 Dec 2026 IST; G6A-1)** — The generator proposes a supported, structurally valid delivery scenario using static context-independent randomness (S06/S14). The pure scorer is the sole authority for contextual validation and credited scoring; it returns the canonical accepted delivery, immutable next state and domain facts. The generated proposal is not necessarily the credited delivery. Both components remain limited to Option A (S02/S11).

- Generator responsibility: construct only supported combinations of delivery, runs, boundary and dismissal; wides and no-balls are valid illegal deliveries (not legal balls), not invalid inputs. Do not bias the probability distribution toward outcomes convenient for the score, target or match result. Do not generate a wide and no-ball together, unsupported extras, or invalid dismissal/run combinations. Use a finite supported outcome vocabulary and validated configuration; a discriminated union is a possible representation, not a mandated interface.
- Scorer responsibility: independently reject unsupported or inconsistent proposals from any caller without mutating state, creating history/sequence/facts or triggering downstream work. Apply match context, including whether play is still active and the winning-run cutoff. Do not silently convert invalid inputs to a supported outcome.
- Replay responsibility: persist the canonical accepted and credited record with the facts required to reconstruct the authoritative transition, including the distinction between completed physical runs and qualifying boundaries, extra penalties and batter credit, dismissal and attribution. Replay accepted history from saved initial configuration, without fresh RNG or double adjudication; compare the reconstructed state and corresponding history position (T04/T15). Preserve material source facts, not a durable history of uncommitted proposals.

**Decision witnesses and rationale** — At 50/3 chasing 51, three proposed physical runs credit only the winning single (51/3); a valid boundary four credits four (54/3), and a valid boundary six credits six (56/3). A winning no-ball penalty ends the match before subsequent batting runs or a boundary can be credited; a winning wide penalty similarly ends play at one extra. In ordinary nonterminal play a supported no-ball with one completed batter run credits two total (one extra, one batter run); if only one is needed, the penalty alone wins. No-ball overrides wide, not two additive penalties (K06); the raw combined-call adjudication remains out of baseline. Additional runs on a wide are wides, not byes; such combinations remain outside Option A. These are rule explanations and verification witnesses, not new supported categories. See S05, K26–K28 and [MCC Laws, Law 16](https://www.lords.org/getattachment/8c96a135-beff-4a46-b5c6-2a02a7245386/Laws-of-Cricket-2017-Code-4th-Edition-%282026%29.pdf).

**Trade-off** — A target-aware generator could avoid proposals that are truncated, but couples probabilities to scoring rules and risks biased generation. Context-independent supported proposals and authoritative scoring provide simpler separation and deterministic credited history. Exact proposal/record types, runtime errors, replay adapter and schema are Pass 0 specification work (T16); no additional cricket physics, umpire simulation, Option B, or implementation authorization.

### S13 · RESOLVED · How should terminal transitions and domain-event facts remain available to consumers?

**Decision (entrant approved, 23 Dec 2026 IST; G6A-2)** — Adopt Alternative B: preserve the completed authoritative innings/match state and closure facts before separately initializing the next innings or match. Immediate continuation remains required (S07); neither an artificial delay nor a single destructive reset inside the scoring transition is needed.

- Return structured delivery, over closure, innings completion and match completion facts as applicable. Attribute each delivery to the original match, innings, over, striker and bowler before changing participants. Preserve the closing scorecard, result and exact history position.
- Emit one settlement-triggering closure for each started over, including partial endings and an over with zero legal balls; distinguish normal completion from early closure, retaining actual runs including extras and legal-ball count. Do not emit a second settlement closure merely because innings/match termination coincides; never-started overs are handled separately according to D09/P06.
- At 50/3 chasing 51 after 4.5 overs, a legal single ends at 51/3 after 5.0, wins by seven wickets and closes the over, innings and match together. A first-delivery winning wide closes a started over with one actual run and zero legal balls, not a void. A tenth wicket on the last legal delivery must not require a nonexistent replacement batter.
- Verify the terminal authoritative snapshot by replay at the required checkpoints (T15); deduplicate coincident checks of the same state/history position rather than lose any completion fact. Keep terminal state/history available before advancing to a separately initialized innings or match. Actual scheduling, atomic storage, settlement, broadcasts and next-match lifecycle are orchestration responsibilities, not side effects of the pure scorer.

**Rationale and boundary** — This avoids losing terminal facts while still allowing immediate continuation and avoids duplicate settlement when completion boundaries coincide. Exact names/types, identities, error and replay interfaces belong to Pass 0 (T16); durable identity allocation, database and transaction handling, prediction settlement, wire/API and lifecycle policies remain separately scoped (D05, P01–P03, T04–T06, W01–W05). No event bus or event-sourcing framework.

### S14 · RESOLVED · Which historical sample and classification methodology define the static weights?

**Decision (entrant approved, 25 Dec 2026 IST)** — Calibrate static supported-outcome probabilities offline using the five most recent completed IPL seasons available in [Cricsheet JSON](https://cricsheet.org/format/json/). Blend opening overs 1–5 with death overs 16–20 at 50/50. These samples are disjoint. Use the finalized v2.0.0 table in `data/krikbuzz_5over_probabilities_final.json`. Confirmed calibration rules: map Cricsheet `non_boundary` 4s/6s to running runs; no-ball bat runs `{0, 1, 2, 3, 4, 6}`; exclude non-boundary no-ball 4s/6s; count `caught and bowled` as `caught`; sample only `atomic_joint_probabilities`; keep rare outcomes above zero.

**History (23 Dec 2026 IST; G6A-3)** — Previous approved method: compare the first five overs of each regulation innings with its entire regulation-innings sample, and normalize/blend toward a defensible middle ground. First-five-over data was the short-format anchor; whole-innings data was a sanity check. No final blend ratio or numeric weights were approved by that decision.

**Method and acceptance evidence**
- Record exact seasons, retrieval/source version, matches and deliveries, licensing/attribution ([Cricsheet licensing](https://cricsheet.org/licensing/)), sample definitions, classification/exclusion reasons, counts, denominators, unrounded and rounded results and reproducible calculation. Exclude Super Overs and unsupported combinations/outcomes; distinguish genuine boundaries from physical runs using source metadata, not numeric runs alone.
- Within each sample classify every eligible actual delivery once, including illegal deliveries. Use mutually exclusive primary categories with joint supported variants (e.g. no-ball plus batter four belongs to no-ball, not ordinary four and no-ball); classify supported wickets separately. Normalize eligible totals. Blend joint probabilities on the common supported vocabulary, then derive conditional dismissal/no-ball variants from the blended joint mass, rather than independently blending conditionals with different denominators.
- Compare opening/death distributions and candidate blend ratios (100/0, 75/25, 50/50, 25/75, 0/100, or another justified ratio). The finalized choice is 50/50 opening + death. Report sensitivity and justify the chosen balance; retain the underlying sample counts and exclusion impact. Document that IPL opening and death phases still differ from a synthetic five-over innings, and that recorded terminal credited runs may not reveal pre-adjudication attempted runs.
- Check finite, nonnegative normalized primary and conditional weights, supported categories only, positive probability of a legal delivery, rounding consistency and conditional validity. Never silently coerce unsupported source events into supported ones. Use only the resulting validated static configuration at runtime, without live external-data access or contextual reweighting.

**Trade-off and boundary** — Opening-only is closer to a new-ball phase; death-only captures late hitting and wickets, including chase tactics. The 50/50 opening + death blend is the finalized middle ground. No dataset import, dependency, paid services or implementation authorization is inferred. S06 production randomness/restart and deterministic test/replay policy remain unchanged.

## Predictions and ranking

Brief M4 · AC23–AC31 · Research P1–P3. See D06–D10.

### P01 · OPEN · How do clients identify the correct game with only innings, over and bucket?

**Decision** — Pending.

**Batch 4–6 discussion update** — Entrant preference, not decision: unique internal match IDs and conventional innings numbers 1/2, with the server associating requests to the relevant match. Delayed three-field requests may collide with later matches. Continuous wire numbering and additional match/window identifier remain alternatives. No final wire identity or stale-request policy approved. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Choose continuous innings identifiers versus repeating labels with another compatible stale-request check. An internal cycle key alone cannot distinguish identical delayed requests. No extra required field is specified.

### P02 · OPEN · How are over and innings numbered?

**Decision** — Pending.

**Batch 4–6 discussion update** — Prefer conventional innings 1/2 with a unique internal match ID, but wire/display identity and compatibility remain open jointly with P01. Do not assume continuous wire numbers are approved. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Propose one-based display and explicit upcoming target in match state. Distinguish over 1 from scoreboard 0.1 and document wire numbering with P01.

### P03 · OPEN · When can fans predict the opening over?

**Decision** — Pending.

**Batch 4–6 discussion update** — Ordinary prediction windows are approved in D06: open at the start of the preceding over. Opening windows across innings and match boundaries remain explicitly unresolved. During a normal final scheduled over an upcoming innings opener may be known, but unexpected early endings leave as little as 2.7 seconds; earlier windows add complexity, a disabled opening over risks compliance, and a pause conflicts with S07. No boundary approach approved. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Define advance notice across innings, early chases and loops, with enough time to act without pausing the feed. Cancel targets that never occur.

### P04 · RESOLVED · Which request wins at the lock boundary?

**Decision** — Atomically serialize prediction acceptance against the start of its target over and recheck the window on the server. Disable the submission button while a request is pending; this is a UX safeguard, not the concurrency guarantee. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Compare receipt time with serialized database order. Research proposes locking the same match and window as the simulator and rechecking eligibility before acceptance.

### P05 · RESOLVED · How do duplicate submissions and retries behave?

**Decision** — Enforce server-side idempotency and one accepted immutable prediction per fan per target over. An identical retry returns the existing prediction; a conflicting duplicate is rejected. Cross-match identity is still open under P01–P02. Do not rely on disabling a frontend button for correctness. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — One choice per fan, cycle, innings and over. Choose whether identical retries return the original result or conflict. Reject changed duplicates if D06 forbids edits.

### P06 · RESOLVED · When are points final and visible?

**Decision** — Automatically calculate and award points when the over completes or terminates early, in a database transaction. Enforce unique settlement and prevent duplicate point allocation; replay and retries cannot award twice. Do not introduce unnecessary queues, background jobs or dedicated retry mechanisms. The exact points function depends on D08. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Choose atomic settlement or a recoverable background job, unique award per prediction, retry behaviour and maximum visible delay. Check bucket boundaries 5/6 and 10/11.

### P07 · OPEN · How are equal scores and inactive fans ranked?

**Decision** — Pending.

**Batch 4–6 discussion update** — No decision on tie-breaking, shared ranks, deterministic display order, zero-point or inactive fan inclusion, participant eligibility, names or own-rank display. D10 establishes only per-match leaderboard scope; prior history depends on D05. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Decide shared ranks, deterministic tie ordering, zero-point inclusion, public names, own rank and whether past rankings are visible.

## Accounts and interfaces

Brief contract lines 47–55 and M1 · AC01–AC06, AC55 · Research U1–U2 and E1. Preserve all 10 HTTP routes and the WebSocket URL exactly.

### I01 · RESOLVED · Can admins participate as fans?

**Decision** — Admins have all fan capabilities, including predictions, chat posting and Ask. This overrides the 23 December restriction. Simulation stays admin-only and authorization is enforced server-side. *(Entrant-approved M1 decision, recorded 27 Dec 2026 IST)*

**Earlier decision (history)** — Authenticated fans alone may submit predictions, post chat and use Ask; admins may view public match content but may not participate in fan-only writes as admins. The simulation endpoint is admin-only. Enforce authorization server-side. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Decide separately for predictions, chat and Ask. Private admin provisioning and standard fan signup avoid public self-promotion.

### I02 · OPEN · Who may read chat and operate evaluator accounts?

**Decision** — Pending.

**Batch 4–6 discussion update** — Guests, fans and admins may read fan chat. Authenticated fans alone post messages. Secure provisioning and delivery of evaluator admin credentials remain unresolved; do not publish privileged credentials without an approved policy. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)* **Update 27 Dec 2026 IST:** admins may also post (I01).

**Discussion** — Decide visitor chat access, synthetic test fan logins and safe judge access to admin functions without publishing privileged credentials.

### I03 · RESOLVED · What account validation applies?

**Decision** — Email is trimmed and lowercased; a duplicate signup is rejected. Name must be non-empty after trimming. Signup password needs at least six characters and cannot be all whitespace. Login failures are generic. Per process, per 15 minutes: signup allows 5 attempts per client and 3 per email, login 20 per client and 5 per email. *(Entrant-approved M1 decision, recorded 27 Dec 2026 IST)*

**Earlier decision (history)** — Pending.

**Batch 4–6 discussion update** — Defer account validation rules, including email normalization and uniqueness, name/password requirements and invalid-login details, until the technology-stack discussion. Mandatory signup/login contract remains binding. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Choose email normalization, duplicate handling, name and password bounds, invalid-login responses and abuse limits. Immediate bearer issuance must work for both signup and login.

### I04 · RESOLVED · Who manages identity and passwords?

**Decision** — Supabase Auth manages identity and passwords. The Node.js backend handles application logic and the public.users profile. *(Entrant-approved M1 decision, recorded 27 Dec 2026 IST)*

**Earlier decision (history)** — Pending.

**Batch 4–6 discussion update** — Defer identity ownership until stack selection. Consider hybrid Supabase-managed PostgreSQL and potentially Supabase Auth, with Node.js handling application-specific logic, versus self-managed identity. Neither a provider nor an identity architecture is approved. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Compare managed authentication with local verification. Research suggests Argon2id for local credentials, bounded hash work and benchmarking during live traffic.

### I05 · RESOLVED · How do sessions expire or lose privileges?

**Decision** — The backend returns only the access token; the user logs in again after expiry. Every protected request verifies the token with Supabase and checks its expiry, the active session and the current role. Logout behaviour and browser token storage are not covered by this decision. *(Entrant-approved M1 decision, recorded 27 Dec 2026 IST)*

**Earlier decision (history)** — Pending.

**Batch 4–6 discussion update** — Defer session management, bearer/token lifecycle, expiry, refresh/re-login, revocation and storage choices until the technology-stack decision. No specific JWT lifetime or auth provider approved. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Choose opaque or signed bearer tokens, lifetime, secure browser storage, refresh or re-login, logout, revocation and current role checks. Research proposes short-lived signed tokens and rechecking active roles.

### I06 · RESOLVED · What belongs in each response?

**Decision** — Preserve all mandatory endpoint paths, request fields and explicitly required response shapes. Select unspecified implementation response details consistently and record them in the API contract; never expose password hashes, other users' tokens or internal exception details. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Define safe user fields, match-list wrapper, current score and target, ball schema, leaderboard shape, accepted prediction and chat replies, simulation response and any optional request body.

### I07 · RESOLVED · How are invalid requests reported?

**Decision** — Use consistent error responses and appropriate HTTP status codes, preserving the explicit HTTP 422 requirement for abusive chat messages. Do not expose internal exception details. Unspecified error details and precedence remain implementation considerations, not newly approved contract requirements. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Choose error envelope, validation priority, body limits and handling for unknown matches. Proposed 401, 403, 409, 429 and 503 depend on cause. Abuse explicitly requires 422.

### I08 · RESOLVED · How should health reflect partial outages?

**Decision** — Return exactly `{"status":"ok"}` when the core is healthy. Return HTTP 503 if the database is unavailable or the simulator is persistently stalled. AI provider failure alone does not make the core service unhealthy; monitor that degradation separately. The stall threshold remains to be defined during implementation. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Preserve exact healthy JSON. Decide when storage failure, stale simulator or AI failure makes the endpoint unhealthy. Check actual feed progress separately.

### I09 · RESOLVED · What exact tool names are expected?

**Decision** — Preserve and test every mandatory HTTP endpoint, WebSocket URL and explicitly required response field. Document the API contract in the repository. Unpublished tool names remain unverified organizer details; do not invent requirements. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — The submission checklist references tools without enumerating them. Preserve published names and document any local conventions as assumptions. The approved hybrid independent contract-test strategy and its deferred immediate focus are recorded under V13; this does not alter the mandatory external contracts.

### I10 · RESOLVED · What request and browser protections are appropriate?

**Decision** — Enforce HTTPS, server-side authorization, input validation, request-size limits, restricted CORS, and appropriate authentication and chat rate limits. Keep secrets out of Git and logs. Avoid unnecessary security infrastructure for the current scope. *(Entrant-supplied Batch 4–6 updates, recorded 23 Dec 2026 IST)*

**Discussion** — Decide TLS, allowed origins, socket controls, sensitive log redaction, input escaping, secret handling and per-route abuse limits without breaking judge access.

## Realtime delivery and replay

Brief M3 · AC13–AC22 · Research R1–R4. Preserve increasing integer seq and exclusive since.

### W01 · OPEN · How should first load differ from reconnect?

**Decision** — Pending.

**Discussion** — Consider a current snapshot plus cursor for new UI sessions. Replay every later ball for a supplied cursor. Decide how to handle omitted since, zero, negative, malformed, future and unknown-match requests.

### W02 · OPEN · What does the client save as its cursor?

**Decision** — Pending.

**Discussion** — Prefer last applied ball over last received frame. Define persistence across reload, duplicate suppression, gap repair, sequence start and whether committed numbers must be contiguous.

### W03 · OPEN · How does replay become live without a race?

**Decision** — Pending.

**Discussion** — Compare buffering new arrivals with a single ordered reader per socket. Research suggests subscribing before reading the committed head, bounded reads, rechecking and a shared 200 ms fallback poll.

### W04 · OPEN · How do auxiliary updates travel?

**Decision** — Pending.

**Discussion** — Choose separate channels or typed commentary, chat and leaderboard frames. Preserve ball-only client compatibility and avoid advancing the ball cursor for other events.

### W05 · OPEN · How should long history be returned?

**Decision** — Pending.

**Discussion** — Define consistent HTTP upper bound, internal page sizes and streaming limits without silently truncating requested history. Decide how to recover when history is genuinely unavailable.

### W06 · OPEN · How do slow or lost connections recover?

**Decision** — Pending.

**Discussion** — Choose heartbeat, timeouts, bounded in-flight bytes, explicit close, retry backoff and recovery. One stalled reader should not delay other fans.

### W07 · OPEN · How is under-one-second delivery measured?

**Decision** — Pending.

**Discussion** — Propose timed creation through receipt at every connected client, record worst ball and client, clock uncertainty and UI render time separately. Define catch-up measurement for long replays without waiving live delivery.

### W08 · OPEN · When should fan-out change design?

**Decision** — Pending.

**Discussion** — Compare independent database readers with shared encoded frames and gap repair. Measure query load, memory, connections and queue delays. Redis wake-ups alone cannot prove replay.

## Chat and moderation

Brief M5 · AC32–AC39 · Research C1–C2. D12 and D13 control the policy.

### C01 · OPEN · How is the limit enforced across tabs and concurrent sends?

**Decision** — Pending.

**Discussion** — Choose atomic rolling timestamps, authoritative clock and exact ten-second boundary. Decide per-match versus account-wide scope and retry timing.

### C02 · OPEN · Which error wins if a message is both abusive and over limit?

**Decision** — Pending.

**Discussion** — Rate check first protects quota but may return 429 before abuse is classified. Decide priority, reservation release and retry handling.

### C03 · OPEN · What text should moderation block?

**Decision** — Pending.

**Discussion** — Set language coverage, banter examples, threats and abuse criteria, normalization, length and empty-message handling. Test bypass instructions, false positives and missed abuse.

### C04 · OPEN · What happens when moderation is slow or malformed?

**Decision** — Pending.

**Discussion** — Choose timeout, retry and user feedback. Research proposes withholding publication and returning 503 on provider failure, reserving 422 for identified abuse.

### C05 · OPEN · How are messages ordered and deduplicated?

**Decision** — Pending.

**Discussion** — Approval order avoids head-of-line delays. Submission order preserves chronology. Define retries, stable identifiers, persistence before broadcast and safe text rendering.

### C06 · OPEN · What history is visible on reload or a game change?

**Decision** — Pending.

**Discussion** — Decide whether rooms follow demo or the current game, history retrieval, retention and recovery of missed chat without leaking other matches.

## AI behaviour and cost

Brief M5–M6 · AC38–AC49 · Research A1–A3 and workload estimates. Model and account availability remain unverified.

### A01 · OPEN · Which provider and model serve each AI task?

**Decision** — Pending.

**Discussion** — Compare one provider for all tasks with specialized models. Research suggests testing Workers AI Granite 4.0 H Micro and GPT-OSS 20B. Brief examples are optional. No provider selected.

### A02 · OPEN · Which data may leave the service?

**Decision** — Pending.

**Discussion** — Define permitted fields for one ball, one question and one chat message, processor retention, redaction and privacy. Exclude credentials and unrelated user data.

### A03 · OPEN · How should commentary be generated and shared?

**Decision** — Pending.

**Discussion** — One isolated inference per delivery shared by all viewers versus independent prompts batched for transport. Batching adds waiting and may not reduce token use. Never mix other balls into the grounding context.

### A04 · OPEN · What makes a commentary line valid?

**Decision** — Pending.

**Discussion** — Choose language, length, permitted facts and validation against the exact ball. Decide regeneration and pending display when a model adds unsupported names, numbers or history.

### A05 · OPEN · How late may a line arrive?

**Decision** — Pending.

**Discussion** — Choose latency budget, ordering, pending state, replay of late lines and eventual recovery after outages. A permanent placeholder cannot fulfill AI commentary.

### A06 · OPEN · How does work survive crashes or duplicate completion?

**Decision** — Pending.

**Discussion** — Consider a durable pending job per match and sequence, expiring claims, bounded retries and one accepted line. Decide backoff, stale completions, backlog recovery and duplicate inference costs.

### A07 · OPEN · Which questions must Ask understand?

**Decision** — Pending.

**Discussion** — Start with top scorer, score, wickets, overs and run rate. Decide language, paraphrases, player queries, innings scope, previous games and the boundary for unrelated or future facts.

### A08 · OPEN · How are correct numbers guaranteed?

**Decision** — Pending.

**Discussion** — Research suggests model classification into allowed statistics, validated player and scope, code-computed data and checked answer text. Compare with unconstrained generation for coverage and error risk.

### A09 · OPEN · What does an answer refer to during a score change?

**Decision** — Pending.

**Discussion** — Choose a consistent stored snapshot, current game versus innings, tied leaders, zero data, ambiguous names and visible freshness. Distinguish unsupported questions from temporary failure.

### A10 · OPEN · What AI throughput and spending limits apply?

**Decision** — Pending.

**Discussion** — Recalculate for D04, prompt and output lengths, calls per minute, retries, chat and Ask peaks through January. Verify actual account limits and model expiry. Research token examples are estimates.

### A11 · OPEN · How is capacity divided under load?

**Decision** — Pending.

**Discussion** — Choose concurrency, deadlines, per-user and overall limits, priority for commentary versus interactive work, fallback provider permissions and behaviour at quota exhaustion.

### A12 · OPEN · What quality evidence qualifies a model?

**Decision** — Pending.

**Discussion** — Choose synthetic evaluation cases, minimum grounding and moderation outcomes, refusal checks, injection cases, observed latency and retesting on model changes.

## Architecture and operations

Brief lines 36–45 · Research H1, S1–S3 and release checks · Runbook stack decision. Alternatives are unapproved.

### T01 · OPEN · Which client stack and design conventions?

**Decision** — Pending.

**Discussion** — React with TypeScript was proposed. Compare with a smaller client or Next.js. Decide state ownership, component boundaries, styling, accessibility conventions and dependency list before coding.

### T02 · OPEN · Which backend runtime and WebSocket implementation?

**Decision** — Pending.

**Accepted entrant policy (Batch 6A.1)** — TypeScript selected for isolated domain packages only (T14); no backend runtime, HTTP framework or WebSocket library selected.

**Discussion** — Initial proposal was Node.js with TypeScript and ws. Research proposes Python FastAPI with native WebSockets. Compare familiarity, exact JSON and socket compatibility, operational load and defense.

### T03 · OPEN · Which deployment boundaries?

**Decision** — Pending.

**Discussion** — One service serving client, API, sockets and scheduler simplifies operations but shares failures. Decide when separate frontend hosting, workers or additional instances are justified.

### T04 · OPEN · What is the durable source of truth?

**Decision** — Pending.

**Accepted entrant policy (Batch 6A.5)** — Keep the persisted current match state and the ordered actual delivery history, with a durable initial match configuration (including teams, roster/batting and bowling order, toss winner and decision, and resultant innings order). Retain the last applied delivery sequence so the state and history can be compared at the same point. The saved state must be reconstructible and checked against its history (T15). A current-state projection and history are sufficient; full event sourcing is not selected. *(Entrant, 23 Dec 2026 IST)*

**Discussion** — PostgreSQL ball log plus saved score projection is proposed. Database/provider, schema/migrations, exact cursor identity, snapshot storage, retention and recovery implementation remain open (D05, W01–W05, T11–T12).

### T05 · OPEN · What must commit together?

**Decision** — Pending.

**Accepted entrant policy (Batch 6A.5)** — Persist every accepted delivery, the corresponding updated current match state and its last applied sequence atomically in the same database transaction. Either the delivery and matching state commit together or neither does. Publish only committed delivery facts. Failed or rejected transitions must not change the durable score, history or cursor. This prevents a delivery/state split and is independent of the persistence technology. *(Entrant, 23 Dec 2026 IST)*

**Discussion** — Consider due-slot ownership, window closure, sequence increment, delivery, score, pending commentary and settlement intent in one transaction. The remaining transaction boundaries across predictions (P04/P06), commentary, scheduler ownership, locking, retry keys, rollback/recovery mechanisms and publication implementation are still open; do not narrow existing guarantees.

### T06 · OPEN · How is the simulator kept single and continuous?

**Decision** — Pending.

**Discussion** — Consider persisted due times, database clock, match locking and unique slots. Test overlapping startups, admin action, restart, drift and ambiguous commits without extra deliveries.

### T07 · OPEN · How are resources bounded?

**Decision** — Pending.

**Discussion** — Choose process count, connection pool, background task limits, isolation from AI and password hashing, and thresholds for changing design under the 50-client test.

### T08 · OPEN · What hosting route and region are viable?

**Decision** — Pending.

**Discussion** — Research proposes paid Render plus same-region PostgreSQL, initially Singapore. Verify eligibility, account access, WSS, inactivity, restart, region latency and lifetime through 31 January. Free-tier viability is unproven.

### T09 · OPEN · What is the fallback if the primary host fails?

**Decision** — Pending.

**Discussion** — Assess Workers with Durable Objects or the toolkit’s Workers/Supabase route. Verify alarm timing, persistence, quotas and shared failure dependencies. A fallback may require a different design.

### T10 · OPEN · What total budget is authorized?

**Decision** — Pending.

**Discussion** — No spending grant. Decide zero-cost requirement or ceiling, currency, AI, compute, storage, bandwidth, tax, billing duration, alerts, overages and cancellation owner.

### T11 · OPEN · How much history and traffic must fit?

**Decision** — Pending.

**Discussion** — Research models 42 days at 2.7 seconds and a 5 GB database. Recalculate under D04 using measured row sizes, indexes, job data, chat, replays, egress and reserve. Decide retention without losing required history.

### T12 · OPEN · How are deployment and recovery managed?

**Decision** — Pending.

**Discussion** — Choose environments, runtime versions, secrets, migration sequence, rollback, backups, restore checks and interruption handling. Verify saved users, balls, predictions and chat after restart.

### T13 · OPEN · Who monitors the live link and responds to failures?

**Decision** — Pending.

**Discussion** — Choose monitoring frequency, alert destination, escalation, stalled-feed and backlog checks, data exposure, quota alarms and January shutdown policy. Avoid hiding idle behaviour during the zero-viewer test.

### T14 · RESOLVED · Which language should isolated domain packages use?

**Decision** — Use TypeScript for independently testable, isolated domain packages (Batch 6A.1). This approves the domain language, not a backend framework, service runtime, frontend stack, database, library, deployment plan, dependency installation or implementation grant. T01–T03 remain open. *(Entrant, 23 Dec 2026 IST)*

### T15 · RESOLVED · When and how must the match state be verified against delivery history?

**Decision** — Deterministically reconstruct state by replaying stored, canonical accepted and credited deliveries (S12) in order from the retained initial match configuration through the same pure scoring engine (S10). Compare the reconstructed state with the persisted state for the same match and last applied delivery sequence, using a consistent snapshot of both. Compare all authoritative scoring fields, including team and individual batter totals, wickets/dismissal status, extras, legal-ball count, strike, bowler, current-over facts, innings state, chase target and match result; not merely runs/wickets. No fresh randomness is used for historical replay. *(Entrant, 23 Dec 2026 IST, Batch 6A.5)*

**Verification cadence (approved):**
- After each delivery: validate domain invariants and persist the delivery/state/sequence atomically (T05). Full history replay is not required after each ball.
- After every completed over: replay and compare.
- At every innings completion, even if no full over completed or the ending delivery was illegal: replay and compare.
- At every match completion: replay and compare the completed game before continuing; do not lose the terminal state through immediate transition (S07).
- If checkpoints coincide (e.g. the final ball also ends the over, innings and match), deduplicate equivalent verification of the same state/sequence while satisfying all applicable checks.
- On server restart: verify the persisted current match before resuming simulation from the last committed delivery (S08).
- Retain a way to run verification on demand for diagnosis/walkthrough, not a new public endpoint requirement.

**Failure and verification limits** — A mismatch must be explicitly reported/logged with the discrepancy, halt scoring from the inconsistent state and report a simulator health failure; do not silently overwrite the state, fabricate missed deliveries or continue from a known inconsistency (I08, S08). Exact recovery/repair workflow and health threshold implementation remain T12/T13/I08 concerns. Replay detects state/history divergence, not a bug shared by both the live and replay scoring engine. Independent expected-result fixtures and invariant checks are therefore necessary (V03), including baseline rejection and boundary cases. This is an internal consistency mechanism; it neither replaces mandatory client replay nor awards predictions again, republishes deliveries, schedules balls or invokes AI. Full event sourcing was not selected.

**Implementation boundary** — Pure deterministic reconstruction/comparison is separable from the storage adapter and scheduling. The precise transaction isolation/snapshot mechanism, versioning, scheduling, persistence and recovery details remain to be specified in the persistence architecture batch. Verification frequency must not be used to claim the unmeasured three-second cadence or one-second delivery requirement has been met. The credited-delivery and terminal checkpoint/closure policies are resolved in S12/S13; exact representations remain T16; fresh production RNG under S06 is not used during reconstruction.

### T16 · RESOLVED · What minimal shared domain interface, test toolchain and PR integration workflow must be agreed before independent implementation?

**Decision (entrant approved, 23 Dec 2026 IST; G6A-4)** — Use a lightweight contract-first hybrid of sequential and optional parallel work. Sequential is the default: the human review/understanding bottleneck matters more than model wall-clock time. Parallel independent fixture work is optional after the contract is stable and ownership disjoint; no mandatory parallel scheduling or third PR. Strict TypeScript for the isolated domain (T14), Node.js for isolated test execution, and Vitest for ordinary example, invariant and seeded randomized tests (V12). This is not selection of the application backend, a dependency-installation grant or authorization to implement.

**Proposed authorized-work sequence for later work-package planning**
| Pass | Responsibility and checkpoint |
| --- | --- |
| 0 — Shared contract | Claude, within the domain implementation PR: minimal initial configuration/state, supported proposals and canonical records, pure transition/facts and terminal closures, validation/errors, RNG injection, replay/compare, exports/module boundaries, test invocation and file ownership. Obtain human review of consequential choices before building; do not introduce a separate contract PR by default. |
| 1 — Implement | Claude: isolated generator, immutable scorer and pure replay/verification, implementation-level tests; provide a structured walkthrough of behavior, assumptions, limitations and evidence for entrant understanding. |
| 2 — Independently verify | Codex: separate verification PR against the identified implementation revision, derive expected outputs from brief, approved registry/matrix and invariant catalogue, run the independent tests, review and report reproducible discrepancies with scope/severity. Do not copy production helpers as expected-result oracle or silently change production behavior/shared contracts. |
| 3 — Remediate, if required | Claude: fix confirmed defects only with scoped repair authorization; preserve independent test ownership and reopen material contract changes for entrant approval. |
| 4 — Reverify, if required | Codex: rerun the relevant independent verification against the repaired revision; repeat only as necessary for meaningful findings. Present evidence and limitations for human review and explicit merge decision. |

**Trade-off and controls** — Full parallelism can save model time but risks interface drift and adds coordination/review burden; sequential default simplifies dependency ordering and makes the entrant's walkthrough manageable. Stable independently authored tests may overlap with implementation if helpful. Preserve implementation/verification ownership and reviewed revision identity, and use PRs with authorized squash merges only. Mechanical reversible naming/signature refinements within the accepted contract do not require separate individual decisions; material rule, scope, architecture, dependency or ownership changes do. Exact interfaces, sampler boundaries/error behavior, paths, branch stacking/integration, test counts/seeds, work-package prompts and execution grants are next-phase specification work. No database, API, scheduler, deployment, UI, AI or prediction-award implementation is included.

## Verification and delivery

Step 2 AC01–AC58 · Brief lines 78–114 and FAQ · Research E1–E3 · Runbook review and walkthrough.

### V01 · OPEN · Which derived acceptance checks become binding?

**Decision** — Pending.

**Discussion** — Review AC01–AC58 against approved choices. Preserve organizer requirements and distinguish inferred checks. Record changed expectations and rationale before adjusting tests.

### V02 · OPEN · What is the first end-to-end proof?

**Decision** — Pending.

**Discussion** — Compare a persisted delivery through replay and mobile display with a protected admin write and denied fan attempt. Define order, evidence, owner, time limit and fallback before starting.

### V03 · OPEN · Which tests and environments prove readiness?

**Decision** — Pending.

**Accepted entrant policy (Batch 6A.5)** — Test deterministic pure, immutable scoring transitions with independent expected-result fixtures, domain invariants after each delivery, unchanged inputs/state on invalid or unsupported delivery, and reconstruction against the persisted match state. Exercise at least the supported scoring matrix, rejected inputs, completed and partial terminal overs/innings, coinciding checkpoints, restart and detected mismatch; verify the committed delivery/state/sequence atomicity once persistence is implemented. Replay consistency alone does not prove cricket scoring correctness (T15). *(Entrant, 23 Dec 2026 IST)*

**Discussion** — Choose test tooling, unit, contract, database, concurrency, browser, accessibility, AI and live checks. Define synthetic fixtures, independent replay, clean setup, CI and pass evidence per revision. Wider verification plan remains open. See V12 for the approved isolated-domain hybrid strategy and V13 for the approved deferred-focus API contract strategy; neither selects a test framework nor substitutes isolated tests for eventual integration/live verification.

### V04 · OPEN · How will the deployed stress and recovery checks run?

**Decision** — Pending.

**Discussion** — Agree on authorized client load, duration, location, latency measurements, simultaneous signups, slow readers, missed wake-ups and real disconnects. Research proposes ten minutes viewed, twenty without viewers, restart and overlapping schedulers.

### V05 · OPEN · How will the work be organized and reviewed?

**Decision** — Pending.

**Accepted entrant policy** — Use feature branches and PRs, never commit directly to main, squash-merge only after authorization. The entrant subsequently approved the distinct domain implementation and independent verification workstreams (V14); the contract-first sequential-default workflow and isolated test toolchain are approved under T16; precise interfaces and integration mechanics remain next-phase details. Further workflow and evidence-retention decisions remain open. *(Entrant, 22–23 Dec 2026 IST)*

**Discussion** — Choose workspace, competition instructions, file boundaries, branch and PR flow, independent review, squash implications, dependency approvals and evidence retention. Each Git mutation needs its own grant.

### V06 · OPEN · What time is actually available?

**Decision** — Pending.

**Discussion** — Confirm work blocks, freeze date, verification, repair and interview reserve. The proposed 8:30 PM IST submission on 26 December is a target only. U01 is the planning cutoff.

### V07 · RESOLVED · What stays private when publishing?

**Decision** — Audit public materials and the entire Git history before publication. Include required README, ARCHITECTURE, environment example, approved safe evaluator access and feature documentation; exclude private working records, secrets and privileged credentials. Review the already-tracked private registry and its history before any publication. *(Entrant, 22 Dec 2026 IST)*

**Discussion** — Review the untracked requirements folder, saved personal dashboard, reference materials, working notes, environment data and entire history. Decide exclusions before staging anything.

### V08 · OPEN · What evidence goes into the submission documents?

**Decision** — Pending.

**Discussion** — Choose README setup, environment example, safe test access, feature status and AI usage log. Choose architecture diagram, data model and trade-offs. Document rejected AI advice and verification truthfully.

### V09 · OPEN · What are the final three lines and release revision?

**Decision** — Pending.

**Discussion** — Use demonstrated behaviour, architecture and next improvement within 600 characters. Confirm exact URLs, public access, incognito operation, declaration, receipt and readiness before locking links.

### V10 · OPEN · How will the entrant prepare for the personal walkthrough?

**Decision** — Pending.

**Discussion** — Plan solo practice, equipment check and evidence for replay, grounded statistics, a real failure, AI judgment and likely first bottleneck at 100,000 fans. That discussion does not establish a 100,000-client load requirement.

### V11 · RESOLVED · Which actions have been separately authorized?

**Decision** — Require separately scoped authorization for consequential actions, including Git mutations, dependency adoption, provider calls, spending, deploying, publishing and submitting. Decision approval is not implementation authorization. Retain the exact target and limits of each grant. The 22 Dec grant authorizes a PR recording agreed decisions in private superover, not merging or publication. The 23 Dec checkpoint grants authorize recording and committing/pushing approved Batch 6A.1–6A.9 dispositions and clearly open audit gaps to that same private PR, with a later README update when the gaps are resolved. The entrant stated the final gap-resolution commit and README should precede the entrant's own squash-and-merge. The additional 23 Dec grant authorizes exactly one documentation commit and push on the same private PR to consolidate the focused test coverage into the invariant catalogue and record approved high-level parallel verification workflow and explicit deferrals. The subsequent 23 Dec grant authorizes one final documentation commit/push to the same private PR after reconciling its latest revision, recording the approved dispositions of G6A-1–G6A-4 (S12–S14/T16), aligning the existing verification catalogue and updating README to reflect the complete current planning state. No agent merge, public publication, implementation, dependency installation or delegation was authorized by these checkpoint grants. *(Entrant, 22–23 Dec 2026 IST)*

**Discussion** — Track exact target, date and limits when permission is given for code, dependencies, Git, accounts, external inference, spending, deployment, publication or submission. This final checkpoint closes the four gap policies and updates the README; implementation work packages and their authorization follow separately. The entrant retains the squash-merge decision.

### V12 · RESOLVED · How should we independently verify the isolated cricket domain?

**Decision** — Adopt the hybrid of example-based testing, invariant-based testing and seeded randomized simulation testing (Batch 6A.7). The three techniques are complementary, not substitutes. Defer a dedicated property-based testing framework/library. Independently author expected results from the approved rules, scope and cricket matrix, not from the implementation being tested. The isolated test toolchain is approved under T16 (strict TypeScript, Node.js, Vitest); simulation count, seed set and exact invocation remain next-phase details. *(Entrant, 23 Dec 2026 IST)*

- **Example-based tests:** Independently specified expected input/output and intermediate facts for supported cricket scenarios, boundaries, and rejected inputs. Use K01–K35 as a reference according to their scope classifications; successful scoring of deferred or Option B cases is not a baseline test requirement. For example, a no-ball hit for four adds five team runs, four batter runs, one extra and zero legal balls.
- **Invariant-based testing:** Check fundamental state/scoring/immutability conditions after every delivery. Examples: team runs equal batter-run total plus extras; illegal balls do not increment the legal count; innings cannot exceed ten wickets or thirty legal balls; invalid/unsupported outcomes leave inputs/state unchanged; completed innings cannot accept another delivery; deterministic replay reconstructs the same authoritative state. Check nested caller-owned structures, not just top-level references. These are not an independent oracle for all individual cricket scoring rules.
- **Seeded randomized simulation tests:** Exercise complete supported synthetic matches with reproducible seeds and check invariants throughout and replay consistency. Use injectable randomness under S06; passing simulated runs are evidence only for the exercised cases, not proof of all rules or production performance. These are lightweight randomized tests, not adoption of an additional property-based framework.

**Audit considerations (23 Dec, recommendations only where additional scope/contract is needed)** — Add focused cases for a chase won by the very first illegal delivery (1/0, 0.0 overs, run rate unavailable, settle the started over); tenth wicket on the sixth/final legal delivery (no nonexistent replacement); running versus boundary wins and winning no-ball batting combinations (S12); post-match rejected delivery; duplicate/missing/out-of-order replay and same-sequence comparison subject to the agreed sequence contract; nested mutation; invalid/non-progressing sampler configuration and scripted exact sampling boundaries. Explicit examples must cover rare scenarios that random runs might miss. Record failing seed/configuration/delivery trace, and bound randomized test execution to expose a defective generator rather than hang tests; do not introduce an artificial live delivery cap. These derive from approved rules and the now-settled gap policies under S12–S14/T16. Freeze exact contract-dependent expectations during Pass 0; no new test files have been created.

**Coverage follow-up (entrant approved, 23 Dec 2026 IST)** — Consolidate the eight focused audit witnesses in [the invariant catalogue](KRIKBUZZ_LIVE_INVARIANT_CATALOG.md), including explicit first-delivery winning wide, tenth wicket on final legal delivery, nested immutability, invalid sampler configuration, exact RNG boundary candidates and isolated replay integrity. Reuse existing winning no-ball and post-completion rejection coverage. The catalogue is a subordinate verification reference, not a new source of product decisions or implementation grant; open contract-dependent expectations remain conditional.

### V13 · RESOLVED · How and when should independent HTTP/WebSocket contract tests be prepared?

**Decision** — Adopt a hybrid contract-testing strategy: define independent tests for the explicitly published organizer interfaces and approved behaviors first, then supplement them as product/architecture choices and implementation are resolved. The entrant originally provisionally approved the approach during 6A.8 and subsequently explicitly approved it without requiring immediate implementation or immediate focus. Prioritize the isolated cricket domain first; API contract test implementation can be a subsequent workstream. *(Entrant, 23 Dec 2026 IST, Batch 6A.8)*

**Boundary and rationale** — Independent contract tests check externally observable behavior rather than internals of a framework. Preserve all required routes, request/response fields, JSON shapes, bearer/role behavior and socket path, increasing sequence and ordered reconnect replay (I06–I10 and the brief). Examples: exact healthy JSON with 200; abusive chat 422; fan denied access to simulation; history with since=10 returns only later deliveries; socket reconnect after 10 receives missed deliveries in order before live. Do not prematurely hard-code unresolved details (e.g. adjacent scoring D08, auth/identity I03–I05, admin endpoint success semantics D14, prediction identities and boundary windows P01–P03, unprescribed response fields). Implementation-first-only and a full premature contract suite were alternatives; the hybrid preserves independence while deferring unsettled policies. Some tests cannot execute until the service exists. No backend stack, test runner or new dependency selected, no parallel API contract work authorized now, and no overlap with V12's isolated scoring verification. **Update 27 Dec 2026 IST:** I03–I05 are now resolved.

### V14 · RESOLVED · How should the isolated domain implementation and independent verification work be divided?

**Decision** — Use one implementation PR for the cricket scoring engine and generator, with independent verification in a separate PR. The entrant approved the recommended division (Batch 6A.9). Establish the shared domain interface before implementation and independent verification; sequence work by default, with optional parallel independent work after contract stability (T16); preserve separate ownership, independent evidence and explicit approvals. Use topic branches/PRs, never direct commits to main, squash-merge only with separate authorization (V05/V11). *(Entrant, 23 Dec 2026 IST)*

| Workstream | Approved scope for later scoped authorization |
| --- | --- |
| Claude — domain implementation PR | Cricket domain types and initial state/configuration; pure deterministic immutable scoring engine; static weighted delivery generator and injectable randomness per S06; pure deterministic replay/reconstruction and comparison; implementation-level tests. Keep scorer and generation together with clear internal responsibilities so shared domain types do not drift. |
| Codex — independent verification PR | Independently specified scoring-rule examples/fixtures, invariant-based and seeded randomized simulation tests (V12); review actual domain implementation; report concrete discrepancies with reproducible evidence. Derive expectations from the approved brief and registry rather than copying the implementation's assumptions/tests. |

**Non-goals** — Neither workstream includes database/persistence implementation, scheduler/runtime integration, auth, HTTP/WebSocket service or API contract-test implementation, prediction point awards, AI integration, deployment or UI. API contract testing remains a later workstream (V13). Pure replay/verification functions are in scope for the proposed domain work, not their database adapter, checkpoint scheduler or health integration. This settles work organization only: do not implement, initiate agents, alter dependencies, create implementation branches/PRs, run external tests or merge based on this decision alone. T16 resolves the contract-first workflow and isolated test toolchain; define exact interfaces, branch/integration mechanics, work-package prompts, authorized actions and acceptance evidence next. Original recommendation considered one monolithic PR, separate scorer/generator PRs, or implementation and independent testing PRs; the last approach was chosen to combine coordination efficiency with independent scrutiny.

**Workflow follow-up (entrant approved, 23 Dec 2026 IST)** — Agree the shared domain contract and distinct file ownership first. Claude implements scorer/generator/pure replay; Codex independently authors fixtures and tests from approved requirements. Bring the workstreams together to run independent verification against the implementation, report reproducible discrepancies, obtain a scoped repair grant where necessary, remediate, rerun verification and seek entrant approval before any merge. No automatic repair following a failed verification; the sequential-default workflow and test runner are approved under T16, while exact branching/stacking and interfaces remain to be specified.

**Deliberate deferrals for these two workstreams** — Database/transaction code, durable sequence allocation and cross-match identity, scheduler concurrency and recovery, prediction awards and windows, API implementation and performance/contract verification, and optional Option B scorer extensions remain outside this isolated domain scope. Preserve pure replay and independently testable domain facts without implementing these integrations or resolving their open policies.

## Step 2 comparison

21 December 2026 IST · Review only. Read alongside [Step 2](ROUND_2_STEP_2_REQUIREMENTS.md), the [entrant brief](India_AI_Open_Round_2_Krikbuzz_Live.md) and [research findings](<file:///C:/Users/HP/Documents/ChatGPT/AI%20Delivery%20Research/readiness/ROUND_2_RESEARCH_FINDINGS.md>). Line references below use the research file reviewed on this date. Its check names, such as S1, are distinct from registry IDs such as S01.

**Finding.** Nine decisions agree, three need a narrower definition and three differ. Both documents propose behaviour. Agreement does not establish organizer intent or a passing test. No Krikbuzz implementation, provider sample or live measurement underlies these tables. The [decision batch](#decision-batch) summarizes current dispositions. This dated comparison preserves the research proposals; the entrant-approved registry entries override them, notably partial-over settlement (D09), prediction windows (D06), and access/identity (D11, P01–P03, I01–I05).

### Product comparison

| Step 2 | Reading | Comparison with research | Evidence or choice still needed |
| --- | --- | --- | --- |
| D01 | Partial | Both propose two innings. Research 76 says a short limit. Five overs per side comes from Step 2 alone. | Decide duration. Observe the opening prediction window and at least one complete game. |
| D02 | Partial | Six legal balls, extras and batter credit agree. Research 76–87 generates bowled wickets and keeps byes and leg-byes in fixtures. Its LBW example is a reference. | Approve the [cricket matrix](#cricket-edge-case-matrix). Neither document specifies tournament playing conditions. |
| D03 | Agree | Research 81, 87, 169 ends at the limit, all out or successful chase. | Decide ties, final-ball behaviour and what happens to the next unused prediction window. |
| D04 | Conflict | Step 2 targets 2.5 s. Research 78, 137–145 budgets 2.7 s. That saves 2,560 calls/day at one call per ball but reduces scheduling margin from 500 to 300 ms. | Select a target and measure the maximum committed interval under load and with no viewers. The three-second ceiling stays fixed. |
| D05 | Agree | Research 78–87 keeps demo, prior results and an increasing sequence through restarts and loops. | Prove restart, replay and recovery across a boundary, including failures immediately before and after commit. |
| D06 | Agree | Research 161–169 offers the next over only, with one immutable choice. An identical retry may return the original. | Define the first-over opportunity, identical retry response and stale target handling. |
| D07 | Agree | Research 161–167 locks on first delivery, including a wide. | Race a prediction with a wide and with a no-ball. Define which transaction wins. |
| D08 | Agree | Research 163–170 includes extras and awards 10/3/0 symmetrically. | “Next” remains ambiguous. An actual 11 and a 6–10 pick earn 3 under this proposal, 0 under higher-only. |
| D09 | Agree | Research 169 voids incomplete overs and unused following windows. | Original research proposed voiding partial overs. D09 now requires one settlement on any started over, including an early finish on a legal or illegal delivery; void only never-started targets. |
| D10 | Agree | Research 163–170 retains audit history and resets the displayed board per cycle. | Choose tie ordering and whether prior boards are visible. Prove reset and retry safety. |
| D11 | Agree | Research 196–209, 226–235 proposes public viewing and login for predictions, posting and Ask. | Fan/admin role separation and guest chat reading approved; guest AI commentary and evaluator admin credentials remain open. Test direct access independently of the UI. |
| D12 | Conflict | Step 2 counts accepted messages per fan per match. Research 184–192 counts admitted attempts per fan, including blocked and failed moderation. | After four accepted and one abusive attempt, a clean sixth passes under Step 2 and is limited under research. Decide scope, expiry and error precedence. |
| D13 | Partial | Both isolate scoring from AI failures. Research 123–153, 187–192 makes pending commentary recoverable and withholds unmoderated chat. | Set Ask outage behaviour, delay target and backlog policy. A pending line cannot count as completed commentary. |
| D14 | Conflict | Step 2 advances one ball. Research 180 ensures a running simulator, so a repeat need not create a ball. | The brief specifies admin access only. Pick an observable effect and prove retries never start another timer. |
| D15 | Agree | Research 18, 226–235 protects core scope first. | Bonus allocation and separate G1/G2 credit remain unknown. No optional feature is approved. |

**Cross-cycle prediction gap (P01, AC31).** Research 170 exposes a limit in the Step 2 expectation. If the game reuses innings 1, over 2, two otherwise identical requests from different games are indistinguishable on arrival. A database cycle key prevents duplicate awards inside one game but cannot reveal which game the sender saw. Repeating 1/2 plus an optional cycle check protects cooperating clients only. A continuing innings number on the wire preserves the three fields but may differ from judge assumptions. Test a deliberately delayed old request against the next matching display window. Keep AC31 open until the chosen guarantee is demonstrated.

**Architecture and authority.** The earlier Node.js/TypeScript proposal and research H1 FastAPI proposal are alternative implementations of the same contract. Both allow one always-on service, native WebSockets and durable PostgreSQL. TypeScript for isolated domain packages is approved under T14, but no backend runtime/framework, host, credentials, public access or spending has been approved. U01 retains 26 December for planning despite the conflicting portal date. U06 records willingness to reuse code. Research 50–55 supplies no eligibility proof for either reference project. Neither reference demonstrates the exact durable replay contract.

### Acceptance comparison

Each AC appears once in the first column. Research IDs describe proposed experiments. The final column lists evidence to collect after authorization. Examples with no direct research test are called out separately.

| Step 2 checks | Research check and lines | Agreement or gap | Missing proof |
| --- | --- | --- | --- |
| AC01, AC02 | U1, E1 · 179, 196–209 | Both expect JSON signup and login with usable bearer tokens. | Clean signup, restart, login and protected use. Inspect safe response fields. |
| AC03, AC04, AC05 | U1–U2 · 175–180 | Bad credentials and forged privileges covered. Duplicate registration lacks a named trial. | Attempt takeover via duplicate signup. Test invalid, expired and missing tokens plus demotion with an existing token. |
| AC06 | U2 · 180 | Admin-only agrees. Successful effect differs under D14. | Compare scheduled deliveries before and after denied, authorized and repeated calls. |
| AC07, AC08, AC09 | H1 · 24–34 | Discoverable autonomous demo agrees. A restart gap still breaches cadence. | Run ten minutes observed, twenty without traffic, then inspect timestamps including loops. At least 400 rows in 20 minutes alone cannot rule out a gap. Overlap schedulers. |
| AC10, AC11, AC12 | S1–S2 · 76–86 | Distinct delivery and legal counters agree. Reference fixture with a two-run no-ball penalty conflicts with this scoring model. | Compare per-ball score, wickets, extras, strike, rate and displayed overs against supported matrix outcomes; baseline rejects valid-but-unsupported cases and invalid combinations without state/history changes (S02). Deferred successful scorer fixtures are not baseline acceptance criteria. |
| AC13, AC14 | S3, R2, E1 · 87, 109, 115, 196–209 | Exclusive history and restart agree. | Compare zero, mid, head, malformed and future cursors. Restart and reconstruct the full authoritative scoring state from ordered history and fixed initial facts; verify at completed overs, all innings and match completions, restart and on demand (T15). Test mismatch handling and atomic persistence (T05). Test full retention volume. |
| AC15, AC16 | R4 · 111–113 | Every fan and delivery matter. Research proposes 100 fresh balls across a loop. | Verify exact URL externally, 50 caught-up clients × 100 balls = 5,000 distinct pairs. No ordinary disconnects. Require worst generation-to-receipt upper bound below 1 s, including clock uncertainty. Repeat under AI/chat load. |
| AC17, AC18, AC19 | R1–R2 · 95–109 | Ordered recovery agrees. | Pause after 13, commit 15 before releasing 14. Observe 13, 14, 15, 16 in order. Suppress a wake-up and verify final recovery. |
| AC20, AC21, AC22 | R2–R3 · 102–115 | One visible application per sequence agrees. Transport can redeliver across reconnects. | Break after send before application. Compare more than 100 replayed balls across a loop with HTTP, storage and UI. Isolate a stalled reader. Keep steady-state and catch-up timings separate. |
| AC23, AC24 | P1, E1 · 161–170, 196–209 | Target and three strings agree. Normal windows open at the beginning of the preceding over; boundary opening timing remains undefined (P03). | Test all three literal strings, invalid values, expired and future targets. Demonstrate a usable opening window without stalling simulation. |
| AC25, AC26, AC27, AC28 | P1 · 167 | Race design agrees. Add explicit two-fan independence. | Force both lock orders and identical versus changed retries from two tabs. Two different fans must both be eligible. |
| AC29, AC30 | P2 · 163–168 | Once-only awards and live ranking agree; D09 settles started partial overs too. | Check exact and adjacent payouts after D08 is decided at totals 5, 6, 10, 11, with normal and early-ending overs and void never-started targets. Crash during settlement, retry and compare two browsers before and after reconnect. |
| AC31 | P3 · 169–170 | Partial. Internal cycle identity alone cannot reject stale raw requests. | Test both a returning first-party fan and a delayed bare three-field request. Record any residual ambiguity. |
| AC32, AC33, AC34 | C2, E1 · 188–192, 196–209 | Live, isolated, durable accepted messages agree. | Observe two subscribers, a separate synthetic room and a restart. Check message order and retry duplicates. |
| AC35, AC36, AC37 | C1 · 184–190 | Clean five/six case agrees. Rejections and timeouts distinguish D12. | Test concurrent tabs, second fan, rolling expiry exactly at ten seconds and the mixed fifth attempt. |
| AC38, AC39 | C2 · 187–192 | Abuse returns 422. Timeouts must withhold publication. 503 for failure is proposed. | Synthetic labelled banter, abuse, bypass and malformed responses. Check absent public rows and frames, false blocks and misses. |
| AC40, AC41 | A2–A3 · 125, 152–153 | One grounded AI line per ball agrees. | Inspect sanitized prompts with changed surrounding history, reject invented events and reconcile validated lines against every ball. |
| AC42, AC43, AC44 | A1, A3 · 151–153 | Late work updates the original ball. | Stall 13 for ten seconds, finish 15 first, restart and duplicate callbacks. Verify latency, one line per ball and backlog drain. |
| AC45, AC46 | A2 · 127–129, 152 | Stored facts agree. Research narrows Ask to supported statistics. | With A on 18, B on 17 and five extras, A leads. After B hits four, B leads on 21. Verify score, rate and wickets at the same snapshot. |
| AC47, AC48, AC49 | A2 · 129, 152 | Refusal and ties agree. | Test tied leaders, empty innings, other games, unsupported forecasts and a request to invent 999. Distinguish provider failure. |
| AC50, AC51, AC52 | E2 · 211–215 | Mobile and recovery states agree. | Check 320 CSS pixels, typical phone and desktop. Verify stale score, retry, loading and empty states during an actual wire break. |
| AC53, AC54 | E2 · 214–215 | Keyboard and assistive use agree. | Complete signup, prediction, chat and Ask without a mouse. Check focus, errors and non-disruptive announcements with a screen reader. |
| AC55, AC56 | E1, S1–S3, P1–P3 · 83–87, 165–170, 196–209 | Contract and unit checks described. Unspecified schemas and tool names remain open. | Executable tests for all ten HTTP routes and the socket, plus supported cricket/scoring fixtures, rejection cases and independently expected results for immutable transitions and replay verification (S10/T15). Preserve required envelopes. |
| AC57, AC58 | E3, submission · 216–218 | Documentation and independent access agree. | Clean setup, reviewed AI log, history scan, public repo and unaided incognito playback after approval. Dated monitoring and recovery evidence through 31 January remain outstanding. |

## Cricket edge-case matrix

**Scope update (23 Dec 2026, Batch 6A.2/6A.4):** D01–D04 and S01–S08 were already resolved; Batch 6A.2 checked the existing cricket matrix and made no new product choice. Reconciled all K01–K35 cases against those decisions and the subsequent Option A approval (D02/S02/S11). K31 and K34 are live. D09/P06 settle each started over (including partial) once; void only never-started targets. D08 adjacent payouts, P03 boundary windows and D05 history remain open. The [brief](India_AI_Open_Round_2_Krikbuzz_Live.md#L61) requires correct scores and legal-ball overs. It does not select a tournament ruleset. The cricket baseline below uses the [MCC 2017 Code, fourth edition 2026](https://www.lords.org/getattachment/8c96a135-beff-4a46-b5c6-2a02a7245386/Laws-of-Cricket-2017-Code-4th-Edition-%282026%29.pdf). Numbers in parentheses identify Laws. The [Cricsheet JSON examples](https://cricsheet.org/format/json/) inform research S1. Each excerpt stands alone. The simulation format, prediction locks and partial-over settlement follow the approved product decisions above; unresolved payout, boundary and retention choices are not settled by this matrix.

- **Live** means generate and score the supported adjudicated outcome in the demo, including the indicated transitions; the same outcomes are exercised in tests. **Defer — optional B** means a valid cricket scenario excluded from baseline generation and scoring, with its real-cricket expected result retained solely as reference for a possible later scorer-only extension (S11). **Defer** means out of scope, with no commitment to later support. **Reject** means an invalid input must fail validation in the baseline; testing rejection does not require implementing that outcome. Both unsupported and invalid inputs must leave the existing state and persistence unchanged. A supported adjudicated outcome (e.g. a plain no-ball or dot) can be accepted without implementing every real-world scenario that leads to it.
- Scores use runs/wickets. The next column gives cumulative legal balls and displayed overs, so 7 means 1.1 overs. Start at 0/0 after zero legal balls unless the row states a different score and count. Each row is independent. Assume 11 batters available per side. A and B open, A facing unless specified. Rate = 6 × team runs ÷ legal balls, unavailable at zero. Round for display only.
- Every accepted delivery, even a wide, must have its own sequence, history entry and eventual grounded line. Compare live, HTTP replay and recomputed score after each event. A rejected input produces no row, point, commentary job or cursor change. Tests below are proposals; for deferred scenarios, the successful-scoring expectations are references only, not baseline implementation or passing-test claims. Baseline checks unsupported input rejection.

### Delivery and scoring cases

| ID · scope | Starting state and event | Ruling | Score | Legal balls · overs | Affected features | Proposed test |
| --- | --- | --- | --- | --- | --- | --- |
| K01 · Live | Opening wide | One wide extra, no legal ball (17.3, 22.6–8). D07 closes predictions. | 1/0 | 0 · 0.0 | Score, rate, prediction | Rate unavailable. A still faces. Race a late pick against this ball. |
| K02 · Live | Wide then legal dot | Two deliveries, only the second advances the over (17.3). | 1/0 | 1 · 0.1 | Replay, rate | Expect two distinct sequences, rate 6.00. Reconnect between them. |
| K03 · Live | Front-foot no-ball, no other runs | One extra, striker unchanged (21.14–16). | 1/0 | 0 · 0.0 | Prediction, strike | Lock the opening window. Check no batter credit or legal count. |
| K04 · Live | No-ball hit for four | Four to A and one no-ball extra (18.10, 21.14–16). | 5/0 | 0 · 0.0 | Score, Ask, commentary | Ask must give A four. Reject the local reference’s two-run penalty assumption. |
| K05 · Live | No-ball plus a completed single off the bat | Two for team, one for A. Only the physical run swaps ends (18.10, 21.15). | 2/0 | 0 · 0.0 | Strike, Ask | B faces next despite the even team increment. |
| K06 · Defer — optional B | Wide call superseded by no-ball, no runs taken | No-ball overrides wide (21.12). | 1/0 | 0 · 0.0 | Extras, replay | If B is selected: score one no-ball and zero wides. No second row. Baseline accepts a single adjudicated no-ball, not a combined raw wide/no-ball outcome. |
| K07 · Defer — optional B | Wide reaches boundary untouched | One penalty plus four wides, all extras (22.6–8). | 5/0 | 0 · 0.0 | Extras, prediction | If B is selected: five toward team bucket, zero to batter. Baseline rejects the complex wide outcome. |
| K08 · Defer — optional B | Legal ball misses bat and body, one bye run | Team bye, no batter run (23.1). | 1/0 | 1 · 0.1 | Ask, strike | If B is selected: verify B faces and both batters remain on zero. Baseline rejects bye input. |
| K09 · Defer — optional B | Attempted shot, pad only, two runs | Two eligible leg-byes (23.2). | 2/0 | 1 · 0.1 | Extras, strike | If B is selected: keep A facing, award no batter runs. Baseline rejects leg-bye input. |
| K10 · Defer — optional B | Pad only, no shot or avoidance, attempted single, otherwise legal | Disallow leg-bye and return batters (23.3, 18.11). | 0/0 | 1 · 0.1 | Score, strike | If B is selected: verify disallowed leg-bye adjudication. Baseline accepts an adjudicated legal dot, not raw pad/attempted-run adjudication. |
| K11 · Defer — optional B | No-ball misses bat and body, two byes | One no-ball and two byes (18.10, 23.1). | 3/0 | 0 · 0.0 | Extras, Ask | If B is selected: keep separate extra categories, no batter runs or legal ball. Baseline rejects the no-ball/bye combination. |
| K12 · Live | Legal delivery bowls A | One wicket, replacement comes in (32.1, 18.11). | 0/1 | 1 · 0.1 | Wickets, strike | C faces, B remains, identify A as dismissed. |
| K13 · Live | No-ball hits the stumps, no other runs | A survives, one no-ball extra (21.17, 32.1). | 1/0 | 0 · 0.0 | Score, commentary | Accept the adjudicated no-ball without dismissal; never announce a wicket or introduce C. No physical wicket adjudication engine required. |
| K14 · Reject | Generator proposes both no-ball and a confirmed bowled dismissal | Invalid outcome. Reject before commit. K13 covers the physical event. | 0/0 | 0 · 0.0 | Validation, replay | Compare original input, in-memory and persisted state before/after rejection, including history and sequence. No scoring or downstream side effects. Accept K13's independently valid adjudicated no-ball if subsequently submitted. |
| K15 · Live | Legal four then six, no running | Both boundaries credited to A (18.10, 19.7). | 10/0 | 2 · 0.2 | Batter totals, rate | A has 10. Rate 30.00. Over remains open for scoring. |
| K16 · Live | 4/0 after 5, A takes a single | Sixth legal ball ends the over. Running and changing ends cancel (17.1–4, 18). | 5/0 | 6 · 1.0 | Strike, prediction | A faces next over. Settle 0-5 once. |
| K17 · Live | 5/0 after 5, wide then dot | Wide adds one. Only dot completes over (17.3, 22.8). | 6/0 | 6 · 1.0 | Points, replay | At 6/0 after 5 legal, no award. After dot, settle 6-10, B faces. |
| K18 · Live | 10/0 after 5, no-ball then legal bowled | One extra crosses bucket threshold. Legal wicket closes over (17, 21, 32). | 11/1 | 6 · 1.0 | Points, strike | At no-ball wait. After wicket B faces next, C at other end. Correct 11+ pick earns 10; adjacent payout depends on D08. |
| K19 · Live | 14/1 after 6, legal dot | Seventh legal delivery starts second over (17). | 14/1 | 7 · 1.1 | Rate, Ask | Expect 12.00. Dividing by decimal 1.1 is wrong. |

### Whole overs, finishes and deferred cases

| ID · scope | Starting state and event | Ruling | Score | Legal balls · overs | Affected features | Proposed test |
| --- | --- | --- | --- | --- | --- | --- |
| K20 · Live | Step 2 single, four, wide, bowled, dot, two, six | 13 off bats plus one extra, seven rows (17, 18, 22, 32). | 14/1 | 6 · 1.0 | Score, Ask, leaderboard | Check each prefix. Rate 14.00. C leads with 8. Settle 11+ once. |
| K21 · Defer — optional B | Research S2 wide, no-ball four, single, dot, bowled, two, bye, dot | Seven off bats plus three extras, eight rows (17, 18, 21–23, 32). | 10/1 | 6 · 1.0 | Replay, Ask, points | If B includes byes: compare legal counts 0,0,1,2,3,4,5,6 and team totals 1,6,7,7,7,9,10,10; settle 6-10 once. Baseline rejects the bye without a transition; use supported whole-over fixtures K20/K22 for successful baseline tests. |
| K22 · Live | Research S1 separate over of 0,1,0,0,0,1 | Six legal deliveries (17). | 2/0 | 6 · 1.0 | Rate, replay | Rate 2.00. Do not join this excerpt to K02. |
| K23 · Live | First innings 10/2 after 29, dot | Five-over limit reached (13.3 and D01). | 10/2 | 30 · 5.0 | Innings, predictions | Settle last over. Preserve scorecard. Chase begins 0/0 at 0.0, target 11, next sequence. |
| K24 · Live | First innings 21/9 after 14, legal bowled | All out before limit (13.3, 32). | 21/10 | 15 · 2.3 | Chase, awards | No eleventh wicket. Settle the started partial over once on actual over runs (D09/P06); void never-started targets. Target 22. |
| K25 · Live | Target 11, 10/0 after 4, wide | Winning extra ends match immediately (16.6, 22.6). | 11/0 | 4 · 0.4 | Result, replay | Settle started partial over once including winning extra. No further chase ball. Next match has an independent leaderboard; D05 history and sequence policy remains open. |
| K26 · Live | Target 11, 10/0 after 4, no-ball called before a later hit | Immediate penalty wins before further action (16.6.1, 21.14). | 11/0 | 4 · 0.4 | Result, batter, Ask | Ignore post-result hit. Contrast K04. No extra batter runs. Settle started partial over once including winning extra. |
| K27 · Live | Target 11, 9/0 after 3, legal boundary four without completed runs | Credit the full winning boundary (16.6.3). | 13/0 | 4 · 0.4 | Score, Ask, awards | Credit four to striker. Settle started partial over once on actual runs; void never-started targets. |
| K28 · Live | Target 11, 10/0 after 5, legal single | Chase and over complete together (16.6 and D09). | 11/0 | 6 · 1.0 | Result, points | Award completed over once despite match end. Replay must not award again. |
| K29 · Live | Target 31, 30/3 after 29, final dot | Equal completed totals give a tie (16.5.1). | 30/3 | 30 · 5.0 | Result, loop | Settle last over, record tie and start next cycle without a tie-break. |
| K30 · Live | Target 31, 29/3 after 29, final dot | Chasing team finishes one run short of parity (16.2). | 29/3 | 30 · 5.0 | Result, loop | Show first side won by one run. Preserve final sequence through restart. |
| K31 · Live | Legal LBW, no runs | Valid dismissal if adjudged (36). | 0/1 | 1 · 0.1 | Wickets, feed | New batter faces unless the over or innings ends. |
| K32 · Defer | No-ball, valid run-out during first attempted run, none completed | Run-out can stand despite no-ball (21.17, 38). | 1/1 | 0 · 0.0 | Wickets, extras | Exclude this combination. Avoid a universal rule that illegals can never take wickets. |
| K33 · Defer | Wide, striker validly stumped, no attempted run | Stumping can stand on a wide (22.9, 39). | 1/1 | 0 · 0.0 | Wickets, commentary | Reject unsupported stumping input without silently counting it as bowled. |
| K34 · Live | Clean legal catch, no other runs | Caught dismissal (33). | 0/1 | 1 · 0.1 | Wickets, strike | New batter faces unless over or innings ends. Repeat on sixth legal ball: surviving batter faces next over. |
| K35 · Defer | Dead before striker has an opportunity, no runs or penalties | Does not count in this circumstance (17.3.2.1, 20). | 0/0 | 0 · 0.0 | Sequence, window | Keep interruptions outside generated outcomes. Do not classify all dead balls as invalid. |

**Other exclusions resolved under D02.** No tournament-specific free hit, Super Over, rain adjustment, fielding restrictions, overthrows, exceptional penalty runs or other dismissal types. A no-ball in this demo creates no special next-delivery state. This is a limited synthetic format. No general claim of complete cricket simulation is intended.

## Decision batch

### Batch 6A checkpoint (23 Dec 2026 IST)

The entrant authorized documentation-only checkpoints of 6A.1–6A.9 on the existing private decision PR. This table indexes the authoritative entries above; it is not a second decision log. 6A.1–6A.5 remain as previously approved and verified; subsequent choices and audit gaps are recorded below.

| Discussion | Disposition | Authoritative registry entries / scope |
| --- | --- | --- |
| 6A.1 — Domain language | RESOLVED | T14: isolated domain packages in TypeScript; T01–T03 remain open for technology/runtime/deployment choices. |
| 6A.2 — Cricket matrix | VERIFIED (existing decisions; no new choice) | D01–D04, S01–S08 and K01–K35 checked; the entrant confirmed this was a verification step, not a separate approval. The later 6A.4 scope overrides earlier fixture-only classifications. Matrix cases are derived examples/verification candidates, not evidence of implementation or comprehensive cricket coverage. |
| 6A.3 — Essential cricket facts | RESOLVED | S09: essential score/players/over/innings/result facts only; detailed statistics deferred unless needed by mandatory or separately approved scope. |
| 6A.4 — Supported outcomes | RESOLVED baseline, optional extension OPEN | D02/S02: Option A; S11: possible later Option B; matrix and affected checks reconciled. |
| 6A.5 — State transitions and integrity | RESOLVED for the approved architecture | S10: immutable pure transitions and explicit domain events; T04/T05: stored state/history and atomic accepted delivery/state/sequence policy; T15: deterministic replay and checkpoint verification including partial innings endings and restart; V03: independent expected-result tests. Wider persistence/provider/schema/concurrency/recovery and verification choices remain open. |
| 6A.6 — Delivery generation | RESOLVED | S06: calibrate configurable static historical T20/IPL weights and supported variants, injectable seeded tests, fresh future randomness on production restart; no RNG state persistence. S14: five-season sample; finalized 50/50 opening overs 1–5 + death overs 16–20 blend and v2.0.0 numeric table. |
| 6A.7 — Domain testing | RESOLVED | V12: hybrid example-based, invariant-based and seeded randomized simulation tests with independent expected results. Dedicated property-based framework deferred; Node.js/Vitest approved (T16), exact counts/seeds pending. |
| 6A.8 — Independent API contract testing | RESOLVED, deferred immediate focus | V13: initially provisional, subsequently explicitly approved hybrid approach. No immediate implementation or requirement to begin before isolated cricket work. |
| 6A.9 — Work organization and PR boundaries | RESOLVED division; execution not authorized | V14: one domain implementation PR and separate independent verification PR; shared interface first. T16: sequential-default contract-first workflow, strict TypeScript/Node.js/Vitest approved; concrete interface and integration details pending. No implementation authorization inferred. |

### Supplementary gap audit — resolved policy checkpoint

The post-6A.9 audit checked all nine dispositions against the approved registry/matrix, competition brief and later approvals. It identified four substantive questions, subsequently discussed and approved by the entrant. The table records their settled policy and remaining implementation details.

| Gap | Registry reference | Disposition |
| --- | --- | --- |
| G6A-1 — Generated proposal vs credited delivery | S12 | RESOLVED: context-independent supported proposals, scorer-owned credited delivery and replay; exact interface pending. |
| G6A-2 — Terminal transitions and domain events | S13 | RESOLVED: retained terminal state and single over closure, attribution, deduplicated coincident checkpoints and separate initialization; exact schema pending. |
| G6A-3 — Calibration methodology | S14 | RESOLVED: five completed IPL seasons, finalized 50/50 opening + death blend, classification, validation, provenance, and v2.0.0 weights. |
| G6A-4 — Shared contract/toolchain/integration | T16 | RESOLVED: sequential-default contract-first implementation and separate verification, Node.js/Vitest; exact types/interfaces and work-package grants follow. |

The audit's additional test cases are tracked under V12 as coverage candidates; exact interface-dependent expectations remain conditional until Pass 0. Do not treat the audit as an implementation review or passing test evidence. Existing unrelated open decisions (e.g. D05/D08, P01–P03, D14, auth, storage, scheduler, AI, contracts, deployment) remain open; they need not block isolated domain work once its own contract is settled. The README is updated in this final gap-resolution checkpoint to reflect the actual planning/handoff status. No new dependencies, code, framework, infrastructure, agent execution, paid services, merge or public publication are authorized by this checkpoint.

**Status (23 Dec 2026):** Cricket format, cadence, immediate transitions, durable recovery, normal prediction windows, partial-over settlement, per-match leaderboard scope, transactional settlement, core access rules, and contract/security policies are approved. D05, D08, P01–P03, P07, guest AI commentary, evaluator admin credentials, authentication ownership/validation/session choices, and D14 remain open. The labels below group existing questions for this review. They do not create a second decision log. Record each approved choice under its registry ID, including any exceptions. Preserve any unresolved part. No choice in this batch authorizes construction, a new dependency, Git changes, provider calls, spending, publication or deployment.

| Choice | Recommended position | Trade-off or alternative |
| --- | --- | --- |
| 1 · Cricket · D01–D03, S01–S06 | RESOLVED: five overs per innings, 11 players per team, randomized persisted toss and batting choice, legal bowled/caught/LBW, conventional run rate, limit/all out/chase/tie rules, simple weighted randomness with offline historical calibration and fresh future randomness after restart (S06/S14). | Option A baseline: same live/scorer outcome set; byes/leg-byes/complex extras deferred, Option B possible later (S11); run-outs excluded. |
| 2 · Timing and recovery · D04–D05, S07–S08, W01–W02, W07 | RESOLVED D04/S07/S08: 2.7 seconds (2.5 if needed), immediate transitions, resume last durable delivery without invented backlog, single simulator advancer. D05 and W01/W02/W07 remain OPEN. | History visibility vs durable replay retention and cursor/sequence policies still need resolution; neither tick target guarantees live compliance. |
| 3 · Predictions · D06–D10, P03–P07 | RESOLVED D06/D07/D09/D10/P04–P06: ordinary windows open at preceding over start; immutable picks; atomic first-delivery lock; idempotent retries; settle every started over once on actual runs including extras, void only unstarted targets; independent per-match leaderboards. | OPEN D08 (adjacent points), P03 (boundary windows), P07 (ranking), D05 (history). |
| 4 · Prediction identity · P01–P02 | OPEN. Entrant prefers unique internal match IDs and conventional innings 1/2; continuous wire innings numbering or an additional match/window identifier remain alternatives. | Bare identical delayed requests cannot distinguish matches without extra identity. No new required fields or final numbering policy approved. |
| 5 · Access and simulation · D11, D14, I01–I10 | APPROVED public score/leaderboard/chat reads, authenticated fan predictions/posts/Ask, admin-only simulation and server-side authorization. I06–I10 resolved for contract, 422, health, testing/docs and basic security. | OPEN guest AI commentary and evaluator admin credential delivery; I03–I05 deferred until stack, including possible Supabase/Node hybrid (resolved 27 Dec 2026; admins also gained fan capabilities under I01). D14 effect awaits independent Claude assessment; advancing one delivery is tentative. |
| 6 · Chat · D12, C01–C02 | Five admitted attempts per fan per match across tabs in a rolling ten seconds. Expire at ten seconds. Limit first with 429, moderate admitted text, return 422 for abuse. Count blocks and timeouts. | Counting published messages alone is friendlier during outages but leaves repeated model calls less bounded. The brief fixes 422 for abuse and does not specify mixed-error priority. |
| 7 · AI behaviour · D13, A07–A09 | Recover one validated line per ball asynchronously. Answer current-game stats from stored facts, including ties. Refuse unknowns. Withhold unmoderated text. Report service failure separately from refusal or abuse. | A limited question set reduces coverage but makes incorrect numbers easier to detect. No model is selected. |
| 8 · Scope and feasibility · D15, V01, T02, T08–T10 | Defer optional features. Retain AC01–AC58 with the evidence distinctions above. Keep runtime and provider selection pending. Choose a zero-cost constraint or name a planning ceiling for a later feasibility review. | The research estimate of about USD 42.83 assumes two full months of specified base charges and 42 days of commentary. It excludes traffic, taxes, retries and interactive AI. No sustainable free route, paid eligibility, account capacity or approved budget has been established. |

**Evidence needed before technology selection.** Compare Node.js and FastAPI against the same socket, JSON, scheduling and deployment constraints. Check permitted hosting, regional access, storage growth, retention, total costs, model availability and actual account limits through 31 January. At 2.7 seconds, commentary alone averages 22.22 calls/minute. A 20-call/minute limit would already fail. The research’s free allowance falls short under its token assumptions. Treat prices and quotas as dated estimates. Any real tests require separate authorization.
