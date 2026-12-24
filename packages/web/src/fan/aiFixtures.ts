import { createSeededRng } from '../connection';
import type { BallRow, Clock } from '../types';

export interface CommentaryEntry {
  readonly ballSeq: number;
  readonly status: 'ready';
  readonly text: string;
}

export type CommentaryStreamStatus =
  | 'fallback-only'
  | 'streaming'
  | 'complete'
  | 'failed';

export type CommentaryStreamEvent =
  | { readonly kind: 'chunk'; readonly text: string }
  | { readonly kind: 'complete' }
  | {
      readonly kind: 'error';
      readonly reason: 'failed' | 'timeout' | 'unavailable';
    };

export interface CommentaryStreamOptions {
  readonly clock: Clock;
  readonly seed?: number | undefined;
  readonly simulateOutcome?:
    | 'success'
    | 'failed'
    | 'timeout'
    | 'unavailable'
    | undefined;
}

/**
 * Provider-agnostic seam for fallback-first, progressively streamed AI commentary.
 * Real backend streaming adapters can implement this contract without UI changes.
 */
export interface CommentaryStreamProvider {
  qualifiesForAi(ball: BallRow): boolean;
  getFallbackCommentary(ball: BallRow): string;
  streamAiCommentary(
    ball: BallRow,
    onEvent: (event: CommentaryStreamEvent) => void,
    options: CommentaryStreamOptions,
  ): () => void;
}

export const COMMENTARY_BY_SEQ: Readonly<Record<number, string>> = {
  1: '0.1: Dot ball. Score holds at 0/0.',
  2: '0.2: 1 run taken. Score moves to 1/0.',
  3: '0.2 WD: Wide called; +1 extra run, ball to be rebowled. Score 2/0.',
  4: '0.3: Boundary, 4 runs. Score reaches 6/0.',
  5: '0.4: Wicket falls with no run added. Score 6/1.',
  6: '0.4 NB: No ball called; +1 extra run, ball to be rebowled. Score 7/1.',
  7: '0.5: Dot ball. Score holds at 7/1.',
  8: '0.6: 1 run completes the first over. Score 8/1 after 1.0.',
  9: '1.0 WD: Wide called to start the second over; +1 extra run. Score 9/1.',
  10: '1.1: Dot ball. Score holds at 9/1.',
  11: '1.1 NB: No ball called; +1 extra run, ball to be rebowled. Score 10/1.',
  12: '1.2: Dot ball. Snapshot point: 10/1 in 1.2 overs (RR 7.50).',
  13: '1.2 WD: Wide called; +1 extra run, legal balls stay 8 (1.2). Score 11/1 (RR 8.25).',
  14: '1.3: 2 runs added. Score moves to 13/1 in 1.3 overs.',
  15: '1.4: Boundary, 4 runs. Score moves to 17/1 in 1.4 overs.',
  16: '1.5: 1 run added. Score 18/1 in 1.5 overs (RR 9.82).',
};

const AI_COMMENTARY_CHUNKS_BY_SEQ: Readonly<Record<number, readonly string[]>> = {
  4: [
    ' Key moment:',
    ' first boundary',
    ' of the innings',
    ' lifts the score to 6/0.',
  ],
  5: [
    ' Breakthrough delivery:',
    ' the batting side loses',
    ' a wicket with the score at 6/1.',
  ],
  15: [
    ' Key moment:',
    ' boundary pushes the score',
    ' to 17/1 in 1.4 overs.',
  ],
};

/**
 * Single isolated boundary for AI commentary qualification.
 * Decision A03 remains open, so this fixture only qualifies high-impact events
 * (wickets and boundaries of 4+ runs) rather than every delivery.
 */
export function qualifiesForAiCommentary(ball: BallRow): boolean {
  return ball.wicketDelta === 1 || ball.runsDelta >= 4;
}

export function getFallbackCommentaryForBall(ball: BallRow): string {
  const known = COMMENTARY_BY_SEQ[ball.seq];
  if (known !== undefined) {
    return known;
  }

  const positionPrefix = ball.overLabel !== undefined ? `${ball.overLabel}: ` : '';
  if (ball.wicketDelta === 1) {
    return ball.runsDelta > 0
      ? `${positionPrefix}${ball.label}. +${ball.runsDelta} run and a wicket recorded.`
      : `${positionPrefix}${ball.label}. Wicket recorded.`;
  }
  if (ball.deliveryType === 'wide' || ball.deliveryType === 'no-ball') {
    return `${positionPrefix}${ball.label}. +${ball.runsDelta} extra run, delivery to be rebowled.`;
  }
  return `${positionPrefix}${ball.label}. +${ball.runsDelta} ${ball.runsDelta === 1 ? 'run' : 'runs'} recorded.`;
}

