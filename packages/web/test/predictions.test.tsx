import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PredictionsPanel } from '../src/components/PredictionsPanel';
import {
  LEADERBOARD_FIXTURE_EMPTY,
  LEADERBOARD_FIXTURE_POPULATED,
  PREDICTION_BUCKETS,
} from '../src/fan/predictionsFixtures';

afterEach(() => {
  cleanup();
});

describe('PredictionsPanel — buckets and next-over context', () => {
  it('renders next-over context and all 3 published buckets inside an accessible fieldset', () => {
    render(
      <PredictionsPanel
        isSignedIn
        fanName="Ananya"
        onRequestAuth={vi.fn()}
        currentOver={2}
        matchId="m-demo-1"
      />,
    );

    expect(screen.getByText(/Innings 1 · Target: Over 3 · Match m-demo-1/)).toBeInTheDocument();
    expect(screen.queryByText('Demo tools & registry notes')).not.toBeInTheDocument();
    expect(screen.queryByText(/D08/)).not.toBeInTheDocument();

    const fieldset = screen.getByRole('group', { name: 'Predict runs in Over 3' });
    expect(fieldset.tagName).toBe('FIELDSET');

    const radios = within(fieldset).getAllByRole('radio');
    expect(radios).toHaveLength(3);
    expect(radios.map((radio) => (radio as HTMLInputElement).value)).toEqual([
      '0-5',
      '6-10',
      '11+',
    ]);

    for (const bucket of PREDICTION_BUCKETS) {
      expect(within(fieldset).getByLabelText(bucket.label)).toBeInTheDocument();
    }
  });
});

describe('PredictionsPanel — all 6 prediction states', () => {
  it('demonstrates open, selected, submitting, submitted, locked, and rejected states with text badges', () => {
    const { rerender } = render(<PredictionsPanel isSignedIn onRequestAuth={vi.fn()} />);

    const badge = screen.getByTestId('prediction-status-badge');
    const submitButton = screen.getByRole('button', { name: 'Submit prediction' });

    // 1. open
    expect(badge).toHaveTextContent('Open');
    expect(submitButton).toBeDisabled();

    // 2. selected
    rerender(
      <PredictionsPanel isSignedIn onRequestAuth={vi.fn()} previewState="selected" />,
    );
    expect(screen.getByTestId('prediction-status-badge')).toHaveTextContent(
      'Ready to submit',
    );
    expect(screen.getByRole('button', { name: 'Submit prediction' })).toBeEnabled();

    // 3. submitting
    rerender(
      <PredictionsPanel isSignedIn onRequestAuth={vi.fn()} previewState="submitting" />,
    );
    expect(screen.getByTestId('prediction-status-badge')).toHaveTextContent('Submitting');
    expect(screen.getByTestId('prediction-submitting')).toHaveTextContent(
      'Submitting prediction…',
    );
    expect(screen.getByRole('button', { name: 'Submitting prediction…' })).toBeDisabled();
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toBeDisabled();
    }

    // 4. submitted
    rerender(
      <PredictionsPanel isSignedIn onRequestAuth={vi.fn()} previewState="submitted" />,
    );
    expect(screen.getByTestId('prediction-status-badge')).toHaveTextContent('Submitted');
    expect(screen.getByTestId('prediction-submitted')).toHaveTextContent(
      /Accepted pick:.*6–10 runs/,
    );
    expect(screen.getByRole('button', { name: 'Prediction submitted' })).toBeDisabled();
    const submittedBucket = screen.getByLabelText('6–10 runs').closest('label');
    expect(submittedBucket).toHaveClass('bucket--accepted');
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toBeDisabled();
    }

    // 5. locked
    rerender(
      <PredictionsPanel isSignedIn onRequestAuth={vi.fn()} previewState="locked" />,
    );
    expect(screen.getByTestId('prediction-status-badge')).toHaveTextContent('Locked');
    expect(screen.getByTestId('prediction-locked')).toHaveTextContent(/wide or no-ball/i);
    const lockedBucket = screen.getByLabelText('6–10 runs').closest('label');
    expect(lockedBucket).not.toHaveClass('bucket--accepted');
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toBeDisabled();
    }

    // 6. rejected
    rerender(
      <PredictionsPanel isSignedIn onRequestAuth={vi.fn()} previewState="rejected" />,
    );
    expect(screen.getByTestId('prediction-status-badge')).toHaveTextContent('Rejected');
    expect(screen.getByTestId('prediction-rejected')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('prediction-rejected')).toHaveTextContent(
      /Prediction rejected/i,
    );
  });

  it('transitions signed-in fan interactively from open -> selected -> submitted', () => {
    render(<PredictionsPanel isSignedIn fanName="Ananya" onRequestAuth={vi.fn()} />);

    const submitButton = screen.getByRole('button', { name: 'Submit prediction' });
    expect(submitButton).toBeDisabled();

    const highBucket = screen.getByLabelText('11+ runs');
    fireEvent.click(highBucket);

    expect(screen.getByTestId('prediction-status-badge')).toHaveTextContent(
      'Ready to submit',
    );
    expect(submitButton).toBeEnabled();

    fireEvent.click(submitButton);

    expect(screen.getByTestId('prediction-status-badge')).toHaveTextContent('Submitted');
    expect(screen.getByTestId('prediction-submitted')).toHaveTextContent(
      /Accepted pick:.*11\+ runs/,
    );
    expect(highBucket).toBeDisabled();
  });
});

