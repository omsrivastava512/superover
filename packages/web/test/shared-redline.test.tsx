import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Leaderboard } from '../src/components/Leaderboard';
import { PredictionsPanel } from '../src/components/PredictionsPanel';
import { Scoreboard } from '../src/components/Scoreboard';
import { DemoHero } from '../src/demo/DemoHero';
import { DemoSurface } from '../src/demo/DemoSurface';
import { rankDemoFans } from '../src/demo/predictionTimeline';
import { LEADERBOARD_FIXTURE_POPULATED } from '../src/fan/predictionsFixtures';
import { LiveSurface } from '../src/live/LiveSurface';
import type { BallRow, ScoreboardState } from '../src/types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function makeState(overrides: Partial<ScoreboardState> = {}): ScoreboardState {
  return {
    loadStatus: 'ready',
    connectionStatus: 'connected',
    hasSnapshot: true,
    matchId: 'live-match-1',
    innings: 1,
    runs: 14,
    wickets: 1,
    legalBalls: 6,
    lastAppliedCursor: 6,
    pendingFrames: {},
    balls: [],
    errorMessage: null,
    ...overrides,
  };
}

function mockDesktopMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

describe('Shared Redline Scoreboard hero', () => {
  it('renders the redline-hero shell and pitch geometry across loading, error, and ready states', () => {
    const onRetry = vi.fn();
    const { rerender, container } = render(
      <Scoreboard state={makeState({ hasSnapshot: false, loadStatus: 'loading' })} onRetry={onRetry} />,
    );
    expect(container.querySelector('.scoreboard.redline-hero')).toBeInTheDocument();
    expect(container.querySelector('.redline-hero__geometry')).toBeInTheDocument();
    expect(screen.getByTestId('scoreboard-loading')).toBeInTheDocument();
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);

    rerender(
      <Scoreboard state={makeState({ hasSnapshot: false, loadStatus: 'error', errorMessage: 'Offline' })} onRetry={onRetry} />,
    );
    expect(container.querySelector('.scoreboard.redline-hero')).toBeInTheDocument();
    expect(screen.getByTestId('scoreboard-error')).toHaveTextContent('Unable to load match');
    expect(screen.getByTestId('scoreboard-error')).not.toHaveTextContent('Offline');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    const balls: readonly BallRow[] = [
      { seq: 1, deliveryType: 'legal', runsDelta: 1, wicketDelta: 0, label: 'Single', overLabel: '1.1' },
      { seq: 2, deliveryType: 'legal', runsDelta: 4, wicketDelta: 0, label: 'Four', overLabel: '1.2' },
    ];
    rerender(<Scoreboard state={makeState({ balls })} onRetry={onRetry} />);
    expect(container.querySelector('.scoreboard.redline-hero')).toBeInTheDocument();
    const markers = within(screen.getByRole('list', { name: 'Over progression' })).getAllByRole('listitem');
    expect(markers).toHaveLength(2);
    expect(markers[0]).toHaveAttribute('data-boundary', 'false');
    expect(markers[1]).toHaveAttribute('data-boundary', 'true');
  });

  it('delegates DemoHero directly to the shared redline-hero Scoreboard', () => {
    const { container } = render(
      <DemoHero
        state={makeState()}
        balls={[]}
        context={{ battingTeam: 'Mumbai', bowlingTeam: 'BLR', toss: 'Mumbai elected to bat.' }}
        onRetry={vi.fn()}
      />,
    );
    expect(container.querySelector('.scoreboard.redline-hero')).toBeInTheDocument();
    expect(screen.getByTestId('scoreboard-ready')).toHaveTextContent('Mumbai BAT · BLR');
  });
});

