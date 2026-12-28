import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DemoSurface } from '../src/demo/DemoSurface';
import {
  BallFeed,
  filterCurrentOverBalls,
  isNearBottom,
} from '../src/components/BallFeed';
import { fixtureCommentaryProvider } from '../src/fan/aiFixtures';
import { createScenarioState, SNAPSHOT_SEQ_12 } from '../src/fixtures';
import type { BallRow, Clock, ScoreboardState } from '../src/types';

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
});

describe('DemoSurface scenario rendering', () => {
  it('renders loading state before snapshot arrives', () => {
    render(<DemoSurface scenario="loading" />);

    expect(screen.getByRole('status')).toHaveTextContent('Connecting');
    expect(screen.getByTestId('scoreboard-loading')).toHaveTextContent(
      'Loading match snapshot…',
    );
    expect(screen.getByTestId('feed-loading')).toHaveTextContent(
      'Loading deliveries…',
    );
  });

  it('renders empty snapshot (lastSeq: 0) with 0/0, 0.0 overs, Unavailable RR, and empty feed message', () => {
    render(<DemoSurface scenario="empty" />);

    expect(screen.getByRole('status')).toHaveTextContent('Connected');
    expect(screen.getByTestId('score-value')).toHaveTextContent('0/0');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('0.0');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('Unavailable');
    expect(screen.getByTestId('feed-empty')).toHaveTextContent('No deliveries yet');
  });

  it('renders snapshot-12 with 10/1, 1.2 overs, 7.5 RR, and both overs', () => {
    render(<DemoSurface scenario="snapshot-12" />);

    expect(screen.getByRole('status')).toHaveTextContent('Connected');
    expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('1.2');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('7.5');

    const ballList = screen.getByTestId('ball-list');
    const rows = ballList.querySelectorAll('li');
    expect(rows).toHaveLength(12);
    expect(Array.from(rows).map((row) => row.getAttribute('data-seq'))).toEqual(
      Array.from({ length: 12 }, (_, idx) => String(idx + 1)),
    );
    expect(ballList.textContent).not.toMatch(/Seq\s*\d+|#\d+/);
    expect(screen.getByRole('button', { name: 'Innings 1' })).toBeInTheDocument();
  });

  it('renders reconnecting state holding 11/1 inside ConnectionBadge without separate notice block', () => {
    render(<DemoSurface scenario="reconnecting" />);

    expect(screen.getByRole('status')).toHaveTextContent(
      'Reconnecting · Last confirmed 11/1',
    );
    expect(screen.getByTestId('score-value')).toHaveTextContent('11/1');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('1.2');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('8.25');
    expect(
      screen.queryByText(/Holding last confirmed score/i),
    ).not.toBeInTheDocument();
    expect(document.querySelector('.scoreboard__notice')).toBeNull();

    const rows = screen.getByTestId('ball-list').querySelectorAll('li');
    expect(rows).toHaveLength(13);
    expect(rows[12]).toHaveAttribute('data-seq', '13');
    expect(rows[12]).toHaveTextContent('Wide');
  });

  it('renders connected converged state (18/1, 1.5 overs, 9.81 RR) showing all deliveries without Caught up text', () => {
    render(<DemoSurface scenario="connected" />);

    expect(screen.getByRole('status')).toHaveTextContent('Connected');
    expect(screen.queryByText(/caught up/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('score-value')).toHaveTextContent('18/1');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('1.5');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('9.81');

    const rows = screen.getByTestId('ball-list').querySelectorAll('li');
    expect(rows).toHaveLength(16);
    expect(Array.from(rows).map((row) => row.getAttribute('data-seq'))).toEqual(
      Array.from({ length: 16 }, (_, idx) => String(idx + 1)),
    );
  });

  it('renders first-load error state with Retry button and recovers cleanly when Retry is activated', async () => {
    render(<DemoSurface scenario="error" />);

    expect(screen.getByRole('status')).toHaveTextContent('Disconnected');
    expect(screen.getByTestId('scoreboard-error')).toHaveTextContent(
      'Unable to load match',
    );

    const retryButton = screen.getByRole('button', { name: 'Retry' });
    expect(retryButton.tagName).toBe('BUTTON');
    expect(retryButton).toHaveAttribute('type', 'button');

    retryButton.focus();
    expect(retryButton).toHaveFocus();

    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Connected');
    });
    expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('1.2');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('7.5');
  });
});

