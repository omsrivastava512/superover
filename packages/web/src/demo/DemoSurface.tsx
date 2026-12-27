import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AskPanel } from '../components/AskPanel';
import { AuthView } from '../components/AuthView';
import { BallFeed } from '../components/BallFeed';
import { ChatPanel } from '../components/ChatPanel';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { Leaderboard } from '../components/Leaderboard';
import { PredictionsPanel } from '../components/PredictionsPanel';
import { DemoHero } from './DemoHero';
import { chooseBoundary, FOUR_VARIANTS, ImpactDelivery, SIX_VARIANTS, type BoundaryVariant } from '../components/ImpactDelivery';
import '../styles/redline.css';
import { fixtureCommentaryProvider } from '../fan/aiFixtures';
import type { AskStatus } from '../fan/askFixtures';
import { CHAT_MESSAGES_FIXTURE, type ChatFeedView, type ChatMessage, type ChatSendOutcome } from '../fan/chatFixtures';
import {
  PREDICTION_STATE_OPTIONS,
  type LeaderboardView,
  type PredictionState,
  type PredictionBucket,
} from '../fan/predictionsFixtures';
import { createDemoTransports, createScenarioState, DEMO_CHASE_TARGET, DEMO_INNINGS_END, getDemoDeliveries, parseScenario, type DemoTransports } from '../fixtures';
import { createMatchConnection, createSeededRng } from '../connection';
import { GUEST_SESSION, type FanSession } from '../fan/authFixtures';
import { formatOvers, formatRunRate } from '../reducer';
import type { Clock, OnlineEvents, ScenarioName, ScoreboardState } from '../types';
import { useMatchCentreLayout, type MatchCentreTab } from '../hooks/useMatchCentreLayout';

import { demoTargetOver, rankDemoFans, settleDemoPicks, type DemoPick } from './predictionTimeline';

type ThemeMode = 'dark' | 'light';

type DemoSubmission = DemoPick & { readonly state: 'submitting' | 'locked' };
type PredictionToast = { readonly text: string };

const BOUNDARY_PREVIEWS: BoundaryVariant[] = [
  ...FOUR_VARIANTS.map((shot) => ({ runs: 4 as const, shot })),
  ...SIX_VARIANTS.map((shot) => ({ runs: 6 as const, shot })),
];

const THEME_STORAGE_KEY = 'superover-theme';
const CHAT_FEED_OPTIONS = [
  { value: 'populated', label: 'Messages' },
  { value: 'empty', label: 'Empty' },
] as const;
const CHAT_SEND_OPTIONS = [
  { value: 'accept', label: 'Accept' },
  { value: 'sending', label: 'Sending' },
  { value: 'failed', label: 'Failed' },
  { value: 'moderated', label: 'Moderation blocked (422)' },
  { value: 'rate-limited', label: 'Rate limited (429)' },
] as const;
const ASK_PREVIEW_OPTIONS = [
  { value: undefined, label: 'Use Ask form' },
  { value: 'idle', label: 'Idle' },
  { value: 'pending', label: 'Pending' },
  { value: 'answered', label: 'Answered' },
  { value: 'insufficient-data', label: 'Insufficient data' },
  { value: 'error', label: 'Error' },
] as const;
const PREDICTION_PREVIEW_OPTIONS = [
  { value: undefined, label: 'Use two-click flow' },
  ...PREDICTION_STATE_OPTIONS,
];
const LEADERBOARD_OPTIONS = [
  { value: 'populated', label: 'Populated' },
  { value: 'empty', label: 'Empty' },
] as const;

function resolveInitialTheme(): ThemeMode {
  try {
    const param = new URLSearchParams(window.location.search)
      .get('theme')
      ?.trim()
      .toLowerCase();
    if (param === 'light' || param === 'dark') {
      return param;
    }
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch {
    // Ignore storage/URL access errors in restricted environments.
  }
  return 'dark';
}

interface DemoSurfaceProps {
  /** Overrides the initial fixture scenario selected by the URL. */
  readonly scenario?: ScenarioName | undefined;
}

const browserClock: Clock = {
  setTimeout(callback, delayMs) {
    return window.setTimeout(callback, delayMs);
  },
  clearTimeout(handle) {
    window.clearTimeout(handle as number);
  },
};

const browserOnlineEvents: OnlineEvents = {
  subscribe(onOnline) {
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
    };
  },
};

