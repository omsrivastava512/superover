import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
});

describe('App scenario rendering', () => {
  it('renders loading state before snapshot arrives', () => {
    render(<App scenario="loading" />);

    expect(screen.getByRole('status')).toHaveTextContent('Connecting');
    expect(screen.getByTestId('scoreboard-loading')).toHaveTextContent(
      'Loading match snapshot…',
    );
    expect(screen.getByTestId('feed-loading')).toHaveTextContent(
      'Waiting for ball-by-ball timeline…',
    );
  });

  it('renders empty snapshot (lastSeq: 0) with 0/0, 0.0 overs, Unavailable RR, and empty feed message', () => {
    render(<App scenario="empty" />);

    expect(screen.getByRole('status')).toHaveTextContent('Connected');
    expect(screen.getByTestId('score-value')).toHaveTextContent('0/0');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('0.0');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('Unavailable');
    expect(screen.getByTestId('feed-empty')).toHaveTextContent('No deliveries yet');
  });

  it('renders snapshot-12 with 10/1, 1.2 overs, 7.50 RR, and 12 ordered ball rows', () => {
    render(<App scenario="snapshot-12" />);

    expect(screen.getByRole('status')).toHaveTextContent('Connected');
    expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('1.2');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('7.50');

    const rows = screen.getByTestId('ball-list').querySelectorAll('li');
    expect(rows).toHaveLength(12);
    expect(Array.from(rows).map((row) => row.getAttribute('data-seq'))).toEqual(
      Array.from({ length: 12 }, (_, idx) => String(idx + 1)),
    );
  });

  it('renders reconnecting state holding 11/1, 1.2 overs, 8.25 RR, Reconnecting badge, and Wide row', () => {
    render(<App scenario="reconnecting" />);

    expect(screen.getByRole('status')).toHaveTextContent('Reconnecting');
    expect(screen.getByTestId('score-value')).toHaveTextContent('11/1');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('1.2');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('8.25');
    expect(
      screen.getByText('Holding last confirmed score while reconnecting…'),
    ).toBeInTheDocument();

    const rows = screen.getByTestId('ball-list').querySelectorAll('li');
    expect(rows).toHaveLength(13);
    expect(rows[12]).toHaveAttribute('data-seq', '13');
    expect(rows[12]).toHaveTextContent('Wide');
  });

  it('renders connected converged state (18/1, 1.5 overs, 9.82 RR) without Caught up text', () => {
    render(<App scenario="connected" />);

    expect(screen.getByRole('status')).toHaveTextContent('Connected');
    expect(screen.queryByText(/caught up/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('score-value')).toHaveTextContent('18/1');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('1.5');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('9.82');

    const rows = screen.getByTestId('ball-list').querySelectorAll('li');
    expect(rows).toHaveLength(16);
    expect(Array.from(rows).map((row) => row.getAttribute('data-seq'))).toEqual(
      Array.from({ length: 16 }, (_, idx) => String(idx + 1)),
    );
  });

  it('renders first-load error state with Retry button and recovers cleanly when Retry is activated', async () => {
    render(<App scenario="error" />);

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
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('7.50');
  });
});

describe('App accessibility and live timeline', () => {
  it('scopes aria-live="polite" strictly to ConnectionBadge and never wraps Scoreboard or BallFeed', () => {
    const { container } = render(<App scenario="connected" />);

    const politeRegions = container.querySelectorAll('[aria-live="polite"]');
    expect(politeRegions).toHaveLength(1);
    expect(politeRegions[0]).toHaveAttribute('role', 'status');
    expect(politeRegions[0]).toHaveAttribute('aria-atomic', 'true');
    expect(politeRegions[0]).toHaveTextContent('Connected');

    const scoreboard = screen.getByRole('region', { name: 'Scoreboard' });
    const ballFeed = screen.getByRole('region', { name: 'Live feed' });

    expect(scoreboard.closest('[aria-live]')).toBeNull();
    expect(scoreboard.querySelectorAll('[aria-live]')).toHaveLength(1);
    expect(scoreboard.querySelector('[aria-live]')).toBe(politeRegions[0]);
    expect(screen.getByTestId('score-value').closest('[aria-live]')).toBeNull();
    expect(ballFeed.closest('[aria-live]')).toBeNull();
    expect(ballFeed.querySelector('[aria-live]')).toBeNull();
  });

  it('preserves focus on interactive controls across live ball rerenders', async () => {
    render(<App scenario="live" />);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Connected');
    });

    fireEvent.click(screen.getByText('Demo tools & registry notes'));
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
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Connected');
    });
    expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('1.2');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('7.50');

    fireEvent.click(screen.getByText('Demo tools & registry notes'));
    const commitButton = screen.getByRole('button', { name: 'Commit Next Ball' });
    const disconnectButton = screen.getByRole('button', { name: 'Disconnect' });
    const duplicateButton = screen.getByRole('button', {
      name: 'Inject Duplicate 14',
    });

    // Seq 13 (Wide) -> 11/1, 1.2 overs, 8.25 RR
    fireEvent.click(commitButton);
    expect(screen.getByTestId('score-value')).toHaveTextContent('11/1');
    expect(screen.getByTestId('overs-value')).toHaveTextContent('1.2');
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('8.25');
    expect(screen.getByTestId('ball-list').querySelectorAll('li')).toHaveLength(13);
    expect(document.querySelector('.latest__delta')).toHaveClass('latest__delta--extra');

    // Disconnect -> Reconnecting while holding 11/1
    fireEvent.click(disconnectButton);
    expect(screen.getByRole('status')).toHaveTextContent('Reconnecting');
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
    expect(screen.getByTestId('run-rate-value')).toHaveTextContent('9.82');
    expect(screen.getByTestId('ball-list').querySelectorAll('li')).toHaveLength(16);

    // Inject duplicate seq 14 -> ignored (row count and score unchanged)
    fireEvent.click(duplicateButton);
    expect(screen.getByTestId('ball-list').querySelectorAll('li')).toHaveLength(16);
    expect(screen.getByTestId('score-value')).toHaveTextContent('18/1');
  });
});