describe('PredictionsPanel — guest prompt', () => {
  it('shows a single Sign in to submit prediction CTA calling onRequestAuth', () => {
    const onRequestAuth = vi.fn();
    render(<PredictionsPanel isSignedIn={false} onRequestAuth={onRequestAuth} />);

    const prompt = screen.getByTestId('guest-prompt');
    expect(prompt).toBeInTheDocument();

    const actions = prompt.closest<HTMLElement>('.pick-actions');
    expect(actions).not.toBeNull();
    const actionButtons = within(actions!).getAllByRole('button');
    expect(actionButtons).toHaveLength(1);
    expect(actionButtons[0]).toHaveTextContent('Sign in to submit prediction');
    expect(
      screen.queryByRole('button', { name: 'Submit prediction' }),
    ).not.toBeInTheDocument();

    fireEvent.click(actionButtons[0]!);
    expect(onRequestAuth).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByLabelText('0–5 runs'));
    expect(within(actions!).getAllByRole('button')).toHaveLength(1);

    const rulesSummary = screen.getByText('Prediction rules');
    const rulesDetails = rulesSummary.closest('details');
    expect(rulesDetails).not.toBeNull();
    expect(rulesDetails).not.toHaveAttribute('open');
    fireEvent.click(rulesSummary);
    expect(rulesDetails).toHaveAttribute('open');

    // Guest leaderboard omits (You) marker and current-fan highlight
    const table = screen.getByTestId('leaderboard-table');
    expect(within(table).queryByText(/\(You\)/)).not.toBeInTheDocument();
    expect(table.querySelector('.leaderboard-table__row--current')).toBeNull();
  });

  it('keeps the guest CTA while a locked preview is shown', () => {
    render(
      <PredictionsPanel
        isSignedIn={false}
        onRequestAuth={vi.fn()}
        previewState="locked"
      />,
    );

    expect(screen.getByTestId('prediction-locked')).toBeInTheDocument();
    const prompt = screen.getByTestId('guest-prompt');
    const actions = prompt.closest<HTMLElement>('.pick-actions');
    expect(within(actions!).getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Sign in to submit prediction' })).toBeInTheDocument();
  });
});

describe('PredictionsPanel — leaderboard views', () => {
  it('renders populated leaderboard with semantic table, supplied ranks/points, (You) marker, and empty state', () => {
    expect(LEADERBOARD_FIXTURE_EMPTY).toHaveLength(0);

    const { rerender } = render(<PredictionsPanel isSignedIn onRequestAuth={vi.fn()} />);

    const table = screen.getByTestId('leaderboard-table');
    expect(table.querySelector('caption')).toHaveTextContent(/Match leaderboard/i);

    const headers = within(table).getAllByRole('columnheader');
    expect(headers.map((header) => header.textContent)).toEqual([
      'Rank',
      'Fan',
      'Points',
    ]);
    for (const header of headers) {
      expect(header).toHaveAttribute('scope', 'col');
    }

    const bodyRows = within(table).getAllByRole('row').slice(1);
    expect(bodyRows).toHaveLength(LEADERBOARD_FIXTURE_POPULATED.length);

    LEADERBOARD_FIXTURE_POPULATED.forEach((entry, idx) => {
      const row = bodyRows[idx]!;
      const cells = within(row).getAllByRole('cell');
      expect(cells[0]).toHaveTextContent(String(entry.rank));
      expect(cells[1]).toHaveTextContent(entry.fanName);
      if (entry.isCurrentFan) {
        expect(cells[1]).toHaveTextContent('(You)');
        expect(row).toHaveClass('leaderboard-table__row--current');
      } else {
        expect(cells[1]).not.toHaveTextContent('(You)');
        expect(row).not.toHaveClass('leaderboard-table__row--current');
      }
      expect(cells[2]).toHaveTextContent(String(entry.points));
    });

    rerender(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        previewLeaderboardView="empty"
      />,
    );
    expect(screen.getByTestId('leaderboard-empty')).toHaveTextContent(
      'No rankings yet',
    );
    expect(screen.queryByTestId('leaderboard-table')).not.toBeInTheDocument();
  });
});
