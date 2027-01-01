import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PredictionsPanel } from '../src/components/PredictionsPanel';
import { fetchLiveCurrentPrediction, fetchLiveLeaderboard } from '../src/m4/m4-api';
import { m4BoundaryKey, m4StartedOvers, useM4Live } from '../src/m4/useM4Live';
import { ConnectionBadge } from '../src/components/ConnectionBadge';
import { Leaderboard } from '../src/components/Leaderboard';
import type { DemoRank } from '../src/demo/predictionTimeline';
import {
  LEADERBOARD_FIXTURE_EMPTY,
  LEADERBOARD_FIXTURE_POPULATED,
  PREDICTION_BUCKETS,
} from '../src/fan/predictionsFixtures';

afterEach(() => {
  cleanup();
});

describe('Live M4 updates', () => {
  it('keeps exactly one row per fan when ties split and merge, including duplicate names', () => {
    const tied = ['A', 'B', 'C'].map((name) => ({ name, rank: 1, points: 0 }));
    const view = (rows: typeof tied) => <Leaderboard isSignedIn={false} liveRankings={rows} />;
    const { rerender } = render(view(tied));
    const rows = () => screen.getAllByRole('row').slice(1).map((row) =>
      within(row).getAllByRole('cell').map((cell) => cell.textContent),
    );
    rerender(view([{ name: 'C', rank: 1, points: 10 }, ...tied.slice(0, 2).map((row) => ({ ...row, rank: 2 }))]));
    expect(rows()).toEqual([['1', 'CC', '10'], ['2', 'AA', '0'], ['2', 'BB', '0']]);
    rerender(view(tied));
    expect(rows()).toHaveLength(3);
    rerender(view(tied.map((row) => ({ ...row, name: 'Twin' }))));
    expect(screen.getAllByText('Twin')).toHaveLength(3);
  });

  it('distinguishes loading, failure and empty standings and retries failed reads', () => {
    const retry = vi.fn();
    const { rerender } = render(<Leaderboard isSignedIn={false} liveRankings={null} leaderboardStatus="loading" />);
    expect(screen.getByText('Loading standings…')).toBeInTheDocument();
    rerender(<Leaderboard isSignedIn={false} liveRankings={null} leaderboardStatus="error"
      leaderboardMessage="Offline" onLeaderboardRetry={retry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Offline');
    fireEvent.click(screen.getByRole('button', { name: 'Retry standings' }));
    expect(retry).toHaveBeenCalledOnce();
    rerender(<Leaderboard isSignedIn={false} liveRankings={[]} leaderboardStatus="ready" />);
    expect(screen.getByText('No rankings yet')).toBeInTheDocument();
  });

  it('refreshes on an opening wide after two earlier extras, but skips ordinary deliveries', () => {
    const innings = Array.from({ length: 26 }, (_, i) => ({
      overLabel: [0, 6, 14, 20].includes(i) ? 'start' : undefined,
    }));
    const key = (legalBalls: number, startedOvers: number, wickets = 0) =>
      m4BoundaryKey({ innings: 1, runs: 12, wickets, legalBalls, startedOvers });
    expect(key(2, 1)).toBe(key(5, 1));
    expect(key(5, 1)).not.toBe(key(6, 1));
    expect(key(24, m4StartedOvers(innings))).not.toBe(key(24, m4StartedOvers([...innings, { overLabel: '4.0' }])));
    expect(key(11, 2, 9)).not.toBe(key(11, 2, 10));
  });

  it('recovers a delayed accepted pick when an over closes before the POST returns', async () => {
    const target = { innings: 1, over: 2 };
    const prediction = { ...target, bucket: '0-5', status: 'accepted' };
    let accepted = false;
    let finish!: (response: Response) => void;
    const post = new Promise<Response>((resolve) => { finish = resolve; });
    const fetchImpl = vi.fn<typeof fetch>(async (url, init) => {
      if (init?.method === 'POST') return post;
      if (String(url).endsWith('/leaderboard')) return Response.json({ leaderboard: [] });
      return Response.json({
        eligibleTarget: target, submissionsOpen: true, myPrediction: accepted ? prediction : null,
        lockedPrediction: null, settled: [],
      });
    });
    const options = {
      apiBaseUrl: 'http://localhost', matchId: 'demo', token: 'synthetic', hasSnapshot: true,
      connectionStatus: 'connected', onAuthExpired: vi.fn(), fetchImpl,
    };
    const { result, rerender } = renderHook((legalBalls: number) => useM4Live({
      ...options, boundaryKey: m4BoundaryKey({ innings: 1, runs: 0, wickets: 0, legalBalls, startedOvers: 1 }),
    }), { initialProps: 1 });
    await waitFor(() => expect(result.current.predictionsStatus).toBe('ready'));
    let pending!: Promise<void>;
    act(() => { pending = result.current.submit(target, '0-5'); });
    rerender(2);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    rerender(6);
    await waitFor(() => expect(result.current.predictionsStatus).toBe('ready'));
    accepted = true;
    await act(async () => { finish(Response.json({ prediction }, { status: 201 })); await pending; });
    await waitFor(() => expect(result.current.current?.myPrediction).toMatchObject(prediction));
    expect(result.current.submitting).toBe(false);
  });
});

describe('PredictionsPanel — buckets and next-over context', () => {
  it('moves a single personal leaderboard row after the top three without changing ranks', () => {
    const opponents = LEADERBOARD_FIXTURE_POPULATED.map((entry, index) => ({
      ...entry,
      fanId: `opponent-${index}`,
      isCurrentFan: false,
    }));
    const personalAt = (rank: number): readonly DemoRank[] => {
      const rows = [...opponents];
      rows.splice(rank - 1, 0, {
        fanId: 'current-fan',
        fanName: 'Personal fan',
        rank,
        points: rank === 5 ? 11 : 0,
        isCurrentFan: true,
      });
      return rows.map((row, index) => ({ ...row, rank: index + 1 }));
    };
    const view = (rank: number) => (
      <Leaderboard isSignedIn rankings={personalAt(rank)} />
    );
    const { rerender } = render(view(6));
    const personalRow = screen.getByText('Personal fan').closest('tr');
    const order = () => within(screen.getByTestId('leaderboard-table')).getAllByRole('row').slice(1).map((row) => Number(row.dataset.rank));
    expect(order()).toEqual([1, 2, 3, 6, 4, 5, 7, 8, 9, 10, 11]);
    expect(personalRow).toHaveClass('leaderboard-table__row--current');
    rerender(view(2));
    expect(screen.getByText('Personal fan').closest('tr')).toBe(personalRow);
    expect(order()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    rerender(view(4));
    expect(order()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    rerender(view(11));
    expect(order()).toEqual([1, 2, 3, 11, 4, 5, 6, 7, 8, 9, 10]);
    expect(screen.getAllByText('Personal fan')).toHaveLength(1);
    rerender(<Leaderboard isSignedIn={false} rankings={personalAt(11)} />);
    expect(order()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('shows the recovered locked pick while allowing a pick for the next over', async () => {
    const current = await fetchLiveCurrentPrediction({
      apiBaseUrl: 'http://localhost',
      matchId: 'demo',
      fetchImpl: async () => Response.json({
        eligibleTarget: { innings: 3, over: 3 },
        submissionsOpen: true,
        myPrediction: null,
        lockedPrediction: { innings: 3, over: 2, bucket: '0-5', status: 'locked' },
        settled: [],
      }),
    });
    const submit = vi.fn();
    render(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        live={{
          current, submit, refresh: vi.fn(), confirmedPick: null, submitting: false, rejection: null,
          predictionsStatus: 'ready', predictionsMessage: null,
          leaderboardStatus: 'ready', leaderboardMessage: null, leaderboard: [],
        }}
      />,
    );

    expect(screen.getByTestId('prediction-locked')).toHaveTextContent('Innings 1 · Over 2 · Your pick: 0–5 runs. Locked.');
    const highBucket = screen.getByTestId('live-bucket-11+');
    expect(highBucket.closest('label')).toBeNull();
    expect(highBucket).toHaveClass('bucket', 'bucket--button');
    expect(highBucket).not.toHaveClass('bucket__input');
    fireEvent.click(highBucket);
    expect(submit).toHaveBeenCalledWith({ innings: 3, over: 3 }, '11+');
  });

  it('hides stale rejections for an earlier target and keeps loading transitions non-destructive', () => {
    const baseLive = {
      current: {
        eligibleTarget: { innings: 1, over: 4 },
        submissionsOpen: true,
        myPrediction: null,
        lockedPrediction: null,
        settled: [],
      },
      submit: vi.fn(),
      refresh: vi.fn(),
      confirmedPick: null,
      submitting: false,
      rejection: { kind: 'invalid' as const, message: 'Over 3 already started', targetKey: '1:3' },
      predictionsStatus: 'ready' as const,
      predictionsMessage: null,
      leaderboardStatus: 'ready' as const,
      leaderboardMessage: null,
      leaderboard: [],
    };
    const { rerender } = render(<PredictionsPanel isSignedIn onRequestAuth={vi.fn()} live={baseLive} />);
    expect(screen.queryByTestId('prediction-rejected')).not.toBeInTheDocument();

    rerender(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        live={{
          ...baseLive,
          rejection: { kind: 'invalid', message: 'Over 4 already started', targetKey: '1:4' },
          predictionsStatus: 'loading',
        }}
      />,
    );
    expect(screen.getByTestId('prediction-rejected')).toHaveTextContent('Over 4 already started');
    expect(screen.getByTestId('prediction-status-badge')).toHaveTextContent(/^Updating$/);
    expect(screen.getByText('Runs in Over 4')).toBeInTheDocument();
    expect(screen.queryByText('No upcoming over')).not.toBeInTheDocument();
    expect(screen.queryByTestId('prediction-loading')).not.toBeInTheDocument();
    expect(screen.getByTestId('live-bucket-picker')).toBeDisabled();

    render(
      <Leaderboard
        isSignedIn={false}
        liveRankings={[{ rank: 1, name: 'Ace', points: 10 }]}
        leaderboardStatus="loading"
      />,
    );
    expect(screen.getByTestId('leaderboard-table')).toBeInTheDocument();
    expect(screen.queryByText('Loading standings…')).not.toBeInTheDocument();
  });

  it('disables stale target controls, hides the Open badge, and offers Retry on boundary refresh errors', () => {
    const refresh = vi.fn();
    const baseLive = {
      current: {
        eligibleTarget: { innings: 1, over: 4 },
        submissionsOpen: true,
        myPrediction: null,
        lockedPrediction: null,
        settled: [],
      },
      submit: vi.fn(),
      refresh,
      confirmedPick: null,
      submitting: false,
      rejection: null,
      predictionsStatus: 'error' as const,
      predictionsMessage: 'Network down',
      leaderboardStatus: 'ready' as const,
      leaderboardMessage: null,
      leaderboard: [],
    };
    render(<PredictionsPanel isSignedIn onRequestAuth={vi.fn()} live={baseLive} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Network down');
    expect(screen.queryByTestId('prediction-status-badge')).not.toBeInTheDocument();
    expect(screen.getByTestId('live-bucket-picker')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry predictions' }));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('refreshes both reads once after reconnecting through connecting without a new ball', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (url) => Response.json(
      String(url).endsWith('/leaderboard')
        ? { leaderboard: [] }
        : { eligibleTarget: null, submissionsOpen: false, myPrediction: null, lockedPrediction: null, settled: [] },
    ));
    const options = {
      apiBaseUrl: 'http://localhost', matchId: 'demo', hasSnapshot: true,
      boundaryKey: '1|1|0|0', onAuthExpired: vi.fn(), fetchImpl,
    };
    const { result, rerender } = renderHook((connectionStatus: string) => useM4Live({
      ...options, connectionStatus,
    }), { initialProps: 'connecting' });
    await waitFor(() => expect(result.current.predictionsStatus).toBe('ready'));
    rerender('connected');
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    rerender('reconnecting');
    rerender('connecting');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    rerender('connected');
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(4));
    expect(fetchImpl.mock.calls.filter(([url]) => String(url).endsWith('/current'))).toHaveLength(2);
    expect(fetchImpl.mock.calls.filter(([url]) => String(url).endsWith('/leaderboard'))).toHaveLength(2);
  });

  it.each(['GET', 'POST'])('retries the authoritative read after a transient %s 503 without replaying a pick', async (method) => {
    const target = { innings: 1, over: 2 };
    let failed = false;
    const fetchImpl = vi.fn<typeof fetch>(async (url, init) => {
      if (String(url).endsWith('/leaderboard')) return Response.json({ leaderboard: [] });
      if (!failed && (init?.method ?? 'GET') === method) {
        failed = true;
        return Response.json({ error: 'Store unavailable' }, { status: 503 });
      }
      return Response.json({
        eligibleTarget: target, submissionsOpen: true, lockedPrediction: null, settled: [],
        myPrediction: failed && method === 'POST'
          ? { ...target, status: 'accepted', bucket: '0-5', pointsAwarded: null, actualRuns: null }
          : null,
      });
    });
    const onAuthExpired = vi.fn();
    function Panel() {
      const live = useM4Live({
        apiBaseUrl: 'http://localhost', matchId: 'demo', token: 'synthetic', hasSnapshot: true,
        boundaryKey: '1|1|0|0', connectionStatus: 'connected', onAuthExpired, fetchImpl,
      });
      return <PredictionsPanel isSignedIn onRequestAuth={vi.fn()} live={live} />;
    }
    render(<Panel />);
    if (method === 'POST') fireEvent.click(await screen.findByTestId('live-bucket-0-5'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Store unavailable');
    expect(screen.queryByTestId('live-bucket-picker')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry predictions' }));
    if (method === 'POST') {
      expect(await screen.findByTestId('prediction-submitted')).toHaveTextContent('0–5');
      expect(screen.queryByTestId('live-bucket-picker')).not.toBeInTheDocument();
    } else {
      expect(await screen.findByTestId('live-bucket-0-5')).toBeEnabled();
    }
    expect(fetchImpl.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(method === 'POST' ? 1 : 0);
    expect(onAuthExpired).not.toHaveBeenCalled();
  });

  it('clears stale current state and confirmedPick on 503 M4_UNAVAILABLE from refresh or submit', async () => {
    let mode: 'ok' | 'unavail-get' | 'unavail-post' = 'ok';
    let holdRefresh = false;
    let releaseRefresh!: (response: Response) => void;
    const fetchImpl = vi.fn<typeof fetch>(async (url, init) => {
      if (init?.method === 'POST') {
        if (mode === 'unavail-post') {
          return Response.json({ code: 'M4_UNAVAILABLE', message: 'No Postgres' }, { status: 503 });
        }
        return Response.json({
          prediction: { innings: 1, over: 2, bucket: '0-5', status: 'accepted', pointsAwarded: null, actualRuns: null },
        }, { status: 201 });
      }
      if (String(url).endsWith('/leaderboard')) {
        return Response.json({ leaderboard: [] });
      }
      if (holdRefresh) {
        holdRefresh = false;
        return new Promise<Response>((resolve) => { releaseRefresh = resolve; });
      }
      if (mode === 'unavail-get') {
        return Response.json({ code: 'M4_UNAVAILABLE', message: 'No Postgres' }, { status: 503 });
      }
      return Response.json({
        eligibleTarget: { innings: 1, over: 2 },
        submissionsOpen: true,
        myPrediction: null,
        lockedPrediction: null,
        settled: [],
      });
    });

    const options = {
      apiBaseUrl: 'http://localhost', matchId: 'demo', token: 'synthetic', hasSnapshot: true,
      connectionStatus: 'connected', onAuthExpired: vi.fn(), fetchImpl,
    };
    const { result, rerender } = renderHook((legalBalls: number) => useM4Live({
      ...options, boundaryKey: m4BoundaryKey({ innings: 1, runs: 0, wickets: 0, legalBalls, startedOvers: 1 }),
    }), { initialProps: 1 });
    await waitFor(() => expect(result.current.predictionsStatus).toBe('ready'));
    expect(result.current.current?.eligibleTarget).toEqual({ innings: 1, over: 2 });

    // Confirm a pick while holding the post-submit refresh, then fail the boundary refresh with 503.
    holdRefresh = true;
    await act(async () => {
      await result.current.submit({ innings: 1, over: 2 }, '0-5');
    });
    expect(result.current.confirmedPick).not.toBeNull();

    mode = 'unavail-get';
    rerender(6);
    await waitFor(() => expect(result.current.predictionsStatus).toBe('unavailable'));
    expect(result.current.current).toBeNull();
    expect(result.current.confirmedPick).toBeNull();
    releaseRefresh(Response.json({
      eligibleTarget: { innings: 1, over: 2 },
      submissionsOpen: true,
      myPrediction: null,
      lockedPrediction: null,
      settled: [],
    }));

    mode = 'ok';
    rerender(12);
    await waitFor(() => expect(result.current.predictionsStatus).toBe('ready'));
    expect(result.current.current?.eligibleTarget).toEqual({ innings: 1, over: 2 });

    holdRefresh = true;
    await act(async () => {
      await result.current.submit({ innings: 1, over: 2 }, '0-5');
    });
    expect(result.current.confirmedPick).not.toBeNull();

    mode = 'unavail-post';
    await act(async () => {
      await result.current.submit({ innings: 1, over: 2 }, '0-5');
    });
    expect(result.current.predictionsStatus).toBe('unavailable');
    expect(result.current.current).toBeNull();
    expect(result.current.confirmedPick).toBeNull();
    releaseRefresh(Response.json({
      eligibleTarget: { innings: 1, over: 2 },
      submissionsOpen: true,
      myPrediction: null,
      lockedPrediction: null,
      settled: [],
    }));
  });

  it('clears stale rejections after refresh moves target and keeps prior data during boundary reload', async () => {
    let targetOver = 2;
    let resolveNextCurrent!: (response: Response) => void;
    let holdNextCurrent = false;
    const leaderboardCalls: Array<RequestInit | undefined> = [];
    const fetchImpl = vi.fn<typeof fetch>(async (url, init) => {
      if (init?.method === 'POST') {
        targetOver = 3;
        return Response.json({ code: 'STALE_TARGET', message: 'Over 2 closed' }, { status: 422 });
      }
      if (String(url).endsWith('/leaderboard')) {
        leaderboardCalls.push(init);
        return Response.json({ leaderboard: [{ rank: 1, name: 'Ace', points: 10 }] });
      }
      if (holdNextCurrent) {
        holdNextCurrent = false;
        return new Promise<Response>((resolve) => {
          resolveNextCurrent = resolve;
        });
      }
      return Response.json({
        eligibleTarget: { innings: 1, over: targetOver },
        submissionsOpen: true,
        myPrediction: null,
        lockedPrediction: null,
        settled: [],
      });
    });

    const options = {
      apiBaseUrl: 'http://localhost', matchId: 'demo', token: 'synthetic', hasSnapshot: true,
      connectionStatus: 'connected', onAuthExpired: vi.fn(), fetchImpl,
    };
    const { result, rerender } = renderHook((legalBalls: number) => useM4Live({
      ...options, boundaryKey: m4BoundaryKey({ innings: 1, runs: 0, wickets: 0, legalBalls, startedOvers: 1 }),
    }), { initialProps: 1 });
    await waitFor(() => expect(result.current.predictionsStatus).toBe('ready'));
    expect(leaderboardCalls[0]?.headers).toBeUndefined();

    await act(async () => {
      await result.current.submit({ innings: 1, over: 2 }, '0-5');
    });
    await waitFor(() => expect(result.current.current?.eligibleTarget).toEqual({ innings: 1, over: 3 }));
    expect(result.current.rejection).toBeNull();

    holdNextCurrent = true;
    rerender(6);
    expect(result.current.predictionsStatus).toBe('loading');
    expect(result.current.current?.eligibleTarget).toEqual({ innings: 1, over: 3 });
    expect(result.current.leaderboard).toEqual([{ rank: 1, name: 'Ace', points: 10 }]);
    await act(async () => {
      resolveNextCurrent(Response.json({
        eligibleTarget: { innings: 1, over: 3 },
        submissionsOpen: true,
        myPrediction: null,
        lockedPrediction: null,
        settled: [],
      }));
    });
    await waitFor(() => expect(result.current.predictionsStatus).toBe('ready'));
  });

  it('surfaces body.error from M4 error payloads and omits Authorization on leaderboard requests', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ error: 'Store unavailable' }, { status: 503 }));
    await expect(fetchLiveLeaderboard({
      apiBaseUrl: 'http://localhost',
      matchId: 'demo',
      token: 'stale-token',
      fetchImpl,
    })).rejects.toThrow('Store unavailable');
    expect(fetchImpl).toHaveBeenCalledWith('http://localhost/api/matches/demo/leaderboard');
  });

  it('renders next-over context and all 3 published buckets inside an accessible fieldset', () => {
    render(
      <PredictionsPanel
        isSignedIn
        fanName="Ananya"
        onRequestAuth={vi.fn()}
        legalBalls={8}
        matchId="m-demo-1"
      />,
    );

    expect(screen.getByText(/Innings 1 · Target: Over 3 · Match m-demo-1/)).toBeInTheDocument();
    expect(screen.queryByText('Demo tools')).not.toBeInTheDocument();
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
    expect(screen.getByRole('button', { name: 'Confirm prediction' })).toBe(submitButton);
    expect(screen.queryByTestId('prediction-submitted')).not.toBeInTheDocument();

    fireEvent.click(submitButton);

    expect(screen.getByTestId('prediction-status-badge')).toHaveTextContent('Submitted');
    expect(screen.getByTestId('prediction-submitted')).toHaveTextContent(
      /Accepted pick:.*11\+ runs/,
    );
    expect(highBucket).toBeDisabled();
  });
});

describe('Demo prediction confirmation', () => {
  it('arms the same button, requires reconfirmation after a bucket change, and shows the accepted bucket', async () => {
    const submitDemoPrediction = vi.fn().mockResolvedValue('accepted');
    render(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        legalBalls={8}
        matchId="demo"
        submitDemoPrediction={submitDemoPrediction}
      />,
    );

    fireEvent.click(screen.getByLabelText('0–5 runs'));
    const button = screen.getByRole('button', { name: 'Submit prediction' });
    button.focus();
    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'Confirm prediction' })).toBe(button);
    expect(button).toHaveFocus();
    expect(submitDemoPrediction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('11+ runs'));
    expect(button).toHaveAccessibleName('Submit prediction');
    fireEvent.click(button);
    expect(button).toHaveAccessibleName('Confirm prediction');
    expect(submitDemoPrediction).not.toHaveBeenCalled();

    fireEvent.click(button);
    expect(submitDemoPrediction).toHaveBeenCalledExactlyOnceWith(3, '11+');
    expect(button).toHaveAccessibleName('Submitting prediction…');
    expect(button).toBeDisabled();
    expect(screen.queryByTestId('prediction-submitted')).not.toBeInTheDocument();

    expect(await screen.findByTestId('prediction-submitted')).toHaveTextContent(
      /Prediction logged.*11\+ runs/,
    );
  });

  it('ends submission with an over-started alert and prevents another pick', async () => {
    const submitDemoPrediction = vi.fn().mockResolvedValue('over-started');
    render(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        legalBalls={8}
        matchId="demo"
        submitDemoPrediction={submitDemoPrediction}
      />,
    );

    fireEvent.click(screen.getByLabelText('6–10 runs'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit prediction' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm prediction' }));
    expect(screen.getByTestId('prediction-submitting')).toBeInTheDocument();

    expect(await screen.findByRole('alert')).toHaveTextContent('Over already started.');
    expect(screen.getByTestId('prediction-status-badge')).toHaveTextContent('Locked');
    expect(screen.queryByTestId('prediction-submitting')).not.toBeInTheDocument();
    expect(screen.queryByText('Prediction logged')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Prediction closed' })).toBeDisabled();
    expect(screen.getByLabelText('6–10 runs')).toBeDisabled();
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
    render(<Leaderboard isSignedIn={false} />);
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

    const { rerender } = render(<Leaderboard isSignedIn />);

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

    rerender(<Leaderboard isSignedIn view="empty" />);
    expect(screen.getByTestId('leaderboard-empty')).toHaveTextContent(
      'No rankings yet',
    );
    expect(screen.queryByTestId('leaderboard-table')).not.toBeInTheDocument();
  });
});

describe('PredictionsPanel — target-over calculation and innings-complete guard', () => {
  it('renders the correct upcoming target over for legalBalls counts including final-over and completion boundaries', () => {
    const cases: Array<[number, number | null, string?]> = [
      [0, 2],
      [1, 2],
      [5, 2],
      [6, 3],
      [8, 3],
      [12, 4],
      [18, 5],
      [23, 5],
      [24, null, 'Final over in progress'],
      [29, null, 'Final over in progress'],
      [30, null, 'Innings complete'],
      [31, null, 'Innings complete'],
    ];

    for (const [legalBalls, expectedOver, expectedClosedHeading] of cases) {
      const { unmount } = render(
        <PredictionsPanel
          isSignedIn
          onRequestAuth={vi.fn()}
          legalBalls={legalBalls}
        />,
      );

      if (expectedOver === null) {
        expect(screen.getByText(expectedClosedHeading!)).toBeInTheDocument();
        expect(screen.queryByTestId('prediction-status-badge')).not.toBeInTheDocument();
        expect(screen.queryByRole('radio')).not.toBeInTheDocument();
      } else {
        expect(screen.getByText(/Runs in Over/)).toHaveTextContent(
          `Runs in Over ${expectedOver}`,
        );
      }

      unmount();
    }
  });

  it('shows Innings complete cleanly without leaking Open badge, stale prompts, or Over - copy', () => {
    const { rerender } = render(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        legalBalls={30}
      />,
    );

    expect(screen.getByText('Innings complete')).toBeInTheDocument();
    expect(
      screen.getByText('All overs are complete. No more predictions this innings.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('prediction-status-badge')).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Choose a range to prepare your prediction/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit prediction' })).not.toBeInTheDocument();

    rerender(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        legalBalls={30}
        previewState="selected"
      />,
    );
    expect(screen.queryByText(/Submit to lock in your pick/i)).not.toBeInTheDocument();

    rerender(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        legalBalls={30}
        previewState="submitted"
      />,
    );
    expect(screen.getByTestId('prediction-submitted')).toHaveTextContent(
      'Your pick is final.',
    );
    expect(screen.getByTestId('prediction-submitted')).not.toHaveTextContent('Over -');

    rerender(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        legalBalls={30}
        previewState="locked"
      />,
    );
    expect(screen.getByTestId('prediction-locked')).toHaveTextContent(
      'Picks are closed for this innings.',
    );
    expect(screen.getByTestId('prediction-locked')).not.toHaveTextContent('Over -');
  });

  it('closes predictions when all out (wickets >= 10) before 30 balls', () => {
    render(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        legalBalls={12}
        wickets={10}
      />,
    );

    expect(screen.getByText('Innings complete')).toBeInTheDocument();
    expect(
      screen.getByText('All out. No more predictions this innings.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('prediction-status-badge')).not.toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('handles non-finite inputs and currentOver >= 5 without rendering Over NaN or Over 6', () => {
    const { rerender } = render(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        legalBalls={Number.NaN}
      />,
    );
    expect(screen.getByText('Prediction unavailable')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Over NaN');

    rerender(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        currentOver={Number.NaN}
      />,
    );
    expect(screen.getByText('Prediction unavailable')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Over NaN');

    rerender(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        currentOver={5}
      />,
    );
    expect(screen.getByText('Final over in progress')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Over 6');

    rerender(
      <PredictionsPanel
        isSignedIn
        onRequestAuth={vi.fn()}
        currentOver={6}
      />,
    );
    expect(screen.getByText('Final over in progress')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Over 6');
  });
});

describe('PredictionsPanel — target-scoped state', () => {
  it('preserves selection within an over and resets submitted picks for the next target', () => {
    const props = { isSignedIn: true, onRequestAuth: vi.fn(), matchId: 'demo' };
    const { rerender } = render(<PredictionsPanel {...props} legalBalls={8} />);
    fireEvent.click(screen.getByLabelText('11+ runs'));
    rerender(<PredictionsPanel {...props} legalBalls={9} />);
    expect(screen.getByLabelText('11+ runs')).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Submit prediction' }));
    expect(screen.queryByTestId('prediction-submitted')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm prediction' }));
    expect(screen.getByTestId('prediction-submitted')).toBeInTheDocument();
    rerender(<PredictionsPanel {...props} legalBalls={12} />);
    expect(screen.getByText('Runs in Over 4')).toBeInTheDocument();
    expect(screen.queryByTestId('prediction-submitted')).not.toBeInTheDocument();
    expect(screen.getByTestId('prediction-status-badge')).toHaveTextContent('Open');
    expect(screen.getByLabelText('11+ runs')).not.toBeChecked();
    fireEvent.click(screen.getByLabelText('0–5 runs'));
    expect(screen.getByRole('button', { name: 'Submit prediction' })).toBeEnabled();
  });

  it('clears an armed selection when the target advances', () => {
    const props = { isSignedIn: true, onRequestAuth: vi.fn(), matchId: 'demo', submitDemoPrediction: vi.fn().mockResolvedValue('accepted') };
    const { rerender } = render(<PredictionsPanel {...props} legalBalls={8} />);
    fireEvent.click(screen.getByLabelText('11+ runs'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit prediction' }));
    expect(screen.getByRole('button', { name: 'Confirm prediction' })).toBeEnabled();
    rerender(<PredictionsPanel {...props} legalBalls={12} />);
    expect(screen.getByLabelText('11+ runs')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Submit prediction' })).toBeDisabled();
    expect(props.submitDemoPrediction).not.toHaveBeenCalled();
  });

  it.each(['accepted', 'over-started'] as const)('ignores late %s results from a previous target', async (outcome) => {
    let resolve!: (value: 'accepted' | 'over-started') => void;
    const pending = new Promise<'accepted' | 'over-started'>((done) => { resolve = done; });
    const props = { isSignedIn: true, onRequestAuth: vi.fn(), matchId: 'demo', submitDemoPrediction: vi.fn(() => pending) };
    const { rerender } = render(<PredictionsPanel {...props} legalBalls={8} />);
    fireEvent.click(screen.getByLabelText('11+ runs'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit prediction' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm prediction' }));
    expect(screen.getByTestId('prediction-submitting')).toBeInTheDocument();
    rerender(<PredictionsPanel {...props} legalBalls={12} />);
    fireEvent.click(screen.getByLabelText('0–5 runs'));
    await act(async () => { resolve(outcome); await pending; });
    expect(screen.getByLabelText('0–5 runs')).toBeChecked();
    expect(screen.queryByTestId('prediction-submitted')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit prediction' })).toBeEnabled();
  });
});

describe('PredictionsPanel — missing match data', () => {
  it('explains disabled submission before and after selection until match data arrives', () => {
    const props = { isSignedIn: true, onRequestAuth: vi.fn(), submitDemoPrediction: vi.fn().mockResolvedValue('accepted') };
    const { rerender } = render(<PredictionsPanel {...props} />);
    const button = screen.getByRole('button', { name: 'Submit prediction' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Predictions are unavailable until match data is loaded.');
    fireEvent.click(screen.getByLabelText('11+ runs'));
    expect(button).toBeDisabled();
    expect(screen.queryByText(/Review your pick before confirming/)).not.toBeInTheDocument();
    expect(props.submitDemoPrediction).not.toHaveBeenCalled();

    rerender(<PredictionsPanel {...props} matchId="demo" legalBalls={8} />);
    expect(screen.queryByText('Predictions are unavailable until match data is loaded.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('11+ runs'));
    expect(screen.getByRole('button', { name: 'Submit prediction' })).toBeEnabled();
  });
});

describe('PredictionsPanel — match identity', () => {
  it('resets a submitted pick when the match changes at the same target over', () => {
    const props = { isSignedIn: true, onRequestAuth: vi.fn(), legalBalls: 8 };
    const { rerender } = render(<PredictionsPanel {...props} matchId="first" />);
    fireEvent.click(screen.getByLabelText('11+ runs'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit prediction' }));
    expect(screen.queryByTestId('prediction-submitted')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm prediction' }));
    expect(screen.getByTestId('prediction-submitted')).toBeInTheDocument();
    rerender(<PredictionsPanel {...props} matchId="second" />);
    expect(screen.getByTestId('prediction-status-badge')).toHaveTextContent('Open');
    expect(screen.getByLabelText('11+ runs')).not.toBeChecked();
    expect(screen.queryByTestId('prediction-submitted')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('0–5 runs'));
    expect(screen.getByRole('button', { name: 'Submit prediction' })).toBeEnabled();
  });
});


describe('PredictionsPanel — accessible status and stable disclosure', () => {
  it('keeps the missing-data explanation descriptive without adding a second live status region', () => {
    const { container } = render(
      <>
        <ConnectionBadge connectionStatus="connected" loadStatus="ready" />
        <PredictionsPanel
          isSignedIn
          onRequestAuth={vi.fn()}
          submitDemoPrediction={vi.fn().mockResolvedValue('accepted')}
        />
      </>,
    );

    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(container.querySelector('[role="status"]')).toHaveClass('connection-badge');
    expect(screen.getByRole('button', { name: 'Submit prediction' }))
      .toHaveAccessibleDescription('Predictions are unavailable until match data is loaded.');
    expect(screen.getByText('Predictions are unavailable until match data is loaded.'))
      .not.toHaveAttribute('role', 'status');
  });

  it('preserves the open rules disclosure and keyboard focus when the target over changes', () => {
    const props = { isSignedIn: true, onRequestAuth: vi.fn(), matchId: 'demo' };
    const { rerender } = render(<PredictionsPanel {...props} legalBalls={8} />);
    const summary = screen.getByText('Prediction rules').closest('summary')!;
    summary.focus();
    fireEvent.click(summary);
    expect(summary).toHaveFocus();
    expect(summary.closest('details')).toHaveAttribute('open');

    rerender(<PredictionsPanel {...props} legalBalls={12} />);

    expect(screen.getByText('Prediction rules').closest('summary')).toBe(summary);
    expect(summary).toHaveFocus();
    expect(summary.closest('details')).toHaveAttribute('open');
    expect(screen.getByText('Runs in Over 4')).toBeInTheDocument();
  });
});