export function getCommentaryForBall(seq: number): CommentaryEntry {
  const text = COMMENTARY_BY_SEQ[seq];
  if (text !== undefined) {
    return {
      ballSeq: seq,
      status: 'ready',
      text,
    };
  }

  return {
    ballSeq: seq,
    status: 'ready',
    text: 'Delivery recorded in the live timeline.',
  };
}

function getAiChunksForBall(ball: BallRow): readonly string[] {
  const specific = AI_COMMENTARY_CHUNKS_BY_SEQ[ball.seq];
  if (specific !== undefined) {
    return specific;
  }

  if (ball.wicketDelta === 1) {
    return [
      ' Key moment:',
      ' wicket recorded',
      ball.overLabel !== undefined ? ` at ${ball.overLabel}.` : ' on this delivery.',
    ];
  }

  return [
    ' Key moment:',
    ` ${ball.runsDelta} runs added`,
    ball.overLabel !== undefined ? ` at ${ball.overLabel}.` : ' on this delivery.',
  ];
}

export const fixtureCommentaryProvider: CommentaryStreamProvider = {
  qualifiesForAi: qualifiesForAiCommentary,
  getFallbackCommentary: getFallbackCommentaryForBall,
  streamAiCommentary(ball, onEvent, options) {
    if (!qualifiesForAiCommentary(ball)) {
      onEvent({ kind: 'complete' });
      return () => {};
    }

    const { clock, seed = ball.seq, simulateOutcome = 'success' } = options;
    const rng = createSeededRng(seed);
    const chunks = getAiChunksForBall(ball);
    let cancelled = false;
    let activeTimer: unknown = null;

    const clearTimer = (): void => {
      if (activeTimer !== null) {
        clock.clearTimeout(activeTimer);
        activeTimer = null;
      }
    };

    if (
      simulateOutcome === 'failed' ||
      simulateOutcome === 'timeout' ||
      simulateOutcome === 'unavailable'
    ) {
      const delayMs = 80 + Math.floor(rng() * 80);
      activeTimer = clock.setTimeout(() => {
        activeTimer = null;
        if (cancelled) {
          return;
        }
        onEvent({ kind: 'error', reason: simulateOutcome });
      }, delayMs);

      return () => {
        cancelled = true;
        clearTimer();
      };
    }

    let chunkIndex = 0;

    const scheduleNextChunk = (): void => {
      const delayMs = 110 + Math.floor(rng() * 110);
      activeTimer = clock.setTimeout(() => {
        activeTimer = null;
        if (cancelled) {
          return;
        }

        const chunk = chunks[chunkIndex];
        if (chunk === undefined) {
          onEvent({ kind: 'complete' });
          return;
        }

        chunkIndex += 1;
        onEvent({ kind: 'chunk', text: chunk });

        if (chunkIndex >= chunks.length) {
          onEvent({ kind: 'complete' });
          return;
        }

        scheduleNextChunk();
      }, delayMs);
    };

    scheduleNextChunk();

    return () => {
      cancelled = true;
      clearTimer();
    };
  },
};

export type AskStatus =
  | 'idle'
  | 'pending'
  | 'answered'
  | 'insufficient-data'
  | 'error';

export interface AskPreset {
  readonly id: string;
  readonly question: string;
  readonly outcome: Exclude<AskStatus, 'idle' | 'pending'>;
  readonly answer: string;
  readonly note?: string | undefined;
}

export interface AskFixtureResult {
  readonly status: AskStatus;
  readonly text: string;
  readonly note?: string | undefined;
}

export const ASK_PRESETS: readonly AskPreset[] = [
  {
    id: 'run-rate-overs',
    question: 'What is the current run rate and overs?',
    outcome: 'answered',
    answer:
      'At seq 16 (demo, Innings 1), the score is 18/1 in 1.5 overs (11 legal balls) for a run rate of 9.82.',
    note: 'Snapshot note: Based on demo Innings 1 fixture seq 1–16 (seq 12 snapshot is 10/1, 1.2 overs, RR 7.50).',
  },
  {
    id: 'seq-13-impact',
    question: 'How did seq 13 affect the score?',
    outcome: 'answered',
    answer:
      'Seq 13 was a Wide (1.2 WD, +1 extra run). It lifted the score from 10/1 to 11/1, kept legal balls at 8 (1.2 overs), and raised the run rate from 7.50 to 8.25.',
    note: 'Snapshot note: Derived from demo Innings 1 seq 12 and seq 13 delivery rows.',
  },
  {
    id: 'highest-strike-rate',
    question: 'Who has the highest strike rate in the final?',
    outcome: 'insufficient-data',
    answer:
      'Insufficient stored data: the demo fixture contains only delivery types, run deltas, wickets, and over labels for match demo Innings 1 (seq 1–16). Player names, individual balls faced, and final standings are not stored.',
    note: 'No estimate generated. Grounding rules and supported question types (A01–A12) remain open.',
  },
  {
    id: 'simulate-outage',
    question: 'Simulate AI service unavailable',
    outcome: 'error',
    answer:
      'Demo error: the scripted AI service is temporarily unavailable. This is a simulated outage; the live scoreboard and ball feed remain usable.',
    note: 'AI outage fallback behavior (D13) is still open.',
  },
];

