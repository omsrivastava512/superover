import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AskPanel } from '../src/components/AskPanel';
import {
  CommentaryPanel,
  InlineCommentaryNote,
} from '../src/components/CommentaryPanel';
import {
  ASK_PRESETS,
  COMMENTARY_BY_SEQ,
  PENDING_COMMENTARY_TEXT,
  getCommentaryForBall,
  matchAskFixture,
} from '../src/fan/aiFixtures';
import { BALL_13_WIDE, BALL_14, BALL_15, BALL_16, SNAPSHOT_SEQ_12 } from '../src/fixtures';
import type { BallRow } from '../src/types';

const FULL_BALLS: readonly BallRow[] = [
  ...SNAPSHOT_SEQ_12.balls,
  {
    seq: BALL_13_WIDE.seq,
    deliveryType: BALL_13_WIDE.deliveryType,
    runsDelta: BALL_13_WIDE.runsDelta,
    wicketDelta: BALL_13_WIDE.wicketDelta,
    label: BALL_13_WIDE.label,
    ...(BALL_13_WIDE.overLabel !== undefined ? { overLabel: BALL_13_WIDE.overLabel } : {}),
  },
  {
    seq: BALL_14.seq,
    deliveryType: BALL_14.deliveryType,
    runsDelta: BALL_14.runsDelta,
    wicketDelta: BALL_14.wicketDelta,
    label: BALL_14.label,
    ...(BALL_14.overLabel !== undefined ? { overLabel: BALL_14.overLabel } : {}),
  },
  {
    seq: BALL_15.seq,
    deliveryType: BALL_15.deliveryType,
    runsDelta: BALL_15.runsDelta,
    wicketDelta: BALL_15.wicketDelta,
    label: BALL_15.label,
    ...(BALL_15.overLabel !== undefined ? { overLabel: BALL_15.overLabel } : {}),
  },
  {
    seq: BALL_16.seq,
    deliveryType: BALL_16.deliveryType,
    runsDelta: BALL_16.runsDelta,
    wicketDelta: BALL_16.wicketDelta,
    label: BALL_16.label,
    ...(BALL_16.overLabel !== undefined ? { overLabel: BALL_16.overLabel } : {}),
  },
];

afterEach(() => {
  cleanup();
});

describe('aiFixtures', () => {
  it('provides grounded commentary for seq 1 through 16', () => {
    for (let seq = 1; seq <= 16; seq += 1) {
      const entry = getCommentaryForBall(seq);
      expect(entry.ballSeq).toBe(seq);
      expect(entry.status).toBe('ready');
      expect(entry.text).toBe(COMMENTARY_BY_SEQ[seq]);
    }

    expect(getCommentaryForBall(5).text).toContain('Wicket');
    expect(getCommentaryForBall(12).text).toContain('10/1');
    expect(getCommentaryForBall(12).text).toContain('7.50');
    expect(getCommentaryForBall(13).text).toContain('1.2 WD');
    expect(getCommentaryForBall(13).text).toContain('11/1');
    expect(getCommentaryForBall(13).text).toContain('8.25');
    expect(getCommentaryForBall(16).text).toContain('18/1');
    expect(getCommentaryForBall(16).text).toContain('9.82');
  });

  it('returns pending commentary when delayedSeq matches or seq is unknown', () => {
    expect(getCommentaryForBall(13, 13)).toEqual({
      ballSeq: 13,
      status: 'pending',
      text: PENDING_COMMENTARY_TEXT,
    });

    expect(getCommentaryForBall(14, 13).status).toBe('ready');

    expect(getCommentaryForBall(99)).toEqual({
      ballSeq: 99,
      status: 'pending',
      text: PENDING_COMMENTARY_TEXT,
    });
  });

  it('matches Ask presets and forced outcomes deterministically', () => {
    expect(matchAskFixture('').status).toBe('idle');
    expect(matchAskFixture('What is the current run rate and overs?').status).toBe(
      'answered',
    );
    expect(matchAskFixture('How did seq 13 affect the score?').text).toContain('11/1');
    expect(
      matchAskFixture('Who has the highest strike rate in the final?').status,
    ).toBe('insufficient-data');
    expect(matchAskFixture('Simulate AI service unavailable').status).toBe('error');
    expect(matchAskFixture('unrelated query').status).toBe('insufficient-data');

    expect(matchAskFixture('anything', 'pending')).toEqual({
      status: 'pending',
      text: 'Checking stored match facts…',
    });
    expect(matchAskFixture('anything', 'error').status).toBe('error');
  });
});