describe('App accessibility and live timeline', () => {
  it('keeps the scoreboard and feed quiet alongside the demo toast channel', () => {
    const { container } = render(<DemoSurface scenario="connected" />);

    const politeRegions = container.querySelectorAll('[aria-live="polite"]');
    expect(politeRegions).toHaveLength(1);
    const connection = screen.getByRole('status');
    expect(connection).toHaveAttribute('aria-live', 'polite');
    expect(connection).toHaveAttribute('aria-atomic', 'true');
    expect(connection).toHaveTextContent('Connected');

    const scoreboard = screen.getByRole('region', { name: 'Scoreboard' });
    const ballFeed = screen.getByRole('region', { name: 'Live feed' });

    expect(scoreboard.closest('[aria-live]')).toBeNull();
    expect(scoreboard.querySelectorAll('[aria-live]')).toHaveLength(1);
    expect(scoreboard.querySelector('[aria-live]')).toBe(connection);
    expect(screen.getByTestId('score-value').closest('[aria-live]')).toBeNull();
    expect(ballFeed.closest('[aria-live]')).toBeNull();
    expect(ballFeed.querySelector('[aria-live]')).toBeNull();
  });

  it('preserves focus on interactive controls across live ball rerenders', async () => {
    render(<DemoSurface />);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Connected');
    });

    fireEvent.click(screen.getByText('Demo tools'));
    const commitButton = screen.getByRole('button', { name: 'Commit Next Ball' });
    commitButton.focus();
    expect(document.activeElement).toBe(commitButton);

    fireEvent.click(commitButton);
    expect(screen.getByTestId('score-value')).toHaveTextContent('11/1');
    expect(document.activeElement).toBe(commitButton);

    fireEvent.click(commitButton);
    expect(screen.getByTestId('score-value')).toHaveTextContent('13/1');
    expect(document.activeElement).toBe(commitButton);
  });

  it('executes full live timeline: seq 13 wide, disconnect holding 11/1, online replay 14-16, and duplicate 14 suppression', async () => {
    render(<DemoSurface />);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Connected');
    });
    expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('1.2');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('7.5');

    fireEvent.click(screen.getByText('Demo tools'));
    const commitButton = screen.getByRole('button', { name: 'Commit Next Ball' });
    const disconnectButton = screen.getByRole('button', { name: 'Disconnect' });
    const duplicateButton = screen.getByRole('button', {
      name: 'Inject Duplicate 14',
    });

    // Seq 13 (Wide) -> 11/1, 1.2 overs, 8.25 RR (Over 2: seq 9..13)
    fireEvent.click(commitButton);
    expect(screen.getByTestId('score-value')).toHaveTextContent('11/1');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('1.2');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('8.25');
    expect(screen.getByTestId('ball-list').querySelectorAll('li')).toHaveLength(13);
    expect(screen.getByRole('region', { name: 'Last delivery' })).toHaveTextContent('Wide.');

    // Disconnect -> Reconnecting while holding 11/1 inside ConnectionBadge
    fireEvent.click(disconnectButton);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Reconnecting · Last confirmed 11/1',
    );
    expect(screen.getByTestId('score-value')).toHaveTextContent('11/1');

    // Seq 14, 15, 16 commit while disconnected
    fireEvent.click(commitButton);
    fireEvent.click(commitButton);
    fireEvent.click(commitButton);
    expect(screen.getByTestId('score-value')).toHaveTextContent('11/1');
    expect(screen.getByTestId('ball-list').querySelectorAll('li')).toHaveLength(13);

    // Browser online event prompts reconnect from cursor 13 -> replays 14, 15, 16
    fireEvent(window, new Event('online'));
    expect(screen.getByRole('status')).toHaveTextContent('Connected');
    expect(screen.getByTestId('score-value')).toHaveTextContent('18/1');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('1.5');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('9.81');
    expect(screen.getByTestId('ball-list').querySelectorAll('li')).toHaveLength(16);

    // Inject duplicate seq 14 -> ignored (row count and score unchanged)
    fireEvent.click(duplicateButton);
    expect(screen.getByTestId('ball-list').querySelectorAll('li')).toHaveLength(16);
    expect(screen.getByTestId('score-value')).toHaveTextContent('18/1');
  });
});

