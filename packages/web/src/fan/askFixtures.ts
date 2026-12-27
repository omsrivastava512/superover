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
      'At seq 16 (Innings 1), the score is 18/1 in 1.5 overs (11 legal balls) for a run rate of 9.82.',
    note: 'Snapshot note: Based on Innings 1 seq 1–16 (seq 12 snapshot is 10/1, 1.2 overs, RR 7.50).',
  },
  {
    id: 'seq-13-impact',
    question: 'How did seq 13 affect the score?',
    outcome: 'answered',
    answer:
      'Seq 13 was a Wide (1.2 WD, +1 extra run). It lifted the score from 10/1 to 11/1, kept legal balls at 8 (1.2 overs), and raised the run rate from 7.50 to 8.25.',
    note: 'Snapshot note: Derived from Innings 1 seq 12 and seq 13 delivery rows.',
  },
  {
    id: 'highest-strike-rate',
    question: 'Who has the highest strike rate in the final?',
    outcome: 'insufficient-data',
    answer:
      'Insufficient stored data: only delivery types, run deltas, wickets, and over labels for Innings 1 (seq 1–16) are stored. Player names, individual balls faced, and final standings are not stored.',
    note: 'No estimate generated.',
  },
  {
    id: 'simulate-outage',
    question: 'Simulate AI service unavailable',
    outcome: 'error',
    answer:
      'The Ask service is temporarily unavailable. The live scoreboard and ball feed remain usable.',
    note: 'Try again in a moment.',
  },
];

const DEFAULT_IDLE_RESULT: AskFixtureResult = {
  status: 'idle',
  text: 'Ask a question about the match or choose a sample question below.',
};

const DEFAULT_PENDING_RESULT: AskFixtureResult = {
  status: 'pending',
  text: 'Checking stored match facts…',
};

const DEFAULT_ANSWERED_RESULT: AskFixtureResult = {
  status: 'answered',
  text: 'At seq 16 (Innings 1), the score is 18/1 in 1.5 overs (11 legal balls) for a run rate of 9.82.',
  note: 'Snapshot note: Answer grounded in seq 1–16 match facts.',
};

const DEFAULT_INSUFFICIENT_RESULT: AskFixtureResult = {
  status: 'insufficient-data',
  text: 'Insufficient stored data: only Innings 1 (seq 1–16) team totals, overs, run rate, and delivery events are stored. Questions outside those facts cannot be answered.',
  note: 'Unsupported question kept distinct from service errors.',
};

const DEFAULT_ERROR_RESULT: AskFixtureResult = {
  status: 'error',
  text: 'Unable to reach Ask right now. Try again in a moment; the scoreboard and ball feed stay live.',
  note: 'The scoreboard and ball feed stay live.',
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
