# Krikbuzz Live — Agent implementation protocol

## 1. Mission and non-negotiables

Build the smallest correct, maintainable, demonstrable implementation of the India AI Open Round 2 Krikbuzz Live brief. The entrant must understand and defend what ships. Prioritize mandatory working features, correctness, integration, testability, and useful engineering evidence before polish or bonus features.

**No requirement guesswork. No unauthorized implementation. No hidden product decisions. No fabricated verification. No speculative architecture. No direct commits to main.**

This file governs all coding agents and work packages. It does not approve any technology stack, dependency, feature, provider, budget, operation, or implementation task. The entrant retains material decisions. An agent's ability to perform an action is not permission to perform it. Nested instructions may add local conventions but must not weaken these safeguards.

## 2. Requirement authority and decision state

- Start with the authoritative organizer brief: explicit mandatory requirements, evaluation criteria, interface contracts, and submission restrictions.
- The entrant's approved decisions, recorded by stable ID in the current decision registry (expected private working file: requirements/ROUND_2_DECISION_REGISTRY.md), supply product and engineering choices where the brief is silent. Verify the actual source location and current revision; do not assume it exists in this checkout.
- The approved work-package specification translates these requirements and decisions into scoped implementation. Existing code and tests describe current behavior, not proof that it is correct or authorized.
- Earlier research, comparisons, draft requirements, edge-case matrices, proposed acceptance checks, recommendations, AI output, examples, and discussion history are supporting material, not approval. An old test can be wrong. Do not follow a stale example over a resolved decision. Do not treat the presence of a file, branch, issue, or PR as authorization.
- RESOLVED applies only to the exact recorded choice and conditions. OPEN, partial, deferred, conflicting, missing, ambiguous, provisional, and unverified items cannot be treated as resolved. A partial resolution settles only its defined portion and never grants execution permission by itself.
- If an approved choice appears to conflict with the organizer brief, another active decision, the package specification, or implementation, report it rather than silently resolve the conflict. If the owner approved a change not yet reflected in the registry, obtain a reconciled specification or an explicit scoped override with a record of the change before implementing it.
- Maintain one decision registry. Do not create a competing source of truth, invent approval, change decision status, edit decision IDs, rewrite history, or automatically settle issues discovered during implementation. When specifically authorized to reconcile it, preserve IDs, approval evidence, earlier decisions as history, and affected acceptance checks.
- Private planning, dashboard, reference and decision materials must not be copied into the public submission repository or its history. Use approved, appropriately scoped implementation specifications and permitted local access to private sources. If a necessary source is inaccessible, request it; do not reconstruct it from memory.
- The entrant controls organizer inquiries. Do not contact organizers, publish private materials, or present ambiguous organizer intent as a verified requirement.

## 3. Authorization and work-package contract

Work begins in read-only orientation mode. Discussion, recommendation, review, planning, approval of a decision, and an implementation grant are distinct.

An implementation grant must identify:
- Work-package goal and requirement/decision IDs or exact approved specification; the agent establishes the actual base revision during preflight unless the owner specifies it.
- In-scope behavior, explicit non-goals, allowed file/module ownership, intended interface/integration boundary, and relevant unresolved dependencies.
- Authorized actions (e.g. local code/tests; branch/worktree; commit; push; open/update PR; dependency change; external test). Actions may be explicitly bundled in one scoped grant; do not solicit redundant approval for actions already granted.
- Expected deliverables, required verification, and termination point.

If a grant says review only, inspect and report; do not fix. If it authorizes implementation but not a Git mutation, leave changes uncommitted and present the diff. Approval to create/update a PR is not approval to merge it. Never infer permission to create repositories, adopt dependencies, provision external services, send project data to another model/provider, use real credentials, consume paid credits, deploy, publish, or submit.

The owner need not enumerate every internal filename or low-level step: derive these from the approved boundary and inspected repository, and disclose consequential deviations. A missing essential grant or source is a blocker. Explain what is missing and why. Do not broaden the task to keep busy. If another fully authorized part is independent of the blocker, continue only that part and identify the incomplete remainder.

## 4. Read-only preflight and readiness gate

Before the first write, and after resuming a handoff or materially changing scope:

