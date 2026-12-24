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
  it('renders demo/synthetic fixture banner, context notes, and all 3 published buckets inside an accessible fieldset', () => {
    render(
      <PredictionsPanel
        isSignedIn
        fanName="Ananya Demo"
        onRequestAuth={vi.fn()}
        currentOver={2}
        matchId="m-demo-1"
      />,
    );

    expect(screen.getByText(/Innings 1 · Target: Over 3 · Match m-demo-1/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Demo tools & registry notes'));
    expect(screen.getByTestId('demo-fixture-banner')).toHaveTextContent(
      /Demo \/ synthetic fixture/i,
    );
    expect(screen.getByText(/D07/)).toBeInTheDocument();
    expect(screen.getAllByText(/D08/).length).toBeGreaterThanOrEqual(2);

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
    render(<PredictionsPanel isSignedIn onRequestAuth={vi.fn()} />);

    fireEvent.click(screen.getByText('Demo tools & registry notes'));
    const badge = screen.getByTestId('prediction-status-badge');
    const submitButton = screen.getByRole('button', { name: 'Submit prediction' });

    // 1. open
    expect(badge).toHaveTextContent('Open');
    expect(submitButton).toBeDisabled();

    // 2. selected
    fireEvent.click(screen.getByRole('button', { name: 'Selected' }));
    expect(badge).toHaveTextContent('Ready to submit');
    expect(submitButton).toBeEnabled();

    // 3. submitting
    fireEvent.click(screen.getByRole('button', { name: 'Submitting' }));
    expect(badge).toHaveTextContent('Submitting');
    expect(screen.getByTestId('prediction-submitting')).toHaveTextContent(
      'Submitting prediction…',
    );
    expect(screen.getByRole('button', { name: 'Submitting prediction…' })).toBeDisabled();
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toBeDisabled();
    }

    // 4. submitted
    fireEvent.click(screen.getByRole('button', { name: 'Submitted' }));
    expect(badge).toHaveTextContent('Submitted');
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
    fireEvent.click(screen.getByRole('button', { name: 'Locked' }));
    expect(badge).toHaveTextContent('Locked');
    expect(screen.getByTestId('prediction-locked')).toHaveTextContent(/wide or no-ball/i);
    const lockedBucket = screen.getByLabelText('6–10 runs').closest('label');
    expect(lockedBucket).not.toHaveClass('bucket--accepted');
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toBeDisabled();
    }

    // 6. rejected
    fireEvent.click(screen.getByRole('button', { name: 'Rejected' }));
    expect(badge).toHaveTextContent('Rejected');
    expect(screen.getByTestId('prediction-rejected')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('prediction-rejected')).toHaveTextContent(
      /Prediction rejected/i,
    );
  });

  it('transitions signed-in fan interactively from open -> selected -> submitted', () => {
    render(<PredictionsPanel isSignedIn fanName="Ananya Demo" onRequestAuth={vi.fn()} />);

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
  it('shows a single Sign in to submit prediction CTA calling onRequestAuth while allowing demo state inspection', () => {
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

    // Guest can still inspect other demo states inside Demo tools disclosure
    fireEvent.click(screen.getByText('Demo tools & registry notes'));
    fireEvent.click(screen.getByRole('button', { name: 'Locked' }));
    expect(screen.getByTestId('prediction-locked')).toBeInTheDocument();
    expect(within(actions!).getAllByRole('button')).toHaveLength(1);
    expect(actionButtons[0]).toHaveTextContent('Sign in to submit prediction');

    // Prediction rules disclosure toggles open cleanly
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
});

describe('PredictionsPanel — leaderboard views', () => {
  it('renders populated leaderboard with semantic table, supplied ranks/points, (You) marker, and toggles to empty state', () => {
    expect(LEADERBOARD_FIXTURE_EMPTY).toHaveLength(0);

    render(<PredictionsPanel isSignedIn onRequestAuth={vi.fn()} />);

    fireEvent.click(screen.getByText('Demo tools & registry notes'));
    const populatedBtn = screen.getByRole('button', { name: 'Populated' });
    const emptyBtn = screen.getByRole('button', { name: 'Empty' });
    expect(populatedBtn).toHaveAttribute('aria-pressed', 'true');
    expect(emptyBtn).toHaveAttribute('aria-pressed', 'false');

    const table = screen.getByTestId('leaderboard-table');
    expect(table.querySelector('caption')).toHaveTextContent(/Demo match leaderboard/i);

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

    const demoDisclosure = screen.getByText('Demo tools & registry notes').closest('details');
    expect(demoDisclosure).not.toBeNull();
    expect(within(demoDisclosure!).getByText(/tie-breaking/i)).toHaveTextContent(/P07/);

    // Toggle to empty view
    fireEvent.click(emptyBtn);
    expect(emptyBtn).toHaveAttribute('aria-pressed', 'true');
    expect(populatedBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('leaderboard-empty')).toHaveTextContent(
      'No rankings yet',
    );
    expect(screen.queryByTestId('leaderboard-table')).not.toBeInTheDocument();
  });
});
