import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AskPanel } from '../src/components/AskPanel';
import { BallFeed } from '../src/components/BallFeed';
import {
  CommentaryPanel,
  InlineCommentaryNote,
} from '../src/components/CommentaryPanel';
import {
  COMMENTARY_BY_SEQ,
  fixtureCommentaryProvider,
  getCommentaryForBall,
  getFallbackCommentaryForBall,
  qualifiesForAiCommentary,
  type CommentaryStreamEvent,
} from '../src/fan/aiFixtures';
import { ASK_PRESETS, matchAskFixture } from '../src/fan/askFixtures';
import {
  BALL_13_WIDE,
  BALL_14,
  BALL_15,
  BALL_16,
  SNAPSHOT_SEQ_12,
  createScenarioState,
} from '../src/fixtures';
import type { BallRow, Clock } from '../src/types';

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

function createFakeClock(): Clock & {
  advanceAll(): void;
  stepNext(): boolean;
  pendingCount(): number;
} {
  let nextId = 1;
  const tasks: { id: number; callback: () => void; delayMs: number }[] = [];
  return {
    setTimeout(callback, delayMs) {
      const id = nextId++;
      tasks.push({ id, callback, delayMs });
      return id;
    },
    clearTimeout(handle) {
      const idx = tasks.findIndex((t) => t.id === handle);
      if (idx >= 0) {
        tasks.splice(idx, 1);
      }
    },
    stepNext() {
      const next = tasks.shift();
      if (next === undefined) {
        return false;
      }
      next.callback();
      return true;
    },
    advanceAll() {
      while (tasks.length > 0) {
        const next = tasks.shift()!;
        next.callback();
      }
    },
    pendingCount() {
      return tasks.length;
    },
  };
}

afterEach(() => {
  cleanup();
});

