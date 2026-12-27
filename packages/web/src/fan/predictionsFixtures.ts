export type PredictionBucket = '0-5' | '6-10' | '11+';

export type PredictionState =
  | 'open'
  | 'selected'
  | 'submitting'
  | 'submitted'
  | 'locked'
  | 'rejected';

export type LeaderboardView = 'populated' | 'empty';

export interface PredictionBucketOption {
  readonly value: PredictionBucket;
  readonly label: string;
  readonly shortLabel: string;
}

export interface NextOverContext {
  readonly innings: number;
  readonly targetOver: number;
  readonly lockRuleNote: string;
  readonly immutabilityNote: string;
  readonly scoringRuleNote: string;
  readonly identityWindowNote: string;
}

export interface PredictionStateOption {
  readonly value: PredictionState;
  readonly label: string;
}

export interface LeaderboardEntry {
  readonly rank: number;
  readonly fanName: string;
  readonly points: number;
  readonly isCurrentFan?: boolean | undefined;
}

export const PREDICTION_BUCKETS: readonly PredictionBucketOption[] = [
  { value: '0-5', label: '0–5 runs', shortLabel: '0–5' },
  { value: '6-10', label: '6–10 runs', shortLabel: '6–10' },
  { value: '11+', label: '11+ runs', shortLabel: '11+' },
];

export const PREDICTION_STATE_OPTIONS: readonly PredictionStateOption[] = [
  { value: 'open', label: 'Open' },
  { value: 'selected', label: 'Selected' },
  { value: 'submitting', label: 'Submitting' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'locked', label: 'Locked' },
  { value: 'rejected', label: 'Rejected' },
];

export const NEXT_OVER_CONTEXT: NextOverContext = {
  innings: 1,
  targetOver: 3,
  lockRuleNote:
    'Predictions lock on the first delivery of the target over, including a wide or no-ball (D07).',
  immutabilityNote:
    'One immutable prediction per fan per over; accepted picks cannot be edited (D06 / P05).',
  scoringRuleNote:
    'Exact match awards 10 points per brief. Adjacent-bucket miss scoring is open (D08); no points rule is decided here.',
  identityWindowNote:
    'Over wire identity and opening window remain open (P01–P03). Demo fixture only.',
};

export const LEADERBOARD_POLICY_NOTE =
  'Static demo fixture ranks and points. Tie-breaking and inactive fan ranking remain open (P07). No rankings or points are computed dynamically.';

export const LEADERBOARD_FIXTURE_POPULATED: readonly LeaderboardEntry[] = [
  { rank: 1, fanName: 'Aarav', points: 23 },
  { rank: 2, fanName: 'Meera', points: 20 },
  { rank: 3, fanName: 'Rohan', points: 13 },
  { rank: 4, fanName: 'Ananya', points: 10, isCurrentFan: true },
  { rank: 5, fanName: 'Vikram', points: 10 },
  { rank: 6, fanName: 'Priya', points: 8 },
  { rank: 7, fanName: 'Arjun', points: 6 },
  { rank: 8, fanName: 'Neha', points: 5 },
  { rank: 9, fanName: 'Kabir', points: 3 },
  { rank: 10, fanName: 'Diya', points: 1 },
];

export const LEADERBOARD_FIXTURE_EMPTY: readonly LeaderboardEntry[] = [];