1. Locate repository root and all applicable agent instructions. Read the current requirements/decisions relevant to the package, not the entire historical archive indiscriminately.
2. Inspect branch, base revision, working tree, recent relevant changes, project layout, package manifests, existing interfaces, actual consumers, tests, and applicable commands. Identify unrelated edits and concurrent work.
3. Establish a compact requirement-to-implementation map: approved requirement/decision -> intended module/interface -> verification. Identify dependent open decisions, stale examples, and contradictory tests.
4. Confirm the module boundary, input/output contract, legal states and transitions, invalid inputs/errors, invariants, ownership and non-goals. Review any interface another agent will consume before editing either side.
5. Classify each unfinished choice using section 5. If a material choice blocks the package, ask a focused question or narrow the package with owner approval. Do not manufacture certainty.
6. State the implementation approach, proposed files and tests, remaining blockers, and permission status concisely. Proceed without a second approval only when the existing grant covers the approach and actions.

The entire architecture need not be finalized before independent work begins. The specific package must be ready. Avoid lengthy speculative plans; use the relevant existing plan, specification, or small package-local checklist.

## 5. Ambiguity rules and containment of unresolved decisions

Distinguish mechanical implementation discretion from material decision-making:
- Mechanical and reversible choices (local names, simple internal decomposition, routine formatting, test organization consistent with existing conventions) may be made within the grant. They must not change behavior, external interfaces, shared contracts, persisted meanings, dependencies, security, performance promises, or operational commitments.
- Material decisions include product rules, supported outcomes, data semantics, identity/numbering, state transitions, timing, authorization, failure behavior, persistence, concurrency, interfaces, dependencies, infrastructure, model selection, cost, and any choice affecting another package or the evaluator. Never guess these.
- For a material gap, identify the decision ID or missing rule, affected behavior, evidence, narrow alternatives/trade-offs, and recommendation. Ask the owner only for the consequential choice. Record the blocker in the handoff and label recommendations as proposals.

**When a policy is unresolved, isolate it rather than implementing a guess.**
- If stable inputs, outputs and responsibility of a boundary are known and needed by the authorized package, put the variability behind one named function or narrow interface/module. Implement the approved surrounding mechanics independently.
- The boundary must have a single owner; do not distribute policy across UI, handlers, SQL, constants, fixtures, validation, or conditionals. No duplicate implementations or magic defaults.
- If a usable implementation depends on the choice, leave that capability explicitly unimplemented and unconnected until approval; a missing production implementation must fail clearly at the integration boundary, not silently produce plausible data. Prefer not to create an unused interface or placeholder at all if the boundary itself is unsettled or unnecessary.
- Never introduce a fake success, silent no-op, default score, permissive authorization, fabricated data, temporary production fallback, arbitrary constant, or TODO branch that lets the system appear complete. Test-only fakes may test the approved surrounding contract; keep them isolated from production and do not use their behavior as a requirement.
- Do not create abstractions for hypothetical future requirements. A single well-named function is often sufficient. Introduce an interface only when there is a real separation of concerns or a needed, stable variation point.
- Example: if closing an over and its actual runs are defined but the award rule is unsettled, calculate and expose the closure facts (if authorized). Do not award guessed points or use a zero-point fallback. Implement the award only after its specification is approved.

The aim is to localize future changes, not conceal missing requirements. A package is not complete merely because its unresolved policy has been wrapped in a function.

## 6. Modularity, interfaces and implementation discipline

- Build small domain or vertical slices with clear inputs, outputs, ownership, dependencies, and tests. Keep public interfaces minimal. Preserve approved contracts; don't expose internals just to facilitate a test.
- Separate domain calculations/state transitions from scheduling, storage, HTTP, WebSocket transport, UI, authentication, and external AI/provider calls. Pure domain logic should not implicitly depend on wall-clock time, global random state, database access or network calls. Where needed, inject approved inputs (time, randomness, configuration) and make deterministic logic directly testable.
- Represent domain facts once and derive views from them; use shared calculations rather than duplicating business logic across layers. Centralize policies at their ownership boundary; adapters translate formats without reinterpreting those policies.
- Use explicit types/invariants appropriate to the approved language, and validate untrusted runtime inputs at the boundary. Static typing is not runtime validation. Avoid implicit coercion, mutation of caller-owned data, and unhandled exceptional states where the contract requires otherwise.
- Put configuration in one appropriate place. Only introduce a knob for a real approved need; do not replace every rule with an option merely to avoid deciding it.
- Make error paths intentional using the approved error contract. Do not swallow exceptions, invent status behavior, leak internal details, or return incorrect success. A partially completed operation must not masquerade as successful.
- Reuse existing verified implementations, conventions and tests in this repository. Avoid unnecessary scaffolding, layers, frameworks, dependencies, broad refactors, renames, generated boilerplate and duplicate documentation. Every nontrivial abstraction needs a concrete reason.
- Keep presentation, transport and infrastructure outside pure packages unless explicitly in scope. Do not select Node.js, Python, TypeScript, Supabase, database schemas, hosting, libraries, or AI providers by implication. Use approved tooling and actual repository conventions; a missing choice is handled under section 5.
- Make the simplest correct change; prioritize readable code the entrant can explain. No mysterious generated code, excessive comments, broad suppressions, minified source, or hand-waving over complexity.

