import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AskPanel } from '../components/AskPanel';
import { AuthView } from '../components/AuthView';
import { BallFeed } from '../components/BallFeed';
import { ChatPanel } from '../components/ChatPanel';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { PredictionsPanel } from '../components/PredictionsPanel';
import { Scoreboard } from '../components/Scoreboard';
import {
  createLiveTransport,
  DEFAULT_API_BASE_URL,
  DEFAULT_LIVE_MATCH_ID,
  type LiveTransportOptions,
} from '../live-transport';
import { createMatchConnection, createSeededRng } from '../connection';
import { GUEST_SESSION, type FanSession } from '../fan/authFixtures';
import { formatOvers, formatRunRate, initialScoreboardState } from '../reducer';
import type { Clock, OnlineEvents, ScoreboardState } from '../types';

type MatchCentreTab = 'feed' | 'predictions' | 'chat' | 'ask';
type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'krikbuzz-theme';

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

export function LiveSurface() {
  const navBaseId = useId();
  const panelId = `${navBaseId}-panel`;

  const [theme, setTheme] = useState<ThemeMode>(() => resolveInitialTheme());
  const [activeTab, setActiveTab] = useState<MatchCentreTab>('feed');
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [session, setSession] = useState<FanSession>(GUEST_SESSION);
  const [liveState, setLiveState] = useState<ScoreboardState>(() =>
    initialScoreboardState(),
  );

  const liveSessionRef = useRef<{
    readonly controller: ReturnType<typeof createMatchConnection>;
  } | null>(null);
  const tabButtonRefs = useRef<Partial<Record<MatchCentreTab, HTMLButtonElement | null>>>({});

  const transportConfig = useMemo<LiveTransportOptions>(() => ({
    apiBaseUrl: DEFAULT_API_BASE_URL,
    matchId: DEFAULT_LIVE_MATCH_ID,
  }), []);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const transport = createLiveTransport(transportConfig);
    const controller = createMatchConnection({
      transport,
      clock: browserClock,
      rng: createSeededRng(42),
      onlineEvents: browserOnlineEvents,
    });

    liveSessionRef.current = { controller };

    setLiveState(controller.getState());
    const unsubscribe = controller.subscribe((nextState) => {
      setLiveState(nextState);
    });

    controller.start();

    return () => {
      unsubscribe();
      controller.dispose();
      liveSessionRef.current = null;
    };
  }, [transportConfig.apiBaseUrl, transportConfig.matchId]);

  const handleRetry = useCallback(() => {
    liveSessionRef.current?.controller.retry();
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

  const activeTabButtonId = `${navBaseId}-tab-${activeTab}`;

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
              {liveState.hasSnapshot ? (
                <div className="compact-score-bar__metrics">
                  <strong
                    className="compact-score-bar__score tabular-nums"
                    data-testid="compact-score-value"
                  >
                    {liveState.runs}/{liveState.wickets}
                  </strong>
                  <span className="compact-score-bar__meta tabular-nums">
                    {formatOvers(liveState.legalBalls)} ov · RR{' '}
                    {formatRunRate(liveState.runs, liveState.legalBalls)}
                  </span>
                </div>
              ) : (
                <p className="compact-score-bar__fallback">
                  {liveState.loadStatus === 'error'
                    ? 'Score unavailable'
                    : 'Loading match score…'}
                </p>
              )}
              <ConnectionBadge
                connectionStatus={liveState.connectionStatus}
                loadStatus={liveState.loadStatus}
                lastConfirmedScore={
                  liveState.hasSnapshot
                    ? `${liveState.runs}/${liveState.wickets}`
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
            <Scoreboard state={liveState} onRetry={handleRetry} />

            <nav aria-label="Match centre" className="match-centre-nav">
              <div
                className="match-centre-tabs"
                role="tablist"
                aria-label="Match centre views"
              >
                {MATCH_CENTRE_TABS.map((tab) => {
                  const isSelected = activeTab === tab.id;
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
                      tabIndex={isSelected ? 0 : -1}
                      className={`match-centre-tab${
                        isSelected ? ' match-centre-tab--active' : ''
                      }`}
                      onClick={() => setActiveTab(tab.id)}
                      onKeyDown={(event) => {
                        const currentIndex = TAB_IDS.indexOf(tab.id);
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
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </nav>

            <div
              id={panelId}
              role="tabpanel"
              aria-labelledby={activeTabButtonId}
              className="match-centre-panel"
            >
              {activeTab === 'feed' ? (
                <BallFeed
                  state={liveState}
                  disableCommentary={true}
                  onRetry={handleRetry}
                />
              ) : null}

              {activeTab === 'predictions' ? (
                <PredictionsPanel
                  isSignedIn={isSignedIn}
                  fanName={fanName}
                  onRequestAuth={handleOpenAuth}
                  legalBalls={
                    liveState.hasSnapshot
                      ? liveState.legalBalls
                      : undefined
                  }
                  wickets={
                    liveState.hasSnapshot
                      ? liveState.wickets
                      : undefined
                  }
                  matchId={liveState.matchId ?? undefined}
                />
              ) : null}

              {activeTab === 'chat' ? (
                <ChatPanel
                  isSignedIn={isSignedIn}
                  fanName={fanName}
                  onRequestAuth={handleOpenAuth}
                />
              ) : null}

              {activeTab === 'ask' ? (
                <AskPanel
                  isSignedIn={isSignedIn}
                  onRequestAuth={handleOpenAuth}
                />
              ) : null}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
