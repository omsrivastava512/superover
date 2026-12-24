import type { MatchConfig, RngSource, TeamConfig } from '../../cricket-domain/src/index.js';

const TEAM_ALPHA: TeamConfig = {
  name: 'Deccan Strikers',
  battingOrder: [
    'a-sharma',
    'r-verma',
    'k-iyer',
    's-patel',
    'v-rao',
    'm-khan',
    'n-desai',
    'd-singh',
    'p-nair',
    't-reddy',
    'j-gupta',
  ],
  bowlingOrder: ['j-gupta', 't-reddy', 'p-nair', 'd-singh', 'n-desai'],
};

const TEAM_BETA: TeamConfig = {
  name: 'Coastal Royals',
  battingOrder: [
    'a-mehta',
    'b-joshi',
    'c-das',
    'e-kumar',
    'f-ali',
    'g-menon',
    'h-kapoor',
    'i-shetty',
    'l-pillai',
    'o-malik',
    'q-bose',
  ],
  bowlingOrder: ['q-bose', 'o-malik', 'l-pillai', 'i-shetty', 'h-kapoor'],
};

/**
 * Builds an initial match configuration with a randomized toss winner and
 * independent bat/field decision using the injected RNG (S01).
 * Persisted once per match cycle and never redrawn on restart.
 */
export function createDemoMatchConfig(matchId: string, rng: RngSource): MatchConfig {
  const tossWinner: 0 | 1 = rng.next() < 0.5 ? 0 : 1;
  const tossDecision: 'bat' | 'field' = rng.next() < 0.5 ? 'bat' : 'field';
  return {
    matchId,
    teams: [TEAM_ALPHA, TEAM_BETA],
    tossWinner,
    tossDecision,
  };
}