describe('CommentaryPanel', () => {
  it('renders clearly labeled sample commentary paired with each ball', () => {
    render(<CommentaryPanel balls={FULL_BALLS} />);

    expect(screen.getByText('Sample AI Commentary (Demo)')).toBeInTheDocument();
    expect(screen.getByText('Demo fixture')).toBeInTheDocument();

    const items = screen.getByTestId('commentary-list').querySelectorAll('li');
    expect(items).toHaveLength(16);
    expect(items[12]).toHaveAttribute('data-seq', '13');
    expect(items[12]).toHaveAttribute('data-status', 'ready');
    expect(items[12]).toHaveTextContent('Seq 13');
    expect(items[12]).toHaveTextContent('1.2 WD');
    expect(items[12]).toHaveTextContent('Wide');
    expect(items[12]).toHaveTextContent(COMMENTARY_BY_SEQ[13] ?? '');
  });

  it('renders empty state panel when balls is empty', () => {
    render(<CommentaryPanel balls={[]} />);

    const empty = screen.getByTestId('commentary-empty');
    expect(empty).toHaveClass('state-panel--empty');
    expect(empty).toHaveTextContent('No commentary yet');
    expect(screen.getByRole('button', { name: 'Simulate delayed line' })).toBeDisabled();
  });

  it('toggles delayed commentary line on the latest ball while keeping other balls readable', () => {
    render(<CommentaryPanel balls={FULL_BALLS} />);

    const toggle = screen.getByRole('button', { name: 'Simulate delayed line' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(toggle);

    expect(
      screen.getByRole('button', { name: 'Show all commentary' }),
    ).toHaveAttribute('aria-pressed', 'true');

    const items = screen.getByTestId('commentary-list').querySelectorAll('li');
    expect(items[15]).toHaveAttribute('data-status', 'pending');
    expect(items[15]).toHaveTextContent('Pending');
    expect(items[15]).toHaveTextContent(PENDING_COMMENTARY_TEXT);

    expect(items[12]).toHaveAttribute('data-status', 'ready');
    expect(items[12]).toHaveTextContent(COMMENTARY_BY_SEQ[13] ?? '');
    expect(items[0]).toHaveAttribute('data-status', 'ready');
    expect(items[0]).toHaveTextContent(COMMENTARY_BY_SEQ[1] ?? '');
  });

  it('supports controlled delayed state, custom delayedSeq, and onDelayedToggle callback', () => {
    const onDelayedToggle = vi.fn();
    render(
      <CommentaryPanel
        balls={FULL_BALLS}
        delayed={true}
        delayedSeq={13}
        onDelayedToggle={onDelayedToggle}
      />,
    );

    const items = screen.getByTestId('commentary-list').querySelectorAll('li');
    expect(items[12]).toHaveAttribute('data-status', 'pending');
    expect(items[12]).toHaveTextContent(PENDING_COMMENTARY_TEXT);
    expect(items[15]).toHaveAttribute('data-status', 'ready');

    fireEvent.click(screen.getByRole('button', { name: 'Show all commentary' }));
    expect(onDelayedToggle).toHaveBeenCalledWith(false);
  });
});

describe('InlineCommentaryNote', () => {
  it('renders grounded line when ready and pending notice when delayed', () => {
    const { rerender } = render(<InlineCommentaryNote seq={13} delayed={false} />);
    expect(screen.getByTestId('inline-commentary-13')).toHaveTextContent(
      COMMENTARY_BY_SEQ[13] ?? '',
    );

    rerender(<InlineCommentaryNote seq={13} delayed={true} />);
    expect(screen.getByTestId('inline-commentary-13')).toHaveTextContent(
      PENDING_COMMENTARY_TEXT,
    );
  });
});

describe('AskPanel', () => {
  it('renders Demo / scripted Q&A badge, accessible form, and guest note with D11', () => {
    const onRequestAuth = vi.fn();
    render(<AskPanel isSignedIn={false} onRequestAuth={onRequestAuth} />);

    expect(screen.getByText('Demo / scripted Q&A')).toBeInTheDocument();
    expect(screen.getByLabelText('Question about match demo')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ask' })).toHaveAttribute(
      'type',
      'submit',
    );

    const guestNote = screen.getByTestId('ask-guest-note');
    expect(guestNote).toHaveTextContent('D11');

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onRequestAuth).toHaveBeenCalledTimes(1);
  });

  it('hides guest note when signed in', () => {
    render(<AskPanel isSignedIn={true} onRequestAuth={vi.fn()} />);
    expect(screen.queryByTestId('ask-guest-note')).not.toBeInTheDocument();
  });

  it('supports previewing all 5 Ask states including Try again recovery', () => {
    render(<AskPanel isSignedIn={true} onRequestAuth={vi.fn()} />);

    // Idle default
    expect(screen.getByTestId('ask-response-idle')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Idle' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Pending
    fireEvent.click(screen.getByRole('button', { name: 'Pending' }));
    expect(screen.getByTestId('ask-response-pending')).toHaveTextContent(
      'Checking stored match facts…',
    );
    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();

    // Answered
    fireEvent.click(screen.getByRole('button', { name: 'Answered' }));
    const answered = screen.getByTestId('ask-response-answered');
    expect(answered).toHaveTextContent('Demo fixture');
    expect(answered).toHaveTextContent('Snapshot note');
    expect(answered).toHaveTextContent('18/1');
    expect(answered).toHaveTextContent('9.82');

    // Insufficient data
    fireEvent.click(screen.getByRole('button', { name: 'Insufficient data' }));
    const insufficient = screen.getByTestId('ask-response-insufficient-data');
    expect(insufficient).toHaveTextContent('Insufficient data');
    expect(insufficient).toHaveTextContent('Insufficient stored data');
    expect(insufficient).not.toHaveAttribute('role', 'alert');

    // Error + Try again -> Idle
    fireEvent.click(screen.getByRole('button', { name: 'Error' }));
    const errorBox = screen.getByTestId('ask-response-error');
    expect(errorBox).toHaveAttribute('role', 'alert');
    expect(errorBox).toHaveTextContent('Demo error');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByTestId('ask-response-idle')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Idle' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('populates input and runs scripted outcome when sample question chips are clicked', () => {
    render(<AskPanel isSignedIn={false} onRequestAuth={vi.fn()} />);

    const input = screen.getByLabelText('Question about match demo');

    for (const preset of ASK_PRESETS) {
      fireEvent.click(screen.getByRole('button', { name: preset.question }));
      expect(input).toHaveValue(preset.question);
      expect(
        screen.getByTestId(`ask-response-${preset.outcome}`),
      ).toHaveTextContent(preset.answer);
    }
  });

  it('validates empty question submissions with accessible error wiring and submits valid questions', () => {
    render(<AskPanel isSignedIn={true} onRequestAuth={vi.fn()} />);

    const input = screen.getByLabelText('Question about match demo');
    const submit = screen.getByRole('button', { name: 'Ask' });

    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(submit);

    const errorMsg = screen.getByTestId('ask-validation-error');
    expect(errorMsg).toHaveTextContent(
      'Please enter a question or pick a sample below.',
    );
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', errorMsg.id);

    fireEvent.change(input, { target: { value: 'How did seq 13 affect the score?' } });
    expect(screen.queryByTestId('ask-validation-error')).not.toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'false');

    fireEvent.click(submit);
    const answered = screen.getByTestId('ask-response-answered');
    expect(answered).toHaveTextContent('11/1');
    expect(answered).toHaveTextContent('8.25');
  });
});
