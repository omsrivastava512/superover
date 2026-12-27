import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Scoreboard } from '../src/components/Scoreboard';

function makeState(overrides: Partial<import('../src/types').ScoreboardState> = {}): import('../src/types').ScoreboardState {
  return {
    loadStatus: 'ready',
    connectionStatus: 'connected',
    hasSnapshot: true,
    matchId: 'demo',
    innings: 1,
    runs: 12,
    wickets: 2,
    legalBalls: 0,
    lastAppliedCursor: 0,
    pendingFrames: {},
    balls: [],
    errorMessage: null,
    ...overrides,
  };
}

describe('Scoreboard - metrics and aria behavior', () => {
  it('renders zero NaN/Infinity in all metric values', () => {
    const state = makeState({ legalBalls: 0, runs: 0 });
    render(<Scoreboard state={state} onRetry={() => {}} />);

    const metricEls = [
      screen.getByTestId('overs-value'),
      screen.getByTestId('run-rate-value'),
      screen.getByTestId('projected-total-value'),
      screen.getByTestId('balls-remaining-value'),
    ];
    for (const el of metricEls) {
      expect(el.textContent).not.toMatch(/NaN|Infinity/i);
    }
  });

  it('renders Innings 1 metrics: run rate and projected total', () => {
    const state = makeState({ legalBalls: 6, runs: 12 });
    render(<Scoreboard state={state} onRetry={() => {}} />);

    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('12.00');
    expect(screen.getByTestId('projected-total-value')).toHaveTextContent('60');
    expect(screen.getByTestId('balls-remaining-value')).toHaveTextContent('24');
  });

  it('renders Innings 2 unavailable chase metrics without an empty chase element', () => {
    const state = makeState({ innings: 2, legalBalls: 6, runs: 18 });
    render(<Scoreboard state={state} onRetry={() => {}} />);

    expect(screen.getByTestId('target-value')).toHaveTextContent('Unavailable');
    expect(screen.getByTestId('required-rr-value')).toHaveTextContent('Unavailable');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('18.00');
    expect(screen.getByTestId('balls-remaining-value')).toHaveTextContent('24');
    expect(screen.queryByTestId('chase-statement')).not.toBeInTheDocument();
  });

  it('shows Unavailable projected total when no legal ball has been bowled', () => {
    const state = makeState({ legalBalls: 0 });
    render(<Scoreboard state={state} onRetry={() => {}} />);

    expect(screen.getByTestId('projected-total-value')).toHaveTextContent('Unavailable');
  });

  it('does not expand the live region beyond ConnectionBadge', () => {
    const state = makeState({ legalBalls: 6, runs: 12 });
    render(<Scoreboard state={state} onRetry={() => {}} />);

    const liveRegions = screen.getAllByRole('status');
    const politeRegions = liveRegions.filter((el) =>
      el.hasAttribute('aria-live') && el.getAttribute('aria-live') === 'polite',
    );
    expect(politeRegions).toHaveLength(1);
    expect(politeRegions[0]).toHaveClass('connection-badge');
  });
});