export function DemoSurface({ scenario }: DemoSurfaceProps) {
  const scenarioValue: ScenarioName = scenario ?? parseScenario(typeof window === 'undefined' ? '' : window.location.search);

  const [theme, setTheme] = useState<ThemeMode>(() => resolveInitialTheme());
  const [chatDraft, setChatDraft] = useState('');
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [session, setSession] = useState<FanSession>(GUEST_SESSION);
  const [delayedCommentary, setDelayedCommentary] = useState(false);
  const [simulatePredictionLock, setSimulatePredictionLock] = useState(false);
  const [picks, setPicks] = useState<readonly DemoPick[]>([]);
  const [submission, setSubmission] = useState<DemoSubmission>();
  const [toast, setToast] = useState<PredictionToast>();
  const [visibleGainSeq, setVisibleGainSeq] = useState<number>();
  const [matchCycle, setMatchCycle] = useState(1);
  const [chase, setChase] = useState(false);
  const [boundary, setBoundary] = useState<{ seq: number; variant: BoundaryVariant | undefined; animate: boolean }>();
  const [preview, setPreview] = useState<{ variant: BoundaryVariant; replay: number }>();
  const [countdown, setCountdown] = useState<number>();
  const [matchEnded, setMatchEnded] = useState(false);
  const [chatMessages, setChatMessages] = useState<readonly ChatMessage[]>(CHAT_MESSAGES_FIXTURE);
  const pendingRequest = useRef<DemoPick | null>(null);
  const acceptedPicks = useRef<readonly DemoPick[]>([]);
  const committedCursor = useRef(0);
  const matchEndedRef = useRef(false);
  const [chatFeedView, setChatFeedView] = useState<ChatFeedView>('populated');
  const [chatSendOutcome, setChatSendOutcome] = useState<ChatSendOutcome>('accept');
  const [askPreview, setAskPreview] = useState<AskStatus | undefined>();
  const [predictionPreview, setPredictionPreview] = useState<PredictionState | undefined>();
  const [leaderboardView, setLeaderboardView] = useState<LeaderboardView>('populated');
  const [leaderboardPreviewRank, setLeaderboardPreviewRank] = useState<number | null>(null);
  const [recoveredFromError, setRecoveredFromError] = useState(false);
  const [liveGeneration, setLiveGeneration] = useState(0);
  const [liveState, setLiveState] = useState<ScoreboardState>(() =>
    createScenarioState(scenarioValue),
  );
  const [actionNote, setActionNote] = useState<string>(
    scenarioValue === 'live'
      ? 'Live demo active. Step through the deliveries or test reconnect.'
      : '',
  );

  const liveSessionRef = useRef<{
    readonly demo: DemoTransports | null;
    readonly controller: ReturnType<typeof createMatchConnection>;
  } | null>(null);

  const isLiveMode =
    scenarioValue === 'live' ||
    (scenarioValue === 'error' && recoveredFromError);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    pendingRequest.current = null;
    acceptedPicks.current = [];
    matchEndedRef.current = false;
    committedCursor.current = createScenarioState(scenarioValue).lastAppliedCursor;
    setPicks([]);
    setMatchCycle(1);
    setChase(false);
    setPreview(undefined);
    setBoundary(undefined);
    setCountdown(undefined);
    setSubmission(undefined);
    setToast(undefined);
    setVisibleGainSeq(undefined);
    setMatchEnded(false);
    setChatMessages(CHAT_MESSAGES_FIXTURE);
    setRecoveredFromError(false);
    setLiveState(createScenarioState(scenarioValue));
    setActionNote(
      scenarioValue === 'live'
        ? 'Live demo active. Step through the deliveries or test reconnect.'
        : '',
    );
  }, [scenarioValue]);

  useEffect(() => {
    if (!isLiveMode) {
      liveSessionRef.current = null;
      return;
    }

    const demo = createDemoTransports(chase);
    committedCursor.current = chase ? DEMO_INNINGS_END[0] : 12;
    const controller = createMatchConnection({
      transport: demo.transport,
      clock: browserClock,
      rng: createSeededRng(42),
      onlineEvents: browserOnlineEvents,
    });

    const sessionHandle = { demo, controller };
    liveSessionRef.current = sessionHandle;

    if (!chase) setLiveState(controller.getState());
    let previousCursor = committedCursor.current;
    const unsubscribe = controller.subscribe((nextState) => {
      const seq = nextState.lastAppliedCursor;
      if (seq > previousCursor) {
        const ball = getDemoDeliveries(seq).at(-1);
        setBoundary({ seq, variant: ball && chooseBoundary(ball), animate: seq === previousCursor + 1 });
        setPreview(undefined);
        previousCursor = seq;
      }
      setLiveState(nextState);
    });

    controller.start();
    if (chase) committedCursor.current = demo.stepNext()?.seq ?? committedCursor.current;

    return () => {
      unsubscribe();
      controller.dispose();
      pendingRequest.current = null;
      if (liveSessionRef.current === sessionHandle) {
        liveSessionRef.current = null;
      }
    };
  }, [chase, isLiveMode, liveGeneration, scenarioValue]);

  const displayedState = useMemo(() => {
    if (isLiveMode) {
      return liveState;
    }
    return createScenarioState(scenarioValue);
  }, [isLiveMode, liveState, scenarioValue]);

  const user = session.status === 'signed-in' ? session.user : undefined;
  const fanId = user?.id;
  const deliveries = useMemo(
    () => getDemoDeliveries(displayedState.lastAppliedCursor),
    [displayedState.lastAppliedCursor],
  );
  const lastBall = deliveries.at(-1);
  const innings = displayedState.innings ?? 1;
  const currentDeliveries = deliveries.filter((ball) => ball.innings === innings);
  const targetOver = displayedState.hasSnapshot ? demoTargetOver(currentDeliveries, matchEnded) : null;
  const cyclePicks = useMemo(() => picks.filter((pick) => pick.matchCycle === matchCycle), [picks, matchCycle]);
  const results = useMemo(() => settleDemoPicks(cyclePicks, deliveries, matchEnded, innings), [cyclePicks, deliveries, innings, matchEnded]);
  const rankings = useMemo(() => rankDemoFans(cyclePicks, results, fanId, matchCycle === 1), [cyclePicks, results, fanId, matchCycle]);
  const lastResult = results.filter((result) => result.fanId === fanId).at(-1);
  const settlementSeq = results.at(-1)?.atSeq;
  const gains = new Map<string, number>();
  for (const result of results) {
    if (result.kind === 'settled' && result.atSeq === visibleGainSeq && result.points > 0) {
      gains.set(result.fanId, (gains.get(result.fanId) ?? 0) + result.points);
    }
  }
  const currentPick = cyclePicks.find((pick) =>
    pick.fanId === fanId && pick.innings === displayedState.innings && pick.over === targetOver);
  const currentSubmission = currentPick === undefined
    ? submission?.fanId === fanId && submission?.over === targetOver ? submission : undefined
    : { state: 'submitted' as const, bucket: currentPick.bucket };

  useEffect(() => {
    if (toast === undefined) {
      return;
    }
    const timer = window.setTimeout(() => setToast(undefined), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (settlementSeq === undefined) {
      setVisibleGainSeq(undefined);
      return;
    }
    setVisibleGainSeq(settlementSeq);
    const timer = window.setTimeout(() => setVisibleGainSeq(undefined), 5000);
    return () => window.clearTimeout(timer);
  }, [settlementSeq]);

  useEffect(() => {
    if (countdown === undefined || countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  async function submitDemoPrediction(over: number, bucket: PredictionBucket) {
    if (user === undefined || pendingRequest.current !== null ||
      acceptedPicks.current.some((pick) => pick.matchCycle === matchCycle && pick.fanId === user.id &&
        pick.innings === displayedState.innings && pick.over === over) ||
      over !== targetOver || !displayedState.hasSnapshot || displayedState.innings === null) {
      return 'over-started' as const;
    }

    const pick: DemoPick = { fanId: user.id, fanName: user.name, matchCycle, innings: displayedState.innings, over, bucket };
    pendingRequest.current = pick;
    setSubmission({ ...pick, state: 'submitting' });
    setToast(undefined);
    await new Promise<void>((resolve) => window.setTimeout(resolve, 350));

    if (pendingRequest.current !== pick) {
      return 'over-started' as const;
    }
    pendingRequest.current = null;
    const latestTarget = demoTargetOver(getDemoDeliveries(committedCursor.current).filter((ball) => ball.innings === pick.innings), matchEndedRef.current);
    if (simulatePredictionLock || latestTarget !== over) {
      setSubmission({ ...pick, state: 'locked' });
      setToast({ text: 'Over already started.' });
      return 'over-started' as const;
    }

    acceptedPicks.current = [...acceptedPicks.current, pick];
    setPicks(acceptedPicks.current);
    setSubmission(undefined);
    return 'accepted' as const;
  }

  const handleRetry = useCallback(() => {
    if (scenarioValue === 'error' && !recoveredFromError) {
      setRecoveredFromError(true);
      return;
    }
    liveSessionRef.current?.controller.retry();
  }, [recoveredFromError, scenarioValue]);

  const handleCommitNextBall = useCallback(() => {
    const live = liveSessionRef.current;
    if (live === null || live.demo === null || matchEndedRef.current) {
      return;
    }
    setPreview(undefined);
    if (!chase && committedCursor.current === DEMO_INNINGS_END[0]) {
      pendingRequest.current = null;
      setSubmission(undefined);
      setCountdown(undefined);
      setChase(true);
      setActionNote('Bengaluru begin the chase.');
      return;
    }
    const frame = live.demo.stepNext();
    if (frame === null) {
      setActionNote('All scripted deliveries are committed.');
      return;
    }
    committedCursor.current = frame.seq;
    if (frame.seq === DEMO_INNINGS_END[1]) {
      matchEndedRef.current = true;
      setMatchEnded(true);
    }
    setActionNote(`Committed seq ${frame.seq} (${frame.label}).`);
  }, [chase]);

  const handleDisconnect = useCallback(() => {
    const live = liveSessionRef.current;
    if (live === null || live.demo === null) {
      return;
    }
    const cursor = live.controller.getState().lastAppliedCursor;
    live.demo.disconnect();
    setActionNote(
      `Disconnected socket. Reconnecting from cursor ${cursor}.`,
    );
  }, []);

  const handleInjectDuplicate14 = useCallback(() => {
    const live = liveSessionRef.current;
    if (live === null || live.demo === null) {
      return;
    }
    const injected = live.demo.injectDuplicate14();
    if (!injected) {
      setActionNote('Socket is not open; duplicate frame 14 not sent.');
      return;
    }
    const cursor = live.controller.getState().lastAppliedCursor;
    setActionNote(
      cursor >= 14
        ? `Injected duplicate seq 14 (ignored at cursor ${cursor}).`
        : 'Injected seq 14 before seq 14 was applied.',
    );
  }, []);

  const handleReset = useCallback((nextMatch = false) => {
    pendingRequest.current = null;
    if (!nextMatch) acceptedPicks.current = [];
    matchEndedRef.current = false;
    committedCursor.current = 12;
    if (!nextMatch) setPicks([]);
    setMatchCycle((cycle) => nextMatch ? cycle + 1 : 1);
    setChase(false);
    setBoundary(undefined);
    setPreview(undefined);
    setCountdown(undefined);
    setSubmission(undefined);
    setToast(undefined);
    setVisibleGainSeq(undefined);
    setMatchEnded(false);
    setChatMessages(CHAT_MESSAGES_FIXTURE);
    setSimulatePredictionLock(false);
    setLiveGeneration((prev) => prev + 1);
    setActionNote('Timeline reset to snapshot seq 12.');
  }, []);

  const handleEndDemoMatch = useCallback(() => {
    matchEndedRef.current = true;
    setMatchEnded(true);
    setActionNote('Demo match ended early.');
  }, []);

  function handleSessionChange(nextSession: FanSession) {
    pendingRequest.current = null;
    setSubmission(undefined);
    setToast(undefined);
    setSession(nextSession);
  }

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage access errors in restricted environments.
      }
      return next;
    });
  }, []);

  const handleOpenAuth = useCallback(() => setIsAuthOpen(true), []);
  const handleCloseAuth = useCallback(() => setIsAuthOpen(false), []);

  const isSignedIn = session.status === 'signed-in';
  const fanName = session.status === 'signed-in' ? session.user.name : undefined;

  const layout = useMatchCentreLayout('feed', true);

  const timelineControlsNode =
    scenarioValue === 'live' ? (
      <details className="demo__section" aria-label="Demo timeline controls">
        <summary className="demo__heading">Timeline controls</summary>
        <p className="demo__note tabular-nums">
          {displayedState.hasSnapshot
            ? `${displayedState.legalBalls} legal · Seq ${displayedState.lastAppliedCursor}. `
            : ''}
          {actionNote}
        </p>
        <div className="demo__actions">
          <button
            type="button"
            className="btn btn--secondary"
            onClick={handleCommitNextBall}
            disabled={matchEnded}
          >
            Commit Next Ball
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={handleEndDemoMatch}
            disabled={matchEnded || displayedState.connectionStatus !== 'connected'}
          >
            End demo match early
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={handleDisconnect}
          >
            Disconnect
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={handleInjectDuplicate14}
          >
            Inject Duplicate 14
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => handleReset()}
          >
            Reset
          </button>
          {matchEnded && (
            <button type="button" className="btn btn--secondary" onClick={() => handleReset(true)}>Start next match</button>
          )}
        </div>
        <div className="demo__actions" role="group" aria-label="Boundary motion previews">
          {BOUNDARY_PREVIEWS.map((variant) => (
            <button
              key={variant.shot.id}
              type="button"
              className="btn btn--secondary"
              onClick={() => setPreview((current) => ({ variant, replay: (current?.replay ?? 0) + 1 }))}
            >
              {variant.shot.label}
            </button>
          ))}
        </div>
      </details>
    ) : null;

  const predictionTools = (
    <details className="demo__section">
      <summary className="demo__heading">Prediction fixture controls</summary>
      <div className="demo__group" role="group" aria-label="Prediction state">
        <span className="demo__label">Prediction state</span>
        <div className="demo__actions demo__actions--columns">
          {PREDICTION_PREVIEW_OPTIONS.map(({ value, label }) => (
            <button
              key={label}
              type="button"
              className="btn btn--secondary demo__btn"
              aria-pressed={predictionPreview === value}
              onClick={() => setPredictionPreview(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="demo__actions">
        <button
          type="button"
          className="btn btn--secondary"
          aria-pressed={simulatePredictionLock}
          onClick={() => setSimulatePredictionLock((prev) => !prev)}
        >
          Simulate over already started
        </button>
        <button type="button" className="btn btn--secondary" onClick={() => setCountdown(6)}>Preview countdown</button>
      </div>
    </details>
  );

  const leaderboardTools = (
    <details className="demo__section">
      <summary className="demo__heading">Leaderboard view</summary>
      <div className="demo__group" role="group" aria-label="Leaderboard view">
        <div className="demo__actions demo__actions--columns">
          {LEADERBOARD_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className="btn btn--secondary demo__btn"
              aria-pressed={leaderboardView === value}
              onClick={() => setLeaderboardView(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="demo__group" role="group" aria-label="Leaderboard rank preview">
        <span className="demo__label">Rank preview</span>
        <div className="demo__actions demo__actions--columns">
          {[3, 6, 10].map((rank) => (
            <button
              key={rank}
              type="button"
              className="btn btn--secondary demo__btn"
              aria-pressed={leaderboardPreviewRank === rank}
              onClick={() => setLeaderboardPreviewRank(rank)}
            >
              Set my rank to {rank}
            </button>
          ))}
          <button
            type="button"
            className="btn btn--secondary demo__btn"
            aria-pressed={leaderboardPreviewRank === null}
            onClick={() => setLeaderboardPreviewRank(null)}
          >
            Reset rank
          </button>
        </div>
      </div>
    </details>
  );

  const predictionsPanelNode = (
    <PredictionsPanel
      key={liveGeneration + ':' + innings + ':' + (fanId ?? 'guest')}
      isSignedIn={isSignedIn}
      fanName={fanName}
      onRequestAuth={handleOpenAuth}
      legalBalls={
        displayedState.hasSnapshot
          ? displayedState.legalBalls
          : undefined
      }
      wickets={
        displayedState.hasSnapshot
          ? displayedState.wickets
          : undefined
      }
      matchId={displayedState.matchId ?? undefined}
      previewState={predictionPreview}
      readOnlyPreview={predictionPreview !== undefined}
      submitDemoPrediction={submitDemoPrediction}
      demo={{
        targetOver,
        matchEnded,
        innings,
        countdown,
        submission: currentSubmission,
        submitting: submission?.state === 'submitting',
        result: lastResult,
      }}
    />
  );

  const activeTab = layout.activeTab;

  const renderTabPanel = () => {
    if (activeTab === 'feed') {
      return (
        <BallFeed
          state={displayedState}
          delayedCommentary={delayedCommentary}
          disableCommentary={false}
          showLatest={false}
          onRetry={handleRetry}
          commentaryProvider={fixtureCommentaryProvider}
          clock={browserClock}
        />
      );
    }
    if (activeTab === 'leaderboard') {
      return <Leaderboard isSignedIn={isSignedIn} fanName={fanName} view={leaderboardView} rankings={rankings} pointsGains={gains} previewRank={leaderboardPreviewRank} />;
    }
    if (activeTab === 'chat') {
      return (
        <ChatPanel
          draft={chatDraft}
          onDraftChange={setChatDraft}
          isSignedIn={isSignedIn}
          fanName={fanName}
          onRequestAuth={handleOpenAuth}
          previewFeedView={chatFeedView}
          onFeedViewChange={setChatFeedView}
          sendOutcome={chatSendOutcome}
          timeline={{
            deliveries,
            loading: displayedState.loadStatus === 'loading' && !displayedState.hasSnapshot,
            error: displayedState.loadStatus === 'error',
            retry: handleRetry,
            connected: displayedState.connectionStatus === 'connected',
            reconnecting: displayedState.connectionStatus === 'reconnecting',
            messages: chatMessages,
            onAccept: (message) => setChatMessages((current) => [...current, message]),
          }}
        />
      );
    }
    if (activeTab === 'ask') {
      return (
        <AskPanel
          isSignedIn={isSignedIn}
          onRequestAuth={handleOpenAuth}
          previewStatus={askPreview}
          onClearPreview={() => setAskPreview(undefined)}
        />
      );
    }
    return null;
  };

  return (
    <div className="app-frame redline-demo">
      <header className="mast">
        <div className="app-shell mast__inner">
          <div className="mast__identity">
            <h1 className="mast__title">SUPER<span>OVER</span>.</h1>
          </div>

          <div className="mast__controls">
            <button
              type="button"
              className="btn btn--ghost theme-toggle"
              aria-pressed={theme === 'dark'}
              aria-label={
                theme === 'dark'
                  ? 'Switch to light mode'
                  : 'Switch to dark mode'
              }
              onClick={handleToggleTheme}
            >
              {theme === 'dark' ? (
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="4.5" />
                  <path d="M12 2.5v2.2m0 14.6v2.2M4.7 4.7l1.6 1.6m11.4 11.4 1.6 1.6M2.5 12h2.2m14.6 0h2.2M4.7 19.3l1.6-1.6m11.4-11.4 1.6-1.6" />
                </svg>
              ) : (
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  aria-hidden="true"
                >
                  <path
                    d="M20 15.2A8 8 0 0 1 8.8 4 8.4 8.4 0 1 0 20 15.2Z"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>
            <div className="session-control" data-testid="session-control">
              <span className="session-control__label">
                {isSignedIn ? fanName : 'Guest'}
              </span>
              <button
                type="button"
                className="btn btn--secondary session-control__btn"
                onClick={handleOpenAuth}
              >
                {isSignedIn ? 'Account' : 'Sign in'}
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="prediction-toast-stack" data-testid="prediction-toasts">
        {toast && (
          <p className="prediction-toast prediction-toast--failure" role="alert">{toast.text}</p>
        )}
      </div>

      <main className="app-shell app-main">
        {isAuthOpen ? (
          <div className="auth-workspace" data-testid="auth-workspace">
            <section
              className="compact-score-bar"
              aria-label="Live score summary"
              data-testid="compact-score-bar"
            >
              {displayedState.hasSnapshot ? (
                <div className="compact-score-bar__metrics">
                  <strong
                    className="compact-score-bar__score tabular-nums"
                    data-testid="compact-score-value"
                  >
                    {displayedState.runs}/{displayedState.wickets}
                  </strong>
                  <span className="compact-score-bar__meta tabular-nums">
                    {formatOvers(displayedState.legalBalls)} ov · RR{' '}
                    {formatRunRate(displayedState.runs, displayedState.legalBalls)}
                  </span>
                </div>
              ) : (
                <p className="compact-score-bar__fallback">
                  {displayedState.loadStatus === 'error'
                    ? 'Score unavailable'
                    : 'Loading match score…'}
                </p>
              )}
              <ConnectionBadge
                connectionStatus={displayedState.connectionStatus}
                loadStatus={displayedState.loadStatus}
                lastConfirmedScore={
                  displayedState.hasSnapshot
                    ? `${displayedState.runs}/${displayedState.wickets}`
                    : undefined
                }
              />
            </section>

            <AuthView
              session={session}
              onSessionChange={handleSessionChange}
              onContinueAsGuest={handleCloseAuth}
              onClose={handleCloseAuth}
              showDemoTools
            />
          </div>
        ) : (
          <>
            <DemoHero
              state={displayedState}
              balls={currentDeliveries}
              context={{
                battingTeam: innings === 2 ? 'Bengaluru' : 'Mumbai',
                bowlingTeam: innings === 2 ? 'MUM' : 'BLR',
                toss: 'Mumbai elected to bat.',
                ...(innings === 2 ? { target: DEMO_CHASE_TARGET } : {}),
                ...(matchEnded ? { result: innings === 2 && displayedState.runs >= DEMO_CHASE_TARGET ? 'Bengaluru won the chase.' : 'Match ended.' } : {}),
              }}
              onRetry={handleRetry}
            />
            <ImpactDelivery
              ball={lastBall}
              variant={preview?.variant ?? (boundary?.seq === lastBall?.seq ? boundary?.variant : undefined)}
              animate={preview !== undefined || boundary?.animate === true}
              preview={preview !== undefined}
              playbackKey={preview === undefined ? (lastBall?.seq ?? 0) : -preview.replay}
            />

            <nav aria-label="Match centre" className="match-centre-nav">
              <div
                role="tablist"
                aria-label="Match centre views"
                className="match-centre-tabs"
              >
                {layout.visibleTabs.map((tab) => {
                  const fullTabId = `${layout.navBaseId}-tab-${tab}`;
                  const isSelected = layout.activeTab === tab;
                  return (
                    <button
                      key={tab}
                      ref={(element) => {
                        layout.tabButtonRefs.current[tab] = element;
                      }}
                      id={fullTabId}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      aria-controls={layout.tabPanelId}
                      tabIndex={isSelected ? 0 : -1}
                      data-tab-id={tab}
                      className={`match-centre-tab${
                        isSelected ? ' match-centre-tab--active' : ''
                      }`}
                      onClick={() => layout.setActiveTab(tab)}
                      onKeyDown={(event) => {
                        const currentIndex = layout.visibleTabs.indexOf(tab);
                        let nextTab: MatchCentreTab | undefined;

                        if (event.key === 'ArrowRight') {
                          nextTab =
                            layout.visibleTabs[
                              (currentIndex + 1) % layout.visibleTabs.length
                            ];
                        } else if (event.key === 'ArrowLeft') {
                          nextTab =
                            layout.visibleTabs[
                              (currentIndex - 1 + layout.visibleTabs.length) %
                                layout.visibleTabs.length
                            ];
                        } else if (event.key === 'Home') {
                          nextTab = layout.visibleTabs[0];
                        } else if (event.key === 'End') {
                          nextTab =
                            layout.visibleTabs[
                              layout.visibleTabs.length - 1
                            ];
                        }

                        if (nextTab === undefined) {
                          return;
                        }

                        event.preventDefault();
                        layout.setActiveTab(nextTab);
                        layout.tabButtonRefs.current[nextTab]?.focus();
                      }}
                    >
                      {tab === 'feed'
                        ? 'Live Feed'
                        : tab === 'predictions'
                          ? 'Predict'
                          : tab === 'chat'
                            ? 'Chat'
                            : tab === 'ask' ? 'Ask' : 'Leaderboard'}
                    </button>
                  );
                })}
              </div>
            </nav>

            <div>
              {activeTab !== 'predictions' && (
                <div id={layout.tabPanelId} role="tabpanel" aria-labelledby={layout.activeTabButtonId} className="match-centre-panel">
                  {renderTabPanel()}
                </div>
              )}
              <div
                hidden={activeTab !== 'predictions'}
                id={activeTab === 'predictions' ? layout.tabPanelId : undefined}
                role={activeTab === 'predictions' ? 'tabpanel' : undefined}
                aria-labelledby={activeTab === 'predictions' ? layout.activeTabButtonId : undefined}
                className="match-centre-panel"
              >
                {predictionsPanelNode}
              </div>
            </div>

            {activeTab === 'feed' ? (
              <details className="demo demo--floating">
                <summary><span>Demo tools</span></summary>
                <div className="demo__body">
                  {timelineControlsNode ?? (
                    <details className="demo__section">
                      <summary className="demo__heading">Sequence diagnostics</summary>
                      <p className="demo__note tabular-nums">
                        {displayedState.hasSnapshot
                          ? `${displayedState.legalBalls} legal · Seq ${displayedState.lastAppliedCursor} · Scenario: ${scenarioValue}.`
                          : `No snapshot loaded · Scenario: ${scenarioValue}.`}
                      </p>
                    </details>
                  )}

                  {layout.isDesktop && predictionTools}

                  <details className="demo__section">
                    <summary className="demo__heading">Commentary fixture</summary>
                    <p className="demo__note">
                      Toggle simulated AI unavailability to verify that pre-generated
                      fallback commentary remains intact without a broken or pending
                      state.
                    </p>
                    <div className="demo__actions">
                      <button
                        type="button"
                        className="btn btn--secondary"
                        aria-pressed={delayedCommentary}
                        disabled={
                          !displayedState.hasSnapshot ||
                          displayedState.balls.length === 0
                        }
                        onClick={() => setDelayedCommentary((prev) => !prev)}
                      >
                        {delayedCommentary
                          ? 'Restore AI stream'
                          : 'Simulate AI unavailable'}
                      </button>
                    </div>
                  </details>

                  <details className="demo__registry demo__section">
                    <summary className="demo__heading">Registry notes</summary>
                    <ul>
                      <li>
                        P03 · Opening-over prediction windows are pending. This timeline uses local fixtures.
                      </li>
                      <li>
                        D07 · First delivery of an over locks predictions, including
                        a wide or no-ball.
                      </li>
                      <li>
                        A01–A12 · Commentary is scripted. Provider and grounding
                        policies are open.
                      </li>
                    </ul>
                  </details>
                </div>
              </details>
            ) : null}

            {activeTab !== 'feed' ? (
              <details className="demo demo--floating">
                <summary><span>Demo tools</span></summary>
                <div className="demo__body">
                  {activeTab === 'predictions' ? predictionTools : null}
                  {activeTab === 'leaderboard' ? leaderboardTools : null}
                  {activeTab === 'chat' ? (
                    <details className="demo__section">
                      <summary className="demo__heading">Chat fixture controls</summary>
                      <div className="demo__group" role="group" aria-label="Chat feed preview">
                        <span className="demo__label">Chat feed preview</span>
                        <div className="demo__actions demo__actions--columns">
                          {CHAT_FEED_OPTIONS.map(({ value, label }) => (
                            <button
                              key={value}
                              type="button"
                              className="btn btn--secondary demo__btn"
                              aria-pressed={chatFeedView === value}
                              onClick={() => setChatFeedView(value)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="demo__group" role="group" aria-label="Next send outcome">
                        <span className="demo__label">Next send outcome</span>
                        <div className="demo__actions demo__actions--columns">
                          {CHAT_SEND_OPTIONS.map(({ value, label }) => (
                            <button
                              key={value}
                              type="button"
                              className="btn btn--secondary demo__btn"
                              aria-pressed={chatSendOutcome === value}
                              onClick={() => setChatSendOutcome(value)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </details>
                  ) : null}
                  {activeTab === 'ask' ? (
                    <details className="demo__section">
                      <summary className="demo__heading">Ask fixture controls</summary>
                      <div className="demo__group" role="group" aria-label="Ask preview state">
                        <span className="demo__label">Ask preview state</span>
                        <div className="demo__actions demo__actions--columns">
                          {ASK_PREVIEW_OPTIONS.map(({ value, label }) => (
                            <button
                              key={label}
                              type="button"
                              className="btn btn--secondary demo__btn"
                              aria-pressed={askPreview === value}
                              onClick={() => setAskPreview(value)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </details>
                  ) : null}
                  {timelineControlsNode}
                </div>
              </details>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
