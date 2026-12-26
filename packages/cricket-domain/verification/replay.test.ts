/**
 * WP4 (T16 Pass 2) — independent replay / integrity checks (T15, S12,
 * REPL-023, CRIC-031/032).
 *
 * `replay` and `verifyReplay` reconstruct state from the *saved initial
 * configuration plus the canonical credited-delivery history* — they must not
 * use fresh randomness and must report (never pass) any divergent or
 * malformed authoritative history. These tests author their own histories
 * and corruption cases; expected results come from T15's comparison contract.
 */
import { describe, expect, it } from 'vitest';
import {
  applyCredited,
  advanceInnings,
  createMatchState,
  replay,
  scoreDelivery,
  verifyReplay,
  type CreditedDelivery,
  type MatchState,
} from '../src/index.js';
import {
  drive,
  firstInningsProposals,
  legal,
  makeConfig,
  noball,
  startChase,
  wicket,
  wide,
} from './helpers.js';

const cfg = () => makeConfig();

/** Drive a full match through the live path, capturing the canonical history
 *  (with contiguous seq) and the terminal authoritative state. */
function runFullMatch() {
  const config = cfg();
  let s = createMatchState(config);
  const credits: CreditedDelivery[] = [];
  let seq = 0;
  let live = s;
  const accept = (r: ReturnType<typeof scoreDelivery>): void => {
    if (!r.ok) throw new Error(`live transition rejected: ${r.rejection}`);
    seq += 1;
    const c = structuredClone(r.facts!.delivery);
    c.seq = seq;
    // inningsNumber / matchId / attribution fields are already on the credit
    // from the scorer; we only add the opaque durable seq marker here.
    credits.push(c);
    live = r.state;
  };
  // First innings: 12/3 over 30 legal balls → chase target 13 (S05).
  for (const p of firstInningsProposals(12, 3)) accept(scoreDelivery(live, p));
  live = advanceInnings(live).state!;
  // Chase reaches the target exactly: 1 +2 +1 +0 +0 +6 +1 +2 = 13, so the
  // final legal(2) is the terminal delivery and carries isChaseEnded (S12/S05).
  accept(scoreDelivery(live, legal(1))); // 1
  accept(scoreDelivery(live, noball(1))); // 3
  accept(scoreDelivery(live, wide())); // 4
  accept(scoreDelivery(live, wicket())); // wickets 1, still 4
  accept(scoreDelivery(live, legal(0))); // 4
  accept(scoreDelivery(live, legal(6, true))); // 10
  accept(scoreDelivery(live, wide())); // 11
  accept(scoreDelivery(live, legal(2))); // 13 → isChaseEnded, match over
  return { config, credits, terminal: live };
}

describe('replay reconstructs the authoritative state (T15, CRIC-031/032)', () => {
  // The live path never allocates a durable `seq` (T04/T05 is a later
  // workstream), so a live-checkpoint `verifyReplay` comparison must use the
  // seq-less history — otherwise the reconstructed `lastDelivery` (which
  // carries the grafted `seq`) differs from the live `lastDelivery` by exactly
  // that one opaque marker.
  const stripSeq = (credits: readonly CreditedDelivery[]): readonly CreditedDelivery[] =>
    credits.map((c) => {
      const { seq: _s, ...rest } = c;
      void _s;
      return rest as CreditedDelivery;
    });

  it('replay(config, history) equals the live terminal state, field for field', () => {
    const { config, credits, terminal } = runFullMatch();
    const noSeq = stripSeq(credits);
    const out = replay(config, noSeq);
    expect(out.ok).toBe(true);
    expect(out.applied).toBe(noSeq.length);
    const v = verifyReplay(config, noSeq, terminal);
    expect(v.verified).toBe(true);
  });

  it('a seq-marked history replays cleanly (durable-sequence integrity path)', () => {
    const { config, credits } = runFullMatch();
    // `credits` carry a contiguous 1-based `seq`; replay exercises the
    // contiguity check and applies every record.
    const out = replay(config, credits);
    expect(out.ok).toBe(true);
    expect(out.applied).toBe(credits.length);
  });

  it('replay is a pure function of (config, history): same inputs → same state', () => {
    const { config, credits } = runFullMatch();
    const a = replay(config, stripSeq(credits)).state;
    const b = replay(config, stripSeq(credits)).state;
    expect(a).toEqual(b);
  });

  it('a history ending mid-innings reconstructs the same non-terminal state', () => {
    const config = cfg();
    let s = createMatchState(config);
    const credits: CreditedDelivery[] = [];
    for (const p of [legal(2), wide(), noball(0), legal(4, true)] as const) {
      const r = scoreDelivery(s, p);
      expect(r.ok).toBe(true);
      s = r.state;
      credits.push(structuredClone(r.facts!.delivery));
    }
    const out = replay(config, credits);
    expect(out.ok).toBe(true);
    // 2 (legal) + 1 (wide) + 1 (no-ball extra) + 4 (legal four) = 8.
    expect(out.state.innings.teamRuns).toBe(2 + 1 + 1 + 4);
    expect(out.state.innings.legalBalls).toBe(2);
  });
});