const DEFAULT_IDLE_RESULT: AskFixtureResult = {
  status: 'idle',
  text: 'Ask a question about the demo match fixture or choose a sample question below.',
};

const DEFAULT_PENDING_RESULT: AskFixtureResult = {
  status: 'pending',
  text: 'Checking stored match facts…',
};

const DEFAULT_ANSWERED_RESULT: AskFixtureResult = {
  status: 'answered',
  text: 'At seq 16 (demo, Innings 1), the score is 18/1 in 1.5 overs (11 legal balls) for a run rate of 9.82.',
  note: 'Snapshot note: Scripted demo answer grounded in seq 1–16 fixture facts.',
};

const DEFAULT_INSUFFICIENT_RESULT: AskFixtureResult = {
  status: 'insufficient-data',
  text: 'Insufficient stored data: the demo fixture only records match demo Innings 1 (seq 1–16) team totals, overs, run rate, and delivery events. It cannot answer questions outside those stored facts.',
  note: 'Unsupported question kept distinct from service errors. Policies A01–A12 remain open.',
};

const DEFAULT_ERROR_RESULT: AskFixtureResult = {
  status: 'error',
  text: 'Demo error: unable to reach the scripted Ask handler right now. Try again in a moment; the scoreboard and ball feed stay live.',
  note: 'AI outage policy (D13) is open.',
};

export function matchAskFixture(
  question: string,
  forcedOutcome?: AskStatus,
): AskFixtureResult {
  if (forcedOutcome !== undefined) {
    switch (forcedOutcome) {
      case 'idle':
        return DEFAULT_IDLE_RESULT;
      case 'pending':
        return DEFAULT_PENDING_RESULT;
      case 'answered': {
        const matched = findMatchingPreset(question);
        if (matched !== undefined && matched.outcome === 'answered') {
          return presetToResult(matched);
        }
        return DEFAULT_ANSWERED_RESULT;
      }
      case 'insufficient-data': {
        const matched = findMatchingPreset(question);
        if (matched !== undefined && matched.outcome === 'insufficient-data') {
          return presetToResult(matched);
        }
        return DEFAULT_INSUFFICIENT_RESULT;
      }
      case 'error': {
        const matched = findMatchingPreset(question);
        if (matched !== undefined && matched.outcome === 'error') {
          return presetToResult(matched);
        }
        return DEFAULT_ERROR_RESULT;
      }
    }
  }

  const normalized = question.trim().toLowerCase();
  if (normalized.length === 0) {
    return DEFAULT_IDLE_RESULT;
  }

  const exactOrKeywordPreset = findMatchingPreset(normalized);
  if (exactOrKeywordPreset !== undefined) {
    return presetToResult(exactOrKeywordPreset);
  }

  if (
    normalized.includes('unavailable') ||
    normalized.includes('outage') ||
    normalized.includes('simulate error') ||
    normalized.includes('service error')
  ) {
    return DEFAULT_ERROR_RESULT;
  }

  if (
    normalized.includes('seq 13') ||
    normalized.includes('seq13') ||
    normalized.includes('wide')
  ) {
    const seq13Preset = ASK_PRESETS.find((preset) => preset.id === 'seq-13-impact');
    return seq13Preset !== undefined ? presetToResult(seq13Preset) : DEFAULT_ANSWERED_RESULT;
  }

  if (
    normalized.includes('run rate') ||
    normalized.includes('overs') ||
    normalized.includes('score') ||
    normalized.includes('rr')
  ) {
    const rrPreset = ASK_PRESETS.find((preset) => preset.id === 'run-rate-overs');
    return rrPreset !== undefined ? presetToResult(rrPreset) : DEFAULT_ANSWERED_RESULT;
  }

  return DEFAULT_INSUFFICIENT_RESULT;
}

function findMatchingPreset(question: string): AskPreset | undefined {
  const normalized = question.trim().toLowerCase();
  if (normalized.length === 0) {
    return undefined;
  }
  return ASK_PRESETS.find(
    (preset) => preset.question.trim().toLowerCase() === normalized,
  );
}

function presetToResult(preset: AskPreset): AskFixtureResult {
  if (preset.note !== undefined) {
    return {
      status: preset.outcome,
      text: preset.answer,
      note: preset.note,
    };
  }
  return {
    status: preset.outcome,
    text: preset.answer,
  };
}
