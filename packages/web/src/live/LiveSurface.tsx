import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { navigateToRoute } from '../router';
import { AskPanel } from '../components/AskPanel';
import { AuthView } from '../components/AuthView';
import { BallFeed } from '../components/BallFeed';
import { ChatPanel } from '../components/ChatPanel';
import { ConnectionBadge } from '../components/ConnectionBadge';
import {
  chooseDeliveryVariant,
  ImpactDelivery,
  type DeliveryVariant,
} from '../components/ImpactDelivery';
import { Leaderboard } from '../components/Leaderboard';
import { PredictionsPanel } from '../components/PredictionsPanel';
import { Scoreboard } from '../components/Scoreboard';
import '../styles/redline.css';
import {
  createLiveTransport,
  resolveLiveTransportOptions,
} from '../live-transport';
import { createMatchConnection, createSeededRng } from '../connection';
import { GUEST_SESSION, type FanSession } from '../fan/authFixtures';
import { formatOvers, formatRunRate, initialScoreboardState } from '../reducer';
import type { Clock, OnlineEvents, ScoreboardState } from '../types';
import { useMatchCentreLayout, type MatchCentreTab } from '../hooks/useMatchCentreLayout';
import { m4BoundaryKey, m4StartedOvers, useM4Live } from '../m4/useM4Live';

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
  const [chatDraft, setChatDraft] = useState('');
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [session, setSession] = useState<FanSession>(GUEST_SESSION);
  const [liveState, setLiveState] = useState<ScoreboardState>(() =>
    initialScoreboardState(),
  );

  const liveSessionRef = useRef<{
    readonly controller: ReturnType<typeof createMatchConnection>;
  } | null>(null);

  const transportConfig = useMemo(() => resolveLiveTransportOptions({
    apiBaseUrl: import.meta.env.VITE_API_BASE_URL,
    matchId: import.meta.env.VITE_MATCH_ID,
    development: import.meta.env.DEV,
    origin: window.location.origin,
  }), []);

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

  const handleOpenAuth = useCallback(() => setIsAuthOpen(true), []);
  const handleCloseAuth = useCallback(() => setIsAuthOpen(false), []);

  const isSignedIn = session.status === 'signed-in';
  const fanName = session.status === 'signed-in' ? session.user.name : undefined;
  const fanToken = isSignedIn ? session.token : undefined;

  // Drop the signed-in session back to guest when the M4 backend reports the
  // bearer token is no longer valid (existing expiry/logout flow).
  const handleM4AuthExpired = useCallback(() => {
    setSession(GUEST_SESSION);
  }, []);

  const m4Key = useMemo(() => m4BoundaryKey({
    innings: liveState.innings,
    runs: liveState.runs,
    wickets: liveState.wickets,
    legalBalls: liveState.legalBalls,
    startedOvers: m4StartedOvers(liveState.chatBalls ?? liveState.balls),
    target: liveState.target,
  }), [
    liveState.innings,
    liveState.runs,
    liveState.wickets,
    liveState.legalBalls,
    liveState.chatBalls,
    liveState.balls,
    liveState.target,
  ]);

  const m4Live = useM4Live({
    apiBaseUrl: transportConfig.apiBaseUrl,
    matchId: transportConfig.matchId,
    token: fanToken,
    hasSnapshot: liveState.hasSnapshot,
    boundaryKey: m4Key,
    connectionStatus: liveState.connectionStatus,
    onAuthExpired: handleM4AuthExpired,
  });

  const layout = useMatchCentreLayout('feed', true);

  const snapshotError = liveState.loadStatus === 'error' && !liveState.hasSnapshot;

  const predictionsPanelNode = (
    <PredictionsPanel
      isSignedIn={isSignedIn}
      fanName={fanName}
      onRequestAuth={handleOpenAuth}
      live={snapshotError
        ? {
            ...m4Live,
            predictionsStatus: 'error',
            predictionsMessage: 'Predictions are currently offline.',
            current: null,
            refresh: handleRetry,
          }
        : m4Live}
      matchId={transportConfig.matchId}
      fanToken={fanToken}
    />
  );

  const activeTab = layout.activeTab;

  const renderTabPanel = () => {
    if (activeTab === 'feed') {
      return (
        <BallFeed
          state={liveState}
          disableCommentary={true}
          onRetry={handleRetry}
        />
      );
    }
    if (activeTab === 'predictions') {
      return predictionsPanelNode;
    }
    if (activeTab === 'chat') {
      return (
        <ChatPanel
          draft={chatDraft}
          onDraftChange={setChatDraft}
          timeline={{
            deliveries: liveState.chatBalls ?? liveState.balls,
            connected: liveState.connectionStatus === 'connected',
            reconnecting: liveState.connectionStatus === 'reconnecting',
            loading: liveState.loadStatus === 'loading' && !liveState.hasSnapshot,
            error: liveState.loadStatus === 'error',
            retry: handleRetry,
          }}
          isSignedIn={isSignedIn}
          fanName={fanName}
          onRequestAuth={handleOpenAuth}
        />
      );
    }
    if (activeTab === 'ask') {
      return (
        <AskPanel
          isSignedIn={isSignedIn}
          onRequestAuth={handleOpenAuth}
        />
      );
    }
    if (activeTab === 'leaderboard') {
      return (
        <Leaderboard
          isSignedIn={isSignedIn}
          fanName={fanName}
          liveRankings={m4Live.leaderboard}
          leaderboardStatus={liveState.loadStatus === 'error' && !liveState.hasSnapshot
            ? 'unavailable'
            : m4Live.leaderboardStatus}
          leaderboardMessage={m4Live.leaderboardMessage}
          onLeaderboardRetry={liveState.hasSnapshot ? m4Live.refresh : handleRetry}
        />
      );
    }
    return null;
  };

  const lastBall = liveState.balls.at(-1);
  const lastSeenSeqRef = useRef<number | null>(null);
  const [liveBoundary, setLiveBoundary] = useState<{
    readonly seq: number;
    readonly variant: DeliveryVariant;
    readonly animate: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    if (!liveState.hasSnapshot) {
      lastSeenSeqRef.current = null;
      setLiveBoundary(null);
      return;
    }
    const seq = lastBall?.seq ?? 0;
    const prevSeq = lastSeenSeqRef.current;
    lastSeenSeqRef.current = seq;
    if (!lastBall) {
      setLiveBoundary(null);
      return;
    }
    if (seq === prevSeq) return;
    const variant = chooseDeliveryVariant(lastBall);
    if (!variant) {
      setLiveBoundary(null);
      return;
    }
    setLiveBoundary({ seq, variant, animate: prevSeq !== null && seq > prevSeq });
  }, [liveState.hasSnapshot, lastBall?.seq, lastBall]);

  return (
    <div className="app-frame redline-demo">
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
            <a className="btn btn--ghost route-switch" onClick={navigateToRoute} href="/demo">Demo</a>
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
              apiBaseUrl={transportConfig.apiBaseUrl}
              onSessionChange={setSession}
              onContinueAsGuest={handleCloseAuth}
              onClose={handleCloseAuth}
            />
          </div>
        ) : (
          <>
            <Scoreboard state={liveState} onRetry={handleRetry} />
            <ImpactDelivery
              ball={lastBall}
              wickets={liveState.wickets}
              variant={liveBoundary?.seq === lastBall?.seq ? liveBoundary?.variant : undefined}
              animate={liveBoundary?.animate === true}
              preview={false}
              playbackKey={lastBall?.seq ?? 0}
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
                            : tab === 'ask'
                              ? 'Ask'
                              : 'Leaderboard'}
                    </button>
                  );
                })}
              </div>
            </nav>

            <div
              id={layout.tabPanelId}
              role="tabpanel"
              aria-labelledby={layout.activeTabButtonId}
              className="match-centre-panel"
            >
              {renderTabPanel()}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
