import { Scoreboard, type MatchHeroContext } from '../components/Scoreboard';
import type { BallRow, ScoreboardState } from '../types';

export type DemoMatchContext = MatchHeroContext;

export function DemoHero({ state, balls, context, onRetry }: {
  state: ScoreboardState;
  balls: readonly BallRow[];
  context: DemoMatchContext;
  onRetry: () => void;
}) {
  return <Scoreboard state={state} balls={balls} context={context} onRetry={onRetry} />;
}
