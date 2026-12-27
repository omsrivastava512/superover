import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AskPanel } from '../components/AskPanel';
import { AuthView } from '../components/AuthView';
import { BallFeed } from '../components/BallFeed';
import { ChatPanel } from '../components/ChatPanel';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { PredictionsPanel } from '../components/PredictionsPanel';
import { Scoreboard } from '../components/Scoreboard';
import { fixtureCommentaryProvider } from '../fan/aiFixtures';
import type { AskStatus } from '../fan/askFixtures';
import type { ChatFeedView, ChatSendOutcome } from '../fan/chatFixtures';
import {
  PREDICTION_STATE_OPTIONS,
  type LeaderboardView,
  type PredictionState,
} from '../fan/predictionsFixtures';
import { createDemoTransports, createScenarioState, parseScenario, type DemoTransports } from '../fixtures';
import { createMatchConnection, createSeededRng } from '../connection';
import { GUEST_SESSION, type FanSession } from '../fan/authFixtures';
import { formatOvers, formatRunRate } from '../reducer';
import type { Clock, OnlineEvents, ScenarioName, ScoreboardState } from '../types';
import { useMatchCentreLayout, type MatchCentreTab } from '../hooks/useMatchCentreLayout';

type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'superover-theme';
const CHAT_FEED_OPTIONS = [
  { value: 'populated', label: 'Messages' },
  { value: 'empty', label: 'Empty' },
] as const;
const CHAT_SEND_OPTIONS = [
  { value: 'accept', label: 'Accept' },
  { value: 'sending', label: 'Sending' },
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
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [session, setSession] = useState<FanSession>(GUEST_SESSION);
  const [delayedCommentary, setDelayedCommentary] = useState(false);
  const [simulatePredictionLock, setSimulatePredictionLock] = useState(false);
  const [chatFeedView, setChatFeedView] = useState<ChatFeedView>('populated');
  const [chatSendOutcome, setChatSendOutcome] = useState<ChatSendOutcome>('accept');
  const [askPreview, setAskPreview] = useState<AskStatus | undefined>();
  const [predictionPreview, setPredictionPreview] = useState<PredictionState | undefined>();
  const [leaderboardView, setLeaderboardView] = useState<LeaderboardView>('populated');
  const [recoveredFromError, setRecoveredFromError] = useState(false);
  const [liveGeneration, setLiveGeneration] = useState(0);
  const [liveState, setLiveState] = useState<ScoreboardState>(() =>
    createScenarioState(scenarioValue),
  );
  const [actionNote, setActionNote] = useState<string>(
    scenarioValue === 'live'
      ? 'Live demo active. Step through seq 13–16 or test reconnect.'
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
    setRecoveredFromError(false);
    setLiveState(createScenarioState(scenarioValue));
    setActionNote(
      scenarioValue === 'live'
        ? 'Live demo active. Step through seq 13–16 or test reconnect.'
        : '',
    );
  }, [scenarioValue]);

  useEffect(() => {
    if (!isLiveMode) {
      liveSessionRef.current = null;
      return;
    }

    const demo = createDemoTransports();
    const controller = createMatchConnection({
      transport: demo.transport,
      clock: browserClock,
      rng: createSeededRng(42),
      onlineEvents: browserOnlineEvents,
    });

    const sessionHandle = { demo, controller };
    liveSessionRef.current = sessionHandle;

    setLiveState(controller.getState());
    const unsubscribe = controller.subscribe((nextState) => {
      setLiveState(nextState);
    });

    controller.start();

    return () => {
      unsubscribe();
      controller.dispose();
      if (liveSessionRef.current === sessionHandle) {
        liveSessionRef.current = null;
      }
    };
  }, [isLiveMode, liveGeneration, scenarioValue]);

  const displayedState = useMemo(() => {
    if (isLiveMode) {
      return liveState;
    }
    return createScenarioState(scenarioValue);
  }, [isLiveMode, liveState, scenarioValue]);

  const handleRetry = useCallback(() => {
    if (scenarioValue === 'error' && !recoveredFromError) {
      setRecoveredFromError(true);
      return;
    }
    liveSessionRef.current?.controller.retry();
  }, [recoveredFromError, scenarioValue]);

  const handleCommitNextBall = useCallback(() => {
    const live = liveSessionRef.current;
    if (live === null || live.demo === null) {
      return;
    }
    const frame = live.demo.stepNext();
    if (frame === null) {
      setActionNote('All scripted deliveries (seq 13–16) are committed.');
      return;
    }
    setActionNote(`Committed seq ${frame.seq} (${frame.label}).`);
  }, []);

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

  const handleReset = useCallback(() => {
    setSimulatePredictionLock(false);
    setLiveGeneration((prev) => prev + 1);
    setActionNote('Timeline reset to snapshot seq 12.');
  }, []);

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

  const layout = useMatchCentreLayout('feed');

  const timelineControlsNode =
    scenarioValue === 'live' ? (
      <div className="demo__section" aria-label="Demo timeline controls">
        <h3 className="demo__heading">Timeline controls</h3>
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
          >
            Commit Next Ball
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
            onClick={handleReset}
          >
            Reset
          </button>
        </div>
      </div>
    ) : null;

  const predictionTools = (
    <div className="demo__section">
      <h3 className="demo__heading">Prediction fixture controls</h3>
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
      <div className="demo__group" role="group" aria-label="Leaderboard view">
        <span className="demo__label">Leaderboard view</span>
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
      <div className="demo__actions">
        <button
          type="button"
          className="btn btn--secondary"
          aria-pressed={simulatePredictionLock}
          onClick={() => setSimulatePredictionLock((prev) => !prev)}
        >
          Simulate over already started
        </button>
      </div>
    </div>
  );

  const predictionsPanelNode = (
    <PredictionsPanel
      key={liveGeneration}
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
      previewLeaderboardView={leaderboardView}
      submitDemoPrediction={() => new Promise((resolve) => {
        browserClock.setTimeout(() => {
          resolve(simulatePredictionLock ? 'over-started' : 'accepted');
        }, 350);
      })}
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
          onRetry={handleRetry}
          commentaryProvider={fixtureCommentaryProvider}
          clock={browserClock}
        />
      );
    }
    if (activeTab === 'predictions') {
      return predictionsPanelNode;
    }
    if (activeTab === 'chat') {
      return (
        <ChatPanel
          isSignedIn={isSignedIn}
          fanName={fanName}
          onRequestAuth={handleOpenAuth}
          previewFeedView={chatFeedView}
          onFeedViewChange={setChatFeedView}
          sendOutcome={chatSendOutcome}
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
    <div className="app-frame">
      <header className="mast">
        <div className="app-shell mast__inner">
          <div className="mast__identity">
            <svg
              className="mast__mark"
              width="34"
              height="34"
              viewBox="0 0 34 34"
              aria-hidden="true"
            >
              <rect width="34" height="34" rx="7" fill="currentColor" />
              <path
                d="M7 25h20m-15-3V10m5 12V10m5 12V10m-11-1h12"
                stroke="var(--brand-mark)"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
            <h1 className="mast__title">Super<span>Over</span></h1>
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
              onSessionChange={setSession}
              onContinueAsGuest={handleCloseAuth}
              onClose={handleCloseAuth}
              showDemoTools
            />
          </div>
        ) : (
          <>
            <Scoreboard state={displayedState} onRetry={handleRetry} />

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
                            : 'Ask'}
                    </button>
                  );
                })}
              </div>
            </nav>

            {/* Match-centre grid on desktop; single column on mobile/tablet */}
            <div
              className={layout.isDesktop ? 'match-centre-grid' : undefined}
            >
              <div
                id={layout.tabPanelId}
                role="tabpanel"
                aria-labelledby={layout.activeTabButtonId}
                className={layout.isDesktop ? 'match-centre-grid__main match-centre-panel' : 'match-centre-panel'}
              >
                {renderTabPanel()}
              </div>

              {layout.isDesktop ? (
                <aside
                  className="match-centre-sidebar"
                  aria-label="Predictions"
                >
                  {predictionsPanelNode}
                  <details className="demo">
                    <summary>Demo tools · Predictions</summary>
                    <div className="demo__body demo__body--single">{predictionTools}</div>
                  </details>
                </aside>
              ) : null}
            </div>

            {/* Demo tools panel stays full-width below the grid */}
            {activeTab === 'feed' ? (
              <details className="demo">
                <summary>
                  <span>Demo tools &amp; registry notes</span>
                </summary>
                <div className="demo__body">
                  {timelineControlsNode ?? (
                    <div className="demo__section">
                      <h3 className="demo__heading">Sequence diagnostics</h3>
                      <p className="demo__note tabular-nums">
                        {displayedState.hasSnapshot
                          ? `${displayedState.legalBalls} legal · Seq ${displayedState.lastAppliedCursor} · Scenario: ${scenarioValue}.`
                          : `No snapshot loaded · Scenario: ${scenarioValue}.`}
                      </p>
                    </div>
                  )}

                  <div className="demo__section">
                    <h3 className="demo__heading">Commentary fixture</h3>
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
                  </div>

                  <div className="demo__registry">
                    <h3 className="demo__heading">Registry notes</h3>
                    <ul>
                      <li>
                        P01–P03 · Over wire identity and opening window are open.
                        Predict cue reflects the demo fixture.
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
                  </div>
                </div>
              </details>
            ) : null}

            {activeTab !== 'feed' ? (
              <details className="demo">
                <summary>
                  <span>Demo tools &amp; registry notes</span>
                </summary>
                <div className="demo__body">
                  {activeTab === 'predictions' ? predictionTools : null}
                  {activeTab === 'chat' ? (
                    <div className="demo__section">
                      <h3 className="demo__heading">Chat fixture controls</h3>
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
                    </div>
                  ) : null}
                  {activeTab === 'ask' ? (
                    <div className="demo__section">
                      <h3 className="demo__heading">Ask fixture controls</h3>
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
                    </div>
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