describe('aiFixtures', () => {
  it('provides grounded commentary for seq 1 through 16 without any pending status', () => {
    for (let seq = 1; seq <= 16; seq += 1) {
      const entry = getCommentaryForBall(seq);
      expect(entry.ballSeq).toBe(seq);
      expect(entry.status).toBe('ready');
      expect(entry.text).toBe(COMMENTARY_BY_SEQ[seq]);
      expect(entry.text).not.toMatch(/commentary pending/i);
    }

    expect(getCommentaryForBall(99).status).toBe('ready');
    expect(getCommentaryForBall(99).text).not.toMatch(/commentary pending/i);

    const unknownBall: BallRow = {
      seq: 99,
      deliveryType: 'legal',
      runsDelta: 3,
      wicketDelta: 0,
      label: '3 runs',
      overLabel: '2.3',
    };
    expect(getFallbackCommentaryForBall(unknownBall)).toContain('2.3');
    expect(getFallbackCommentaryForBall(unknownBall)).toContain('3 runs');
  });

  it('qualifies only wickets and boundaries (4+ runs) for AI commentary streaming', () => {
    expect(qualifiesForAiCommentary(FULL_BALLS[3]!)).toBe(true); // seq 4: 4 runs
    expect(qualifiesForAiCommentary(FULL_BALLS[4]!)).toBe(true); // seq 5: wicket
    expect(qualifiesForAiCommentary(FULL_BALLS[14]!)).toBe(true); // seq 15: 4 runs

    expect(qualifiesForAiCommentary(FULL_BALLS[0]!)).toBe(false); // seq 1: dot
    expect(qualifiesForAiCommentary(FULL_BALLS[12]!)).toBe(false); // seq 13: wide
    expect(qualifiesForAiCommentary(FULL_BALLS[13]!)).toBe(false); // seq 14: 2 runs
    expect(qualifiesForAiCommentary(FULL_BALLS[15]!)).toBe(false); // seq 16: 1 run
  });

  it('streams AI commentary chunks deterministically via injected clock and supports failure/cancel', () => {
    const ball15 = FULL_BALLS[14]!;
    const clock = createFakeClock();
    const events: CommentaryStreamEvent[] = [];

    fixtureCommentaryProvider.streamAiCommentary(
      ball15,
      (event) => events.push(event),
      { clock, seed: 42 },
    );

    expect(events).toHaveLength(0);
    expect(clock.stepNext()).toBe(true);
    expect(events[0]?.kind).toBe('chunk');

    clock.advanceAll();
    expect(events.filter((e) => e.kind === 'chunk').length).toBeGreaterThan(1);
    expect(events[events.length - 1]).toEqual({ kind: 'complete' });

    // Failure outcome retains clean error event without chunks
    const failClock = createFakeClock();
    const failEvents: CommentaryStreamEvent[] = [];
    fixtureCommentaryProvider.streamAiCommentary(
      ball15,
      (event) => failEvents.push(event),
      { clock: failClock, seed: 42, simulateOutcome: 'timeout' },
    );
    failClock.advanceAll();
    expect(failEvents).toEqual([{ kind: 'error', reason: 'timeout' }]);

    // Cancel clears pending timer cleanly
    const cancelClock = createFakeClock();
    const cancelEvents: CommentaryStreamEvent[] = [];
    const cancel = fixtureCommentaryProvider.streamAiCommentary(
      ball15,
      (event) => cancelEvents.push(event),
      { clock: cancelClock, seed: 42 },
    );
    cancel();
    expect(cancelClock.pendingCount()).toBe(0);
    cancelClock.advanceAll();
    expect(cancelEvents).toHaveLength(0);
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

describe('BallFeed commentary fallback and progressive streaming', () => {
  it('shows fallback immediately, progressively appends AI chunks only for qualifying balls, and retains fallback on failure', () => {
    const fakeClock = createFakeClock();
    const streamSpy = vi.spyOn(fixtureCommentaryProvider, 'streamAiCommentary');

    const { rerender } = render(
      <BallFeed
        state={createScenarioState('connected')}
        clock={fakeClock}
        commentaryProvider={fixtureCommentaryProvider}
      />,
    );

    // Only qualifying ball in Over 2 (seq 15: boundary 4) invokes AI commentary
    expect(streamSpy).toHaveBeenCalledTimes(1);
    expect(streamSpy.mock.calls[0]?.[0].seq).toBe(15);

    const row15 = screen.getByTestId('inline-commentary-15');
    const row16 = screen.getByTestId('inline-commentary-16');
    const fallback15 = COMMENTARY_BY_SEQ[15]!;
    expect(row15).toHaveTextContent(fallback15);
    expect(row15.textContent).not.toMatch(/commentary pending/i);
    expect(row16).toHaveTextContent(COMMENTARY_BY_SEQ[16]!);

    // Progressive chunk 1 appends after fallback without replacing it
    act(() => {
      fakeClock.stepNext();
    });
    expect(row15.textContent?.startsWith(fallback15)).toBe(true);
    expect(row15.textContent?.length ?? 0).toBeGreaterThan(fallback15.length);
    const afterFirstChunk = row15.textContent!;

    // Remaining chunks continue appending until complete
    act(() => {
      fakeClock.advanceAll();
    });
    expect(row15.textContent?.startsWith(fallback15)).toBe(true);
    expect(row15.textContent?.length ?? 0).toBeGreaterThan(afterFirstChunk.length);
    expect(row15).toHaveAttribute('data-ai-status', 'complete');

    // Simulated AI unavailable keeps fallback intact without flashing streaming or pending state
    rerender(
      <BallFeed
        state={createScenarioState('connected')}
        delayedCommentary={true}
        clock={fakeClock}
        commentaryProvider={fixtureCommentaryProvider}
      />,
    );
    expect(screen.getByTestId('inline-commentary-15')).toHaveAttribute(
      'data-ai-status',
      'fallback-only',
    );
    act(() => {
      fakeClock.advanceAll();
    });
    expect(screen.getByTestId('inline-commentary-15')).toHaveTextContent(fallback15);
    expect(screen.getByTestId('inline-commentary-15')).toHaveAttribute(
      'data-ai-status',
      'failed',
    );
    expect(document.body.textContent).not.toMatch(/commentary pending/i);

    streamSpy.mockRestore();
  });
});

describe('CommentaryPanel', () => {
  it('renders clearly labeled fallback commentary without exposing internal sequence numbers', () => {
    render(
      <CommentaryPanel
        balls={FULL_BALLS}
        clock={createFakeClock()}
        commentaryProvider={fixtureCommentaryProvider}
      />,
    );

    expect(screen.getByText('Ball Commentary')).toBeInTheDocument();
    expect(screen.queryByText('Demo fixture')).not.toBeInTheDocument();

    const list = screen.getByTestId('commentary-list');
    const items = list.querySelectorAll('li');
    expect(items).toHaveLength(16);
    expect(items[12]).toHaveAttribute('data-seq', '13');
    expect(items[12]).toHaveAttribute('data-status', 'ready');
    expect(items[12]).toHaveTextContent('1.2 WD');
    expect(items[12]).toHaveTextContent('Wide');
    expect(items[12]).toHaveTextContent(COMMENTARY_BY_SEQ[13] ?? '');
    expect(list.textContent).not.toMatch(/Seq\s*\d+/);
    expect(list.textContent).not.toMatch(/commentary pending/i);
  });

  it('renders empty state panel when balls is empty', () => {
    render(
      <CommentaryPanel
        balls={[]}
        clock={createFakeClock()}
        commentaryProvider={fixtureCommentaryProvider}
      />,
    );

    const empty = screen.getByTestId('commentary-empty');
    expect(empty).toHaveClass('state-panel--empty');
    expect(empty).toHaveTextContent('No commentary yet');
    expect(
      screen.getByRole('button', { name: 'Simulate AI unavailable' }),
    ).toBeDisabled();
  });

  it('toggles simulated AI unavailability while retaining fallback commentary and never showing Pending', () => {
    const fakeClock = createFakeClock();
    render(
      <CommentaryPanel
        balls={FULL_BALLS}
        clock={fakeClock}
        commentaryProvider={fixtureCommentaryProvider}
      />,
    );

    act(() => {
      fakeClock.advanceAll();
    });

    const toggle = screen.getByRole('button', { name: 'Simulate AI unavailable' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(toggle);
    act(() => {
      fakeClock.advanceAll();
    });

    expect(
      screen.getByRole('button', { name: 'Restore AI stream' }),
    ).toHaveAttribute('aria-pressed', 'true');

    const items = screen.getByTestId('commentary-list').querySelectorAll('li');
    expect(items[14]).toHaveAttribute('data-status', 'ready');
    expect(items[14]).toHaveAttribute('data-ai-status', 'failed');
    expect(items[14]).toHaveTextContent(COMMENTARY_BY_SEQ[15] ?? '');
    expect(items[14]).not.toHaveTextContent(/pending/i);
    expect(items[12]).toHaveTextContent(COMMENTARY_BY_SEQ[13] ?? '');
  });

  it('supports controlled unavailable state, custom delayedSeq, and onDelayedToggle callback', () => {
    const fakeClock = createFakeClock();
    const onDelayedToggle = vi.fn();
    render(
      <CommentaryPanel
        balls={FULL_BALLS}
        delayed={true}
        delayedSeq={15}
        onDelayedToggle={onDelayedToggle}
        clock={fakeClock}
        commentaryProvider={fixtureCommentaryProvider}
      />,
    );

    act(() => {
      fakeClock.advanceAll();
    });

    const items = screen.getByTestId('commentary-list').querySelectorAll('li');
    expect(items[3]).toHaveAttribute('data-ai-status', 'complete');
    expect(items[4]).toHaveAttribute('data-ai-status', 'complete');
    expect(items[14]).toHaveAttribute('data-status', 'ready');
    expect(items[14]).toHaveAttribute('data-ai-status', 'fallback-only');
    expect(items[14]).toHaveTextContent(COMMENTARY_BY_SEQ[15] ?? '');

    fireEvent.click(screen.getByRole('button', { name: 'Restore AI stream' }));
    expect(onDelayedToggle).toHaveBeenCalledWith(false);
  });
});

describe('InlineCommentaryNote', () => {
  it('renders fallback text immediately and appends AI text without replacing fallback', () => {
    const ball15 = FULL_BALLS[14]!;
    const fallbackText = COMMENTARY_BY_SEQ[15]!;
    const { rerender } = render(
      <InlineCommentaryNote ball={ball15} fallbackText={fallbackText} />,
    );
    expect(screen.getByTestId('inline-commentary-15')).toHaveTextContent(fallbackText);

    rerender(
      <InlineCommentaryNote
        ball={ball15}
        fallbackText={fallbackText}
        appendedText=" Key moment: boundary pushes the score to 17/1 in 1.4 overs."
        streamStatus="complete"
      />,
    );
    const node = screen.getByTestId('inline-commentary-15');
    expect(node.textContent?.startsWith(fallbackText)).toBe(true);
    expect(node).toHaveTextContent('Key moment: boundary pushes the score to 17/1 in 1.4 overs.');
  });
});

describe('AskPanel', () => {
  it('renders an accessible Ask form and guest note without demo labels', () => {
    const onRequestAuth = vi.fn();
    render(<AskPanel isSignedIn={false} onRequestAuth={onRequestAuth} />);

    expect(screen.queryByText('Demo / scripted Q&A')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Your question')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ask' })).toHaveAttribute(
      'type',
      'submit',
    );

    const guestNote = screen.getByTestId('ask-guest-note');
    expect(guestNote).toHaveTextContent('Guests can ask questions');
    expect(guestNote).not.toHaveTextContent('D11');

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onRequestAuth).toHaveBeenCalledTimes(1);
  });

  it('hides guest note when signed in', () => {
    render(<AskPanel isSignedIn={true} onRequestAuth={vi.fn()} />);
    expect(screen.queryByTestId('ask-guest-note')).not.toBeInTheDocument();
  });

  it('supports previewing all 5 Ask states including Try again recovery', () => {
    const { rerender } = render(<AskPanel isSignedIn={true} onRequestAuth={vi.fn()} />);

    // Idle default
    expect(screen.getByTestId('ask-response-idle')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Idle' })).not.toBeInTheDocument();

    // Pending
    rerender(
      <AskPanel isSignedIn={true} onRequestAuth={vi.fn()} previewStatus="pending" />,
    );
    expect(screen.getByTestId('ask-response-pending')).toHaveTextContent(
      'Checking stored match facts…',
    );
    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();

    // Answered
    rerender(
      <AskPanel isSignedIn={true} onRequestAuth={vi.fn()} previewStatus="answered" />,
    );
    const answered = screen.getByTestId('ask-response-answered');
    expect(answered).toHaveTextContent('Answered');
    expect(answered).toHaveTextContent('Snapshot note');
    expect(answered).toHaveTextContent('18/1');
    expect(answered).toHaveTextContent('9.82');

    // Insufficient data
    rerender(
      <AskPanel
        isSignedIn={true}
        onRequestAuth={vi.fn()}
        previewStatus="insufficient-data"
      />,
    );
    const insufficient = screen.getByTestId('ask-response-insufficient-data');
    expect(insufficient).toHaveTextContent('Insufficient data');
    expect(insufficient).toHaveTextContent('Insufficient stored data');
    expect(insufficient).not.toHaveAttribute('role', 'alert');

    // Error + Try again -> Idle
    rerender(<AskPanel isSignedIn={true} onRequestAuth={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Your question'), {
      target: { value: 'Simulate AI service unavailable' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const errorBox = screen.getByTestId('ask-response-error');
    expect(errorBox).toHaveAttribute('role', 'alert');
    expect(errorBox).toHaveTextContent('temporarily unavailable');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByTestId('ask-response-idle')).toBeInTheDocument();
  });

  it('populates input and runs scripted outcome when sample question chips are clicked', () => {
    render(<AskPanel isSignedIn={false} onRequestAuth={vi.fn()} />);

    const input = screen.getByLabelText('Your question');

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

    const input = screen.getByLabelText('Your question');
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
