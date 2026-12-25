# Superover (Krikbuzz Live)

A mobile-first cricket match centre for **AccioJob India AI Open**, Round 2.
Fans will follow a continuously simulated match, catch up after losing their
connection and predict the next over's runs.

## Planned demo

- Continuous, two-innings matches: five overs per innings and 11 players per team,
  targeting a delivery every 2.7 seconds (2.5 if needed for measured compliance).
- Live scorecards, ball-by-ball history and ordered reconnect replay.
- Guest viewing, authenticated fan interactions and server-authorized admin simulation.
- Next-over predictions, actual-run settlement for started overs (including partial
  overs), and a per-match leaderboard.
- Match chat with rate limits and AI moderation; AI commentary and Ask the Match
  using authoritative match facts.

## Cricket domain design

The first implementation workstream is the isolated cricket domain in TypeScript.
A static, historically calibrated weighted generator proposes supported outcomes;
a deterministic, immutable scorer validates them, applies cricket rules and returns
canonical credited deliveries, next state and structured closure facts. Supported
outcomes include ordinary bat runs, wides, no-balls with supported bat runs, and
legal bowled, caught and LBW dismissals. Byes, leg-byes, run-outs, complex extras
and free-hit behavior are deliberately outside the baseline. The design permits
later explicitly approved extensions.

Planned persistence retains accepted history and authoritative state, verifies
their agreement by deterministic replay at completed overs, innings and matches
(including early endings), and on restart. Future production randomness is fresh;
seeded randomness is used for reproducible tests, not historical reconstruction.
Historical IPL calibration uses a finalized 50/50 blend of opening overs 1–5
and death overs 16–20. The live weights are in
`data/krikbuzz_5over_probabilities_final.json`.

## Verification and development status

Planning and decision consolidation are complete for the isolated-domain policy
checkpoint. No application implementation, executable tests, setup instructions
or live deployment are present yet. Exact shared domain interfaces and work packages
are next; backend, storage, scheduler, API, prediction points, AI/provider and
deployment choices still have separately scoped outstanding work.

The planned verification combines example-based, invariant-based and seeded
randomized simulation tests (strict TypeScript, Node.js and Vitest for isolated
domain tests). Independent verification follows the implementation against the
approved requirements, with remediation and reruns as needed. HTTP/WebSocket
contract testing is planned separately when the service is ready.

## Working references

- [Round 2 requirements](requirements/ROUND_2_STEP_2_REQUIREMENTS.md)
- [Decision registry](requirements/ROUND_2_DECISION_REGISTRY.md) — authoritative
  private planning record, including approved and open decisions.
- [Invariant catalogue](requirements/KRIKBUZZ_LIVE_INVARIANT_CATALOG.md) —
  subordinate verification reference; coverage candidates, not passing test evidence.
- [Agent guidance](AGENTS.md) and [implementation agent guidance](CLAUDE.md).

This is a private development repository. Review working documents and the entire
Git history before any public release; remove private planning records and
credentials from public materials. Setup, architecture documentation, environment
examples and deployment links will be added when the corresponding work is ready.
