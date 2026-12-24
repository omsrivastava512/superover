import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AskPanel } from './components/AskPanel';
import { AuthView } from './components/AuthView';
import { BallFeed } from './components/BallFeed';
import { ChatPanel } from './components/ChatPanel';
import { ConnectionBadge } from './components/ConnectionBadge';
import { PredictionsPanel } from './components/PredictionsPanel';
import { Scoreboard } from './components/Scoreboard';
import {
  createMatchConnection,
  createSeededRng,
  type MatchConnectionController,
} from './connection';
import { GUEST_SESSION, type FanSession } from './fan/authFixtures';
import { NEXT_OVER_CONTEXT } from './fan/predictionsFixtures';
import {
  createDemoTransports,
  createScenarioState,
  parseScenario,
  type DemoTransports,
} from './fixtures';
import { createLiveTransport, parseTransportConfig } from './live-transport';
import { formatOvers, formatRunRate, initialScoreboardState } from './reducer';
import type {
  Clock,
  OnlineEvents,
  ScenarioName,
  ScoreboardState,
} from './types';

export interface AppProps {
  readonly scenario?: ScenarioName | undefined;
}

type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'krikbuzz-theme';

function resolveInitialTheme(search: string): ThemeMode {
  const param = new URLSearchParams(search).get('theme')?.trim().toLowerCase();
  if (param === 'light' || param === 'dark') {
    return param;
  }

  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch {
    // Ignore storage access errors in restricted environments.
  }

  return 'light';
}

type MatchCentreTab = 'feed' | 'predictions' | 'chat' | 'ask';

interface InitialViewRoute {
  readonly tab: MatchCentreTab;
  readonly authOpen: boolean;
}

interface LiveSession {
  readonly demo: DemoTransports | null;
  readonly controller: MatchConnectionController;
}