describe('corrupted / adversarial history is reported, never passed (REPL-023)', () => {
  it('a duplicated seq is a discrepancy', () => {
    const { config, credits, terminal } = runFullMatch();
    const dup = [...credits];
    dup.splice(5, 0, structuredClone(credits[4]!));
    const out = replay(config, dup);
    expect(out.ok).toBe(false);
    expect(out.discrepancy).toMatch(/seq|duplicate|missing|out-of-order/);
    const v = verifyReplay(config, dup, terminal);
    expect(v.verified).toBe(false);
  });

  it('a missing record is a discrepancy even when seq gaps themselves are allowed', () => {
    const { config, credits } = runFullMatch();
    const gapped = credits.filter((c, i) => i !== 7);
    const out = replay(config, gapped);
    expect(out.ok).toBe(false);
    expect(out.discrepancy).toBeTruthy();
  });

  it('a strictly increasing gapped seq still replays (ASM-06 / D05)', () => {
    const { config, credits } = runFullMatch();
    const gappedSeq = credits.map((c, i) => ({ ...c, seq: (c.seq ?? i + 1) + 20 }));
    expect(replay(config, gappedSeq).ok).toBe(true);
  });

  it('an out-of-order pair is a discrepancy', () => {
    const { config, credits } = runFullMatch();
    const swapped = [...credits];
    const a = swapped[2]!;
    swapped[2] = swapped[3]!;
    swapped[3] = a;
    expect(replay(config, swapped).ok).toBe(false);
  });

  it('a record with wrong striker attribution is a discrepancy', () => {
    const { config, credits } = runFullMatch();
    const bad = structuredClone(credits[3]!);
    bad.striker = 'Z9'; // not on the crease at that point
    credits[3] = bad;
    expect(replay(config, credits).ok).toBe(false);
  });

  it('a non-canonical credit (teamDelta ≠ batterDelta + extrasDelta) is a discrepancy', () => {
    const config = cfg();
    // Correct attribution (innings 1: team 0 bats, so the fielding side's
    // opening bowler G1; striker A1) so the replay passes the per-record
    // attribution guards and reaches the canonical-delta guard it is named for.
    const c: CreditedDelivery = {
      matchId: config.matchId,
      inningsNumber: 1,
      overIndex: 0,
      striker: 'A1',
      bowler: 'G1',
      deliveryType: 'legal',
      legalBall: true,
      teamDelta: 3,
      batterDelta: 1,
      extrasDelta: 1, // 1+1 = 2 ≠ 3 → non-canonical
      qualifier: 'running',
    };
    const out = replay(config, [c]);
    expect(out.ok).toBe(false);
    // The rejection is reported by applyCredited as a canonical-credit fault.
    expect(out.discrepancy).toMatch(/credit rejected|invalid_delivery/);
    expect(out.state.innings.teamRuns).toBe(0);
  });

  it('a history claiming to end the chase with isChaseEnded out of sync with the totals is a discrepancy', () => {
    const { config, credits } = runFullMatch();
    // The terminal delivery is legal(2), not a wide. The totals say the chase
    // ended, so a record that omits isChaseEnded is non-canonical (S12).
    const last = structuredClone(credits[credits.length - 1]!);
    expect(last.deliveryType).toBe('legal');
    expect(last.isChaseEnded).toBe(true);
    delete last.isChaseEnded;
    const flipped = [...credits.slice(0, -1), last];
    expect(replay(config, flipped).ok).toBe(false);
  });

  it('post-match records in the history are rejected (INNI-007, no fabricated success)', () => {
    const { config, credits, terminal } = runFullMatch();
    const extra: CreditedDelivery = {
      ...(terminal.lastDelivery ?? structuredClone(credits[credits.length - 1]!)),
      seq: credits.length + 1,
      legalBall: true,
      deliveryType: 'legal',
      teamDelta: 1,
      batterDelta: 1,
      extrasDelta: 0,
      qualifier: 'running',
    };
    delete extra.isChaseEnded;
    const out = replay(config, [...credits, extra]);
    expect(out.ok).toBe(false);
    expect(out.discrepancy).toMatch(/rejected/);
  });

  it('applyCredited is the replay path: it accepts a canonical credit and rejects garbage', () => {
    const { config, credits } = runFullMatch();
    const out = replay(config, credits.slice(0, 4));
    expect(out.ok).toBe(true);
    const next = credits[4]!;
    const r = applyCredited(out.state!, next);
    expect(r.ok).toBe(true);
    // Garbage credit: negative delta.
    const bad: CreditedDelivery = { ...next, teamDelta: -1, batterDelta: -1, extrasDelta: 0 };
    expect(applyCredited(out.state!, bad).ok).toBe(false);
  });
});