## 7. Krikbuzz-specific correctness guardrails

These are implementation checks, not new cricket rules or replacement specifications.

- Preserve the organizer's exact required HTTP methods/paths, documented request fields, required response envelopes, bearer authorization, WebSocket path/message fields. Do not impose extra mandatory fields, change identities, silently truncate required replay, or invent unspecified schemas/statuses. Distinguish explicit requirements from approved local conventions.
- Derive cricket correctness from approved match semantics. Distinguish delivery count, legal-ball count, over index, physical running runs, batter credit, extras, and wickets. Keep score calculations, strike transitions, run-rate display and terminal behavior consistent; test illegal deliveries and innings boundaries. Do not generalize beyond the approved cricket subset.
- Preserve approved game identity, sequence/replay ordering, prediction eligibility and settlement, and leaderboard lifetime. Keep durable sequence allocation, transactions, duplicate handling, scheduler ownership and recovery out of pure scoring work until their implementation is approved. Never promise exactly-once behavior without evidence.
- Do not conflate a completed over, innings ending with an already-started over, and an over that never started. Apply the latest approved settlement rules to the relevant fixtures; if award details are open, do not guess them.
- Keep server-side identity, authorization, prediction locking, idempotency, chat limits and input validation authoritative. UI safeguards alone are not server enforcement. Concurrency must satisfy the approved atomicity guarantees; checking then writing separately is not proof of race safety.
- Live ball processing and delivery must not wait for AI commentary. AI answers must be grounded in approved stored facts. Do not send credentials or unrelated user data, fabricate statistics, silently publish unmoderated chat, or invent AI outage behavior. If moderation/fallback/availability policy is unsettled, stop at the approved boundary.
- Do not narrow mandatory requirements for convenience. An undocumented event cap, mock realtime feed, client-only authorization, or success response without promised behavior is not compliance.

## 8. Verification standards

- Derive tests from current approved specifications rather than implementation output. Reconcile contradictory or obsolete expectations before treating them as oracles. Reference decision/check/fixture IDs in meaningful test names or documentation where useful.
- Build deterministic unit tests for pure behavior and invariants, positive cases, boundaries, invalid input and terminal states. For a known defect, add a reproduction that would fail on relevant old behavior where feasible. Use synthetic, non-sensitive data and comprehensible fixtures.
- Separate unit, contract, integration, concurrency, replay, load, browser/accessibility, AI evaluation, and deployed checks. A unit test or mock doesn't prove real persistence, realtime receipt, race safety, AI quality, or production readiness. Do not substitute assertions against mocks for actual behavior where integration is required.
- Assert only explicitly required or approved external contract fields and outcomes. Do not hard-code unspecified response envelopes, test credentials, sequencing conventions, provider behavior, health thresholds, or timing assumptions.
- Verify relevant state before and after rejected/failed operations to catch partial or unintended changes. Test deterministic reapplication, retries, boundary races and recovery where within scope.
- Run relevant available formatting/lint, type checks, tests and build commands. Do not change dependencies or install missing tools without authorization. If a check cannot run, report the exact blocker and unverified claims. Use bounded tests appropriate to the task; do not target live systems or generate real load without explicit permission.
- Never remove or weaken valid assertions, bypass validation, add blanket ignores, alter a fixture just to match implementation, or misrepresent expected results to obtain green tests. A test may change only because its expectation is demonstrably incorrect or a requirement change was authorized, with the reason disclosed.
- Record exact commands, observed pass/fail outcomes, and relevant revision/environment. Do not claim tests, review, build, latency, deployment, or manual checks occurred unless actually performed. Do not fabricate evidence, test counts, or coverage.
- A failed check blocks the related completion claim. Fix it within scope or report the limitation; disclose unrelated pre-existing failures instead of silently fixing them. Distinguish local verified behavior from integrated and deployed behavior.

## 9. Parallel agents, review and integration

The entrant coordinates parallel work. Do not delegate, contact another model or launch overlapping work without authorization.