const MATCH_CENTRE_TABS: readonly {
  readonly id: MatchCentreTab;
  readonly label: string;
}[] = [
  { id: 'feed', label: 'Live Feed' },
  { id: 'predictions', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
];

const TAB_IDS: readonly MatchCentreTab[] = MATCH_CENTRE_TABS.map((tab) => tab.id);

function parseInitialViewRoute(search: string): InitialViewRoute {
  const params = new URLSearchParams(search);
  const raw = (params.get('view') ?? params.get('tab') ?? '').trim().toLowerCase();

  if (raw === 'auth') {
    return { tab: 'feed', authOpen: true };
  }

  if (
    raw === 'feed' ||
    raw === 'predictions' ||
    raw === 'chat' ||
    raw === 'ask'
  ) {
    return { tab: raw, authOpen: false };
  }

  return { tab: 'feed', authOpen: false };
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

export function App({ scenario }: AppProps) {
  const navBaseId = useId();
  const panelId = `${navBaseId}-panel`;
  const predictionCueId = `${navBaseId}-predict-cue`;

  const activeScenario: ScenarioName = useMemo(
    () => scenario ?? parseScenario(window.location.search),
    [scenario],
  );

  const transportConfig = useMemo(
    () =>
      scenario === undefined
        ? parseTransportConfig(window.location.search)
        : { mode: 'fixture' as const, apiBaseUrl: '' },
    [scenario],
  );
  const isRealLiveTransport = transportConfig.mode === 'live';

  const initialRoute = useMemo(
    () => parseInitialViewRoute(window.location.search),
    [],
  );

  const [theme, setTheme] = useState<ThemeMode>(() =>
    resolveInitialTheme(window.location.search),
  );
  const [activeTab, setActiveTab] = useState<MatchCentreTab>(initialRoute.tab);
  const [isAuthOpen, setIsAuthOpen] = useState<boolean>(initialRoute.authOpen);
  const [session, setSession] = useState<FanSession>(GUEST_SESSION);
  const [delayedCommentary, setDelayedCommentary] = useState(false);

  const [recoveredFromError, setRecoveredFromError] = useState(false);
  const [liveGeneration, setLiveGeneration] = useState(0);
  const [liveState, setLiveState] = useState<ScoreboardState>(() =>
    initialScoreboardState(),
  );
  const [actionNote, setActionNote] = useState<string>(
    'Live demo active. Step through seq 13–16 or test reconnect.',
  );

  const liveSessionRef = useRef<LiveSession | null>(null);
  const tabButtonRefs = useRef<Partial<Record<MatchCentreTab, HTMLButtonElement | null>>>({});

  const isLiveMode =
    isRealLiveTransport ||
    activeScenario === 'live' ||
    (activeScenario === 'error' && recoveredFromError);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    setRecoveredFromError(false);
  }, [activeScenario]);

  useEffect(() => {
    if (!isLiveMode) {
      liveSessionRef.current = null;
      return;
    }

    const demo = isRealLiveTransport ? null : createDemoTransports();
    const transport = isRealLiveTransport
      ? createLiveTransport({
          apiBaseUrl: transportConfig.apiBaseUrl,
          matchId: 'demo',
        })
      : demo!.transport;
    const controller = createMatchConnection({
      transport,
      clock: browserClock,
      rng: createSeededRng(42),
      onlineEvents: browserOnlineEvents,
    });

    const sessionHandle: LiveSession = { demo, controller };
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
  }, [isLiveMode, isRealLiveTransport, transportConfig.apiBaseUrl, liveGeneration]);

  const displayedState = useMemo(() => {
    if (isLiveMode) {
      return liveState;
    }
    return createScenarioState(activeScenario);
  }, [isLiveMode, liveState, activeScenario]);

  const handleRetry = () => {
    if (activeScenario === 'error' && !recoveredFromError) {
      setRecoveredFromError(true);
      return;
    }
    liveSessionRef.current?.controller.retry();
  };

  const handleCommitNextBall = () => {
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
  };

  const handleDisconnect = () => {
    const live = liveSessionRef.current;
    if (live === null || live.demo === null) {
      return;
    }
    const cursor = live.controller.getState().lastAppliedCursor;
    live.demo.disconnect();
    setActionNote(
      `Disconnected socket. Reconnecting from cursor ${cursor}.`,
    );
  };

  const handleInjectDuplicate14 = () => {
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
  };

  const handleReset = () => {
    setLiveGeneration((prev) => prev + 1);
    setActionNote('Timeline reset to snapshot seq 12.');
  };

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentTab: MatchCentreTab,
  ) => {
    const currentIndex = TAB_IDS.indexOf(currentTab);
    let nextTab: MatchCentreTab | undefined;

    if (event.key === 'ArrowRight') {
      nextTab = TAB_IDS[(currentIndex + 1) % TAB_IDS.length];
    } else if (event.key === 'ArrowLeft') {
      nextTab = TAB_IDS[(currentIndex - 1 + TAB_IDS.length) % TAB_IDS.length];
    } else if (event.key === 'Home') {
      nextTab = TAB_IDS[0];
    } else if (event.key === 'End') {
      nextTab = TAB_IDS[TAB_IDS.length - 1];
    }

    if (nextTab === undefined) {
      return;
    }

    event.preventDefault();
    setActiveTab(nextTab);
    tabButtonRefs.current[nextTab]?.focus();
  };

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage write errors in restricted environments.
      }
      return next;
    });
  };

  const handleOpenAuth = () => {
    setIsAuthOpen(true);
  };

  const handleCloseAuth = () => {
    setIsAuthOpen(false);
  };

  const isSignedIn = session.status === 'signed-in';
  const fanName = session.status === 'signed-in' ? session.user.name : undefined;

  const activeTabButtonId = `${navBaseId}-tab-${activeTab}`;

  const timelineControlsNode =
    activeScenario === 'live' && !isRealLiveTransport ? (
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
            <h1 className="mast__title">
              Krikbuzz <span>Live</span>
            </h1>
          </div>

          <div className="mast__controls">
            <button
              type="button"
              className="btn btn--ghost theme-toggle"
              aria-pressed={theme === 'dark'}
              aria-label={
                theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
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
              className="card compact-score-bar"
              aria-label="Live score summary"
              data-testid="compact-score-bar"
            >
              {displayedState.hasSnapshot ? (
                <div className="compact-score-bar__metrics">
                  <span
                    className="compact-score-bar__score tabular-nums"
                    data-testid="compact-score-value"
                  >
                    {displayedState.runs}/{displayedState.wickets}
                  </span>
                  <span className="compact-score-bar__meta tabular-nums">
                    {formatOvers(displayedState.legalBalls)} ov
                  </span>
                  <span className="compact-score-bar__meta tabular-nums">
                    RR {formatRunRate(displayedState.runs, displayedState.legalBalls)}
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
            />
          </div>
        ) : (
          <>
            <Scoreboard state={displayedState} onRetry={handleRetry} />

            <nav aria-label="Match centre" className="match-centre-nav">
              <div
                className="match-centre-tabs"
                role="tablist"
                aria-label="Match centre views"
              >
                {MATCH_CENTRE_TABS.map((tab) => {
                  const isSelected = activeTab === tab.id;
                  const isPredictTab = tab.id === 'predictions';
                  return (
                    <button
                      key={tab.id}
                      ref={(element) => {
                        tabButtonRefs.current[tab.id] = element;
                      }}
                      id={`${navBaseId}-tab-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      aria-controls={panelId}
                      aria-describedby={
                        isPredictTab && !isRealLiveTransport ? predictionCueId : undefined
                      }
                      tabIndex={isSelected ? 0 : -1}
                      className={`match-centre-tab${
                        isSelected ? ' match-centre-tab--active' : ''
                      }`}
                      onClick={() => setActiveTab(tab.id)}
                      onKeyDown={(event) => handleTabKeyDown(event, tab.id)}
                    >
                      {tab.label}
                      {isPredictTab && !isRealLiveTransport ? (
                        <span className="nav-signal" aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
              {!isRealLiveTransport ? (
                <span className="sr-only" id={predictionCueId}>
                  Demo fixture: Over {NEXT_OVER_CONTEXT.targetOver} prediction open
                </span>
              ) : null}
            </nav>

            <div
              id={panelId}
              role="tabpanel"
              aria-labelledby={activeTabButtonId}
              className="match-centre-panel"
            >
              {activeTab === 'feed' ? (
                <BallFeed
                  state={displayedState}
                  delayedCommentary={delayedCommentary}
                  disableCommentary={isRealLiveTransport}
                  onRetry={handleRetry}
                  clock={browserClock}
                />
              ) : null}

              {activeTab === 'predictions' ? (
                <PredictionsPanel
                  isSignedIn={isSignedIn}
                  fanName={fanName}
                  onRequestAuth={handleOpenAuth}
                  currentOver={
                    displayedState.hasSnapshot
                      ? Math.floor(displayedState.legalBalls / 6) + 1
                      : undefined
                  }
                  matchId={displayedState.matchId ?? undefined}
                  demoTimelineSlot={timelineControlsNode}
                />
              ) : null}

              {activeTab === 'chat' ? (
                <ChatPanel
                  isSignedIn={isSignedIn}
                  fanName={fanName}
                  onRequestAuth={handleOpenAuth}
                  demoTimelineSlot={timelineControlsNode}
                />
              ) : null}

              {activeTab === 'ask' ? (
                <AskPanel
                  isSignedIn={isSignedIn}
                  onRequestAuth={handleOpenAuth}
                />
              ) : null}
            </div>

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
                          ? `${displayedState.legalBalls} legal · Seq ${displayedState.lastAppliedCursor} · Scenario: ${activeScenario}.`
                          : `No snapshot loaded · Scenario: ${activeScenario}.`}
                      </p>
                    </div>
                  )}

                  {isRealLiveTransport ? (
                    <div className="demo__section">
                      <h3 className="demo__heading">Live commentary</h3>
                      <p className="demo__note">
                        Disabled in live mode until the AI commentary slice lands
                        (A01–A12 open). Fixture commentary is never shown as live.
                      </p>
                    </div>
                  ) : (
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
                  )}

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

            {activeTab !== 'feed' &&
            activeTab !== 'predictions' &&
            activeTab !== 'chat' &&
            timelineControlsNode !== null ? (
              <details className="demo">
                <summary>
                  <span>Demo tools &amp; registry notes</span>
                </summary>
                <div className="demo__body demo__body--single">{timelineControlsNode}</div>
              </details>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