describe('LiveSurface shared Redline shell, ImpactDelivery, and Leaderboard', () => {
  it('renders redline-demo, ImpactDelivery, and all five tabs including Leaderboard without a sidebar', async () => {
    mockDesktopMedia(true);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    vi.stubGlobal('WebSocket', class {
      close() {}
      addEventListener() {}
      removeEventListener() {}
    });

    const { container } = render(<LiveSurface />);
    expect(container.querySelector('.app-frame.redline-demo')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Last delivery' })).toHaveTextContent('Awaiting delivery');

    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent?.trim());
    expect(tabs).toEqual(['Live Feed', 'Predict', 'Chat', 'Ask', 'Leaderboard']);
    expect(container.querySelector('.match-centre-sidebar')).toBeNull();
    expect(container.querySelector('.redline-demo__columns')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Predict' }));
    const predictions = screen.getByTestId('predictions-panel');
    // Before a snapshot loads there is no authoritative target yet, so show the
    // non-contradictory loading state without claiming overs are closed.
    expect(predictions).toHaveTextContent('Next-over prediction');
    expect(predictions).toHaveTextContent('Loading predictions…');
    expect(predictions).not.toHaveTextContent('No upcoming over');
    expect(predictions).not.toHaveTextContent('No more overs to predict.');
    expect(within(predictions).queryByTestId('prediction-status-badge')).not.toBeInTheDocument();
    expect(predictions).not.toHaveTextContent(/Innings|Target: Over/);
    expect(within(predictions).queryByRole('radio')).not.toBeInTheDocument();
    expect(within(predictions).queryByRole('button')).not.toBeInTheDocument();
    // Once the initial snapshot fetch fails, Predict leaves loading and offers Retry.
    expect(await within(predictions).findByText('Predictions unavailable')).toBeInTheDocument();
    expect(predictions).toHaveTextContent('Predictions are currently offline.');
    expect(within(predictions).getByRole('button', { name: 'Retry predictions' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Leaderboard' }));
    expect(await screen.findByText('Standings unavailable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry standings' })).toBeInTheDocument();
    expect(screen.queryByTestId('leaderboard-empty')).not.toBeInTheDocument();
    expect(screen.queryByTestId('leaderboard-table')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'THE GRID.' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
  });
});

describe('PredictionsPanel — unavailable live state and fixture confirmation', () => {
  it.each([false, true])('keeps unavailable predictions offline with a match snapshot (signed in: %s)', (isSignedIn) => {
    render(<PredictionsPanel unavailable isSignedIn={isSignedIn} onRequestAuth={vi.fn()} matchId="live-1" legalBalls={8} />);
    const panel = screen.getByTestId('predictions-panel');
    expect(panel).toHaveTextContent('Predictions unavailable');
    expect(within(panel).getByTestId('prediction-status-badge')).toHaveTextContent('Offline');
    expect(within(panel).queryByRole('button')).not.toBeInTheDocument();
    expect(within(panel).queryByRole('radio')).not.toBeInTheDocument();
    expect(panel).not.toHaveTextContent(/Innings|Target: Over/);
  });
  it('requires two clicks in the fixture, disarms on bucket change, omits duplicate lock-rule and inline leaderboard', () => {
    const { container } = render(
      <PredictionsPanel isSignedIn fanName="Ananya" onRequestAuth={vi.fn()} matchId="live-1" legalBalls={8} />,
    );
    expect(container.querySelector('.predict-grid--single')).toBeInTheDocument();
    expect(screen.queryByTestId('leaderboard-table')).not.toBeInTheDocument();
    expect(container.querySelector('.lock-rule')).toBeNull();

    fireEvent.click(screen.getByLabelText('0–5 runs'));
    expect(screen.getByText(/Review your pick before confirming\./)).toBeInTheDocument();

    const button = screen.getByRole('button', { name: 'Submit prediction' });
    button.focus();
    fireEvent.click(button);
    expect(button).toHaveAccessibleName('Confirm prediction');
    expect(button).toHaveFocus();
    expect(screen.getByText(/Confirm to submit your pick\./)).toBeInTheDocument();
    expect(screen.queryByTestId('prediction-submitted')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('6–10 runs'));
    expect(button).toHaveAccessibleName('Submit prediction');

    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.getByTestId('prediction-submitted')).toHaveTextContent(/6–10 runs/);
  });

  it('renders guest CTA inside full-width wrapper', () => {
    render(<PredictionsPanel isSignedIn={false} onRequestAuth={vi.fn()} matchId="live-1" legalBalls={8} />);
    expect(screen.getByTestId('guest-prompt')).toHaveClass('pick-actions__guest');
    expect(screen.getByRole('button', { name: 'Sign in to submit prediction' })).toBeInTheDocument();
  });
});

describe('Leaderboard — Appendix 09 geometry, 10-fan fixtures, initials, and previewRank', () => {
  it('ships 10 seeded fans in both static fixture and demo ranking helper', () => {
    expect(LEADERBOARD_FIXTURE_POPULATED).toHaveLength(10);
    expect(LEADERBOARD_FIXTURE_POPULATED.map((entry) => entry.rank)).toEqual(
      Array.from({ length: 10 }, (_, index) => index + 1),
    );
    const seeded = rankDemoFans([], [], undefined, true);
    expect(seeded).toHaveLength(10);
    expect(seeded[0]?.fanName).toBe('Aarav');
    expect(seeded[9]?.fanName).toBe('Diya');
  });

  it('omits heading and status banner, splits initials on whitespace, and handles previewRank placement', () => {
    const rankings = rankDemoFans([], [], undefined, true);
    const { container, rerender } = render(
      <Leaderboard isSignedIn fanName="Sumit Sharma" rankings={rankings} previewRank={3} />,
    );
    expect(container.querySelector('.leaderboard__head')).toBeNull();
    expect(container.querySelector('.leaderboard-status')).toBeNull();
    expect(container.querySelector('.leaderboard-controls')).toBeNull();

    const rank3Row = within(screen.getByTestId('leaderboard-table')).getByText('Sumit Sharma').closest('tr');
    expect(rank3Row).toHaveAttribute('data-rank', '3');
    expect(rank3Row?.previousElementSibling).toHaveAttribute('data-rank', '2');
    expect(within(rank3Row!).getByText('SS', { selector: '.leaderboard-initials' })).toBeInTheDocument();

    rerender(<Leaderboard isSignedIn fanName="Sumit Sharma" rankings={rankings} previewRank={6} />);
    const rank6Row = within(screen.getByTestId('leaderboard-table')).getByText('Sumit Sharma').closest('tr');
    expect(rank6Row).toHaveAttribute('data-rank', '6');
    expect(rank6Row?.previousElementSibling).toHaveAttribute('data-rank', '3');

    rerender(<Leaderboard isSignedIn fanName="Sumit Sharma" rankings={rankings} previewRank={10} />);
    const rank10Row = within(screen.getByTestId('leaderboard-table')).getByText('Sumit Sharma').closest('tr');
    expect(rank10Row).toHaveAttribute('data-rank', '10');
    expect(rank10Row?.previousElementSibling).toHaveAttribute('data-rank', '3');
  });
});

describe('DemoSurface — collapsed Demo tools sections and rank preview controls', () => {
  it('starts all Demo tools sections collapsed and applies rank previews from the drawer', async () => {
    mockDesktopMedia(true);
    render(<DemoSurface scenario="live" />);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Connected'));

    fireEvent.click(screen.getByText('Demo tools'));
    const sections = document.querySelectorAll('details.demo__section');
    expect(sections.length).toBeGreaterThan(0);
    for (const section of sections) {
      expect(section).not.toHaveAttribute('open');
    }

    fireEvent.click(screen.getByRole('tab', { name: 'Leaderboard' }));
    fireEvent.click(screen.getByText('Leaderboard view'));
    const group = screen.getByRole('group', { name: 'Leaderboard rank preview' });
    fireEvent.click(within(group).getByRole('button', { name: 'Set my rank to 6' }));

    const pinned = within(screen.getByTestId('leaderboard-table')).getByText('You').closest('tr');
    expect(pinned).toHaveAttribute('data-rank', '6');
    expect(pinned?.previousElementSibling).toHaveAttribute('data-rank', '3');

    fireEvent.click(within(group).getByRole('button', { name: 'Reset rank' }));
    expect(within(screen.getByTestId('leaderboard-table')).queryByText('You')).not.toBeInTheDocument();
  });
});