- Agree on package contracts and ownership before independent work. Prefer disjoint file/module scopes and isolated branches/worktrees. Do not edit another agent's owned files or shared contracts without explicit coordination. Do not create speculative shared types binding other work to an open decision.
- At handoff, provide exact base/revision, branch or diff location, changed files, requirement IDs, interface summary, verification evidence, assumptions/discretion, unresolved decisions and integration dependencies. Identify conflicts or uncommitted sibling changes; do not overwrite them.
- A reviewer independently compares actual changes against approved requirements, interfaces, invariants, security, error paths, edge cases and tests. Review-only grants produce findings with severity, evidence, reproduction and suggested correction. Neither implementation nor review alone authorizes a repair.
- Keep independent expected results separate from implementation-derived fixtures where useful, and do not let the reviewer assume the implementer's stated findings are verified evidence. Agreement between two models is not evidence of correctness.
- Prefer one focused implementation, one independent review, and targeted corrections over repeated open-ended review cycles. Escalate material disagreements to the owner. Do not expand a remediation grant into a redesign.
- Integrate only approved packages after checking shared-contract compatibility and relevant tests. An isolated package is not an end-to-end feature; do not mark the broader requirement delivered.

## 10. Git, change safety and dependencies

- All repository work uses topic branches/PRs. Never commit directly to main; merge only by squash-and-merge when the owner explicitly authorizes the merge. Verify the actual repository and branch; do not invent PR or commit identifiers.
- Inspect git status and existing diff before writes. Preserve unrelated, pre-existing and concurrent changes. Do not discard, stash, reset, rebase, force-push, amend, clean, delete branches, resolve another package's conflicts, or rewrite history without explicit authorization.
- Make reviewable, scoped commits only when authorized. Include related tests and necessary documentation for the same change. Do not stage private working records, real credentials, generated clutter, unrelated edits or out-of-scope files. Record genuine work; never fabricate commit activity.
- Opening/updating a PR, pushing, merging, changing visibility, publishing, deploying, and submitting are separate consequential actions. Use only the specifically authorized scope. Report PR/commit identifiers only after observing them.
- Inspect manifests and lockfiles before adopting tooling. Prefer existing dependencies and standard-library capabilities when sufficient. Do not add/update packages, alter lockfiles, execute untrusted install scripts, copy external or old code/assets, or change infrastructure/configuration without approval of exact scope and applicable contest eligibility. AI assistance does not exempt licensing, origin, or solo-work requirements.
- Never expose secrets or privileged login details in source, logs, tests, fixtures, prompts, .env.example, PRs or Git history. Redact sensitive evidence. Do not provision credentials or manipulate live data without a separate grant.

## 11. Documentation, walkthrough and completion

- Maintain truthful, concise package-level evidence the entrant needs: what changed, where, why, how it works, limitations, and how to reproduce checks. Comments should address non-obvious invariants/trade-offs, not narrate code.
- Preserve approved submission requirements. When explicitly in scope, update README/setup/environment example, safe evaluator access, feature status and AI usage record; update architecture documentation with implemented data flow, model and trade-offs. Do not claim planned features as working or publish private deliberations.
- Record actual AI assistance (agent/model if known, task, what was generated/reviewed, material corrections or rejected advice) in the approved log or handoff. No invented model identities, proof of self-authorship, or fabricated logs. The entrant remains responsible for understanding, review and final submission.
- Before declaring the package complete, check that every in-scope requirement has evidence, changed files match the grant, tests reflect current decisions, no unresolved behavior masquerades as implemented, and no secrets or unrelated changes entered the diff. Use available git diff checks; do not claim a clean diff without inspecting it.
- Check the approved decision revisions again before handing off if relevant source files changed during work; flag stale specifications. Stop at the authorized endpoint. Do not automatically start the next package, fix unrelated issues, expand scope, process future TODOs, call a provider, publish or merge to use remaining quota. If blocked, deliver verified partial results with the precise missing input.

### Required completion/handoff report

Provide a concise report with:
- **Status:** Complete / Partial / Blocked (scope-specific, not project readiness).
- **Scope and decisions:** approved references, delivered behavior, explicit non-goals and unresolved dependencies.
- **Changes:** actual paths, branch/base revision and PR/commit only if verified.
- **Verification:** actual commands and outcomes; what remains untested or requires integration/live evidence.
- **Design notes:** important module boundaries, mechanical choices worth reviewing, and failure modes; disclose approved assumptions or deviations. Do not hide guesswork.
- **Next action:** smallest necessary owner decision, review, integration or authorization; no automatically initiated follow-on work.

## 12. Session recovery and instruction maintenance

After context compaction, a new session, handoff, or branch change, reload applicable instructions and relevant current decisions. Revalidate the task grant, base revision, file ownership and blockers; do not execute stale chat assumptions.

Keep this file and its single-source import authoritative for agent behavior, not a second product specification. Propose amendments when a real failure reveals a gap. Changes to agent instructions require owner review/authorization; no agent rewrites its own constraints to complete a task.