describe('BallFeed current-over filtering, scrolling, and error retry', () => {
  it('filters to the current over and resets when the over changes', () => {
    const over1Only = SNAPSHOT_SEQ_12.balls.slice(0, 8);
    expect(filterCurrentOverBalls(over1Only).map((b) => b.seq)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);

    const over2Start = SNAPSHOT_SEQ_12.balls.slice(0, 9);
    expect(filterCurrentOverBalls(over2Start).map((b) => b.seq)).toEqual([9]);

    expect(filterCurrentOverBalls(SNAPSHOT_SEQ_12.balls).map((b) => b.seq)).toEqual([
      9, 10, 11, 12,
    ]);
  });

  it('auto-follows bottom on new deliveries only when user is viewing the bottom', () => {
    expect(isNearBottom(300, 0, 400)).toBe(true);
    expect(isNearBottom(600, 290, 300)).toBe(true);
    expect(isNearBottom(600, 100, 300)).toBe(false);

    const baseState = createScenarioState('snapshot-12');
    const { rerender } = render(<BallFeed state={baseState} />);
    const list = screen.getByTestId('ball-list');

    expect(list).toHaveAttribute('tabIndex', '0');

    let currentScrollTop = 0;
    let currentScrollHeight = 500;
    Object.defineProperty(list, 'clientHeight', {
      configurable: true,
      get: () => 250,
    });
    Object.defineProperty(list, 'scrollHeight', {
      configurable: true,
      get: () => currentScrollHeight,
    });
    Object.defineProperty(list, 'scrollTop', {
      configurable: true,
      get: () => currentScrollTop,
      set: (value: number) => {
        currentScrollTop = value;
      },
    });

    // User scrolls up to read earlier deliveries of Over 2
    currentScrollTop = 40;
    fireEvent.scroll(list);

    const newBall13: BallRow = {
      seq: 13,
      deliveryType: 'wide',
      runsDelta: 1,
      wicketDelta: 0,
      label: 'Wide',
      overLabel: '2.0 WD',
    };
    currentScrollHeight = 580;
    rerender(
      <BallFeed
        state={{
          ...baseState,
          runs: 11,
          lastAppliedCursor: 13,
          balls: [...baseState.balls, newBall13],
          chatBalls: [...baseState.balls, newBall13],
        }}
      />,
    );
    // Does not interrupt reading position
    expect(currentScrollTop).toBe(40);

    // User returns to the bottom -> next delivery auto-follows
    currentScrollTop = 330;
    fireEvent.scroll(list);
    const newBall14: BallRow = {
      seq: 14,
      deliveryType: 'legal',
      runsDelta: 2,
      wicketDelta: 0,
      label: '2 runs',
      overLabel: '2.1',
    };
    currentScrollHeight = 660;
    rerender(
      <BallFeed
        state={{
          ...baseState,
          runs: 13,
          legalBalls: 9,
          lastAppliedCursor: 14,
          balls: [...baseState.balls, newBall13, newBall14],
          chatBalls: [...baseState.balls, newBall13, newBall14],
        }}
      />,
    );
    expect(currentScrollTop).toBe(660);
  });

  it('keeps the bottom row pinned when an earlier qualifying ball streams AI commentary', () => {
    const tasks: (() => void)[] = [];
    const fakeClock: Clock = {
      setTimeout(callback) {
        tasks.push(callback);
        return tasks.length;
      },
      clearTimeout() {},
    };

    render(
      <BallFeed
        state={createScenarioState('connected')}
        clock={fakeClock}
        commentaryProvider={fixtureCommentaryProvider}
      />,
    );
    const list = screen.getByTestId('ball-list');

    let currentScrollTop = 0;
    let currentScrollHeight = 483;
    Object.defineProperty(list, 'clientHeight', {
      configurable: true,
      get: () => 320,
    });
    Object.defineProperty(list, 'scrollHeight', {
      configurable: true,
      get: () => currentScrollHeight,
    });
    Object.defineProperty(list, 'scrollTop', {
      configurable: true,
      get: () => currentScrollTop,
      set: (value: number) => {
        currentScrollTop = value;
      },
    });

    // User is pinned at bottom (483 - 163 - 320 === 0)
    currentScrollTop = 163;
    fireEvent.scroll(list);

    // Earlier qualifying row seq 15 wraps and grows list height by 18px
    currentScrollHeight = 501;
    const firstChunk = tasks.shift();
    expect(firstChunk).toBeDefined();
    act(() => {
      firstChunk!();
    });

    expect(currentScrollTop).toBe(501);
  });

  it('renders waiting feed loading state and retryable feed error state', () => {
    const loadingState = createScenarioState('loading');
    const { container, rerender } = render(<BallFeed state={loadingState} />);
    expect(screen.getByTestId('feed-loading')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('feed-loading')).toHaveTextContent(/^Loading deliveries…$/);
    const skeletonRows = container.querySelectorAll('.skeleton--row');
    expect(skeletonRows).toHaveLength(3);
    skeletonRows.forEach((row) => {
      expect(row.closest('[aria-hidden="true"]')).not.toBeNull();
    });

    const onRetry = vi.fn();
    const errorState: ScoreboardState = {
      ...createScenarioState('error'),
      errorMessage: 'Failed to fetch balls (404)',
    };
    rerender(<BallFeed state={errorState} onRetry={onRetry} />);
    expect(screen.getByTestId('feed-error')).toHaveTextContent('Live feed unavailable');
    expect(screen.getByTestId('feed-error')).not.toHaveTextContent('Failed to fetch balls (404)');
    expect(container.querySelector('.skeleton--row')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry feed' }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<BallFeed state={createScenarioState('empty')} />);
    expect(screen.getByTestId('feed-empty')).toBeInTheDocument();
    expect(container.querySelector('.skeleton--row')).toBeNull();

    rerender(<BallFeed state={createScenarioState('snapshot-12')} />);
    expect(screen.getByTestId('ball-list')).toBeInTheDocument();
    expect(container.querySelector('.skeleton--row')).toBeNull();
  });
});
