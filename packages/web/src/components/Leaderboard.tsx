import { useLayoutEffect, useRef } from 'react';
import type { DemoRank } from '../demo/predictionTimeline';
import {
  LEADERBOARD_FIXTURE_EMPTY,
  LEADERBOARD_FIXTURE_POPULATED,
  type LeaderboardView,
} from '../fan/predictionsFixtures';
import type { M4LeaderboardEntry } from '../m4/m4-api';
import type { M4FetchStatus } from '../m4/useM4Live';
import '../styles/predictions.css';

interface LeaderboardProps {
  readonly isSignedIn: boolean;
  readonly fanName?: string | undefined;
  readonly view?: LeaderboardView | undefined;
  readonly rankings?: readonly DemoRank[] | undefined;
  readonly pointsGains?: ReadonlyMap<string, number> | undefined;
  readonly previewRank?: number | null | undefined;
  /**
   * Live (non-demo) standings from the M4 leaderboard endpoint. When
   * `null` the live list has not loaded yet (or is unavailable); when an
   * array it fully replaces the fixture/`rankings` sources.
   */
  readonly liveRankings?: readonly M4LeaderboardEntry[] | null | undefined;
  /** Live fetch status; undefined keeps the demo (fixture) behavior. */
  readonly leaderboardStatus?: M4FetchStatus | undefined;
  /** Failure text from the last live leaderboard fetch (4xx/5xx/transport). */
  readonly leaderboardMessage?: string | null | undefined;
  /** Reload the live leaderboard (wired to the hook's refresh in live mode). */
  readonly onLeaderboardRetry?: (() => void) | undefined;
}

function withPreviewRank(
  rows: readonly (DemoRank | import('../fan/predictionsFixtures').LeaderboardEntry)[],
  targetRank: number,
  fanName: string | undefined,
): readonly DemoRank[] {
  const others: DemoRank[] = rows
    .filter((row) => row.isCurrentFan !== true)
    .map((row, index) => ({
      fanId: 'fanId' in row ? String(row.fanId) : `fixture-${index}-${row.fanName}`,
      fanName: row.fanName,
      points: row.points,
      rank: index + 1,
      isCurrentFan: false,
    }));
  const clamped = Math.max(1, Math.min(targetRank, others.length + 1));
  const before = others[clamped - 2];
  const after = others[clamped - 1];
  const upper = before ? before.points : (after ? after.points + 10 : 10);
  const lower = after ? after.points : 0;
  let points = Math.floor((upper + lower) / 2);
  if (before && points === upper) points = Math.max(0, upper - 1);
  const me: DemoRank = {
    fanId: 'preview-current-fan',
    fanName: fanName ?? 'You',
    points,
    rank: clamped,
    isCurrentFan: true,
  };
  others.splice(clamped - 1, 0, me);
  return others.map((row, index) => ({ ...row, rank: index + 1 }));
}

export function Leaderboard({
  isSignedIn,
  fanName,
  view = 'populated',
  rankings,
  pointsGains,
  previewRank = null,
  liveRankings,
  leaderboardStatus,
  leaderboardMessage,
  onLeaderboardRetry,
}: LeaderboardProps) {
  // Live mode is active when the live rows OR a live status is supplied. The
  // demo surface supplies neither, so it keeps the fixture/`rankings` behavior.
  const liveMode = liveRankings !== undefined || leaderboardStatus !== undefined;
  // Live rows are keyed by display name plus an occurrence number (1-based, in
  // the current render order). Rank-based keys collide when several fans tie
  // at the same rank, which made React render a duplicate/missing row; the
  // occurrence key stays stable and unique even for two fans with the same
  // display name. Backend IDs never reach the response, so they are not a key.
  const liveNameCounts = new Map<string, number>();
  const liveRows: readonly DemoRank[] = liveMode
    ? (liveRankings ?? []).map((row) => {
        const baseKey = row.name;
        const occurrence = (liveNameCounts.get(baseKey) ?? 0) + 1;
        liveNameCounts.set(baseKey, occurrence);
        return {
          fanId: `live-${baseKey}#${occurrence}`,
          fanName: row.name,
          points: row.points,
          rank: row.rank,
          isCurrentFan: false,
        };
      })
    : [];
  const leaderboardRef = useRef<HTMLDivElement>(null);
  const rowNodes = useRef(new Map<string, HTMLTableRowElement>());
  const previousRows = useRef(new Map<string, { top: number; rank: string | undefined }>());

  useLayoutEffect(() => {
    const reducedMotion = typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const leaderboard = leaderboardRef.current;
    const origin = leaderboard === null
      ? 0
      : leaderboard.getBoundingClientRect().top - leaderboard.scrollTop;
    const positions = new Map<string, { top: number; rank: string | undefined }>();
    const animations: Animation[] = [];
    for (const [fanId, row] of rowNodes.current) {
      const top = row.getBoundingClientRect().top - origin;
      const rank = row.dataset.rank;
      const previous = previousRows.current.get(fanId);
      positions.set(fanId, { top, rank });
      if (!reducedMotion && previous && previous.top !== top &&
        typeof row.animate === 'function') {
        animations.push(row.animate(
          [{ transform: `translateY(${previous.top - top}px)` }, { transform: 'translateY(0)' }],
          { duration: 400, easing: 'ease-out' },
        ));
      }
      if (!reducedMotion && previous && previous.rank !== rank && typeof row.animate === 'function' &&
        row.classList.contains('leaderboard-table__row--current')) {
          for (const cell of row.cells) {
            animations.push(cell.animate(
              [{ backgroundColor: 'var(--redline-row-flash, var(--accent-crimson-tint))' }, { backgroundColor: 'var(--redline-row-own, var(--wash))' }],
              { duration: 400, easing: 'ease-out' },
            ));
          }
      }
    }
    previousRows.current = positions;
    return () => animations.forEach((animation) => animation.cancel());
  }, [rankings, liveRankings, view, previewRank, isSignedIn, fanName]);

  const baseRows = view === 'populated'
    ? (rankings ?? LEADERBOARD_FIXTURE_POPULATED)
    : LEADERBOARD_FIXTURE_EMPTY;
  const leaderboardRows = liveMode
    ? liveRows
    : previewRank !== null && baseRows.length > 0
      ? withPreviewRank(baseRows, previewRank, fanName)
      : baseRows;
  const effectiveIsSignedIn = isSignedIn || previewRank !== null;
  const personalFan = effectiveIsSignedIn
    ? leaderboardRows.find((row) => row.isCurrentFan && row.rank > 3)
    : undefined;
  const displayedRows = personalFan === undefined
    ? leaderboardRows
    : [...leaderboardRows.filter((row) => row.rank <= 3), personalFan,
      ...leaderboardRows.filter((row) => row.rank > 3 && row !== personalFan)];
  return (
    <section
      className="leaderboard"
      aria-label="Leaderboard"
      aria-busy={liveMode && leaderboardStatus === 'loading' ? true : undefined}
    >
      {leaderboardStatus === 'error' || leaderboardStatus === 'unavailable' ? (
        <div className="standings-empty" role="alert">
          <strong>Standings unavailable</strong>
          {leaderboardMessage && <p>{leaderboardMessage}</p>}
          {onLeaderboardRetry && (
            <button type="button" className="btn btn--secondary" onClick={onLeaderboardRetry}>
              Retry standings
            </button>
          )}
        </div>
      ) : liveMode && (liveRankings == null || leaderboardStatus === 'idle') ? (
        <div className="standings-empty" aria-live="polite">Loading standings…</div>
      ) : leaderboardRows.length === 0 ? (
        <div
          className="standings-empty"
          data-testid="leaderboard-empty"
        >
          <strong>No rankings yet</strong>
          <p>
            {liveMode || rankings !== undefined ? 'Fans appear after their first accepted prediction.' : 'Standings will appear once predictions for a completed over are settled.'}
          </p>
        </div>
      ) : (
        <div
          ref={leaderboardRef}
          className={`leaderboard-table-wrap leaderboard-table-wrap--demo`}
          tabIndex={0}
          role="region"
          aria-label="Match standings"
        >
          <table className="leaderboard-table" data-testid="leaderboard-table">
            <caption className="sr-only">Match leaderboard</caption>
            <thead>
              <tr>
                <th scope="col" className="leaderboard-table__rank">
                  Rank
                </th>
                <th scope="col" className="leaderboard-table__fan">
                  Fan
                </th>
                <th scope="col" className="leaderboard-table__points">
                  Points
                </th>
              </tr>
            </thead>
            <tbody>
              {displayedRows.map((entry) => {
                const isYou = effectiveIsSignedIn && entry.isCurrentFan === true;
                const displayName = isYou && fanName ? fanName : entry.fanName;
                const fanId = 'fanId' in entry ? String(entry.fanId) : `fixture-${entry.fanName}`;
                const gain = pointsGains?.get(fanId);
                const rowClass = isYou
                  ? 'leaderboard-table__row--current'
                  : undefined;
                return (
                  <tr
                    key={fanId}
                    className={rowClass}
                    data-rank={entry.rank}
                    ref={(row) => {
                      if (row) {
                        rowNodes.current.set(fanId, row);
                      } else {
                        rowNodes.current.delete(fanId);
                      }
                    }}
                  >
                    <td className="leaderboard-table__rank tabular-nums">
                      {entry.rank}
                    </td>
                    <td className="leaderboard-table__fan">
                      <span className="leaderboard-initials" aria-hidden="true">
                        {displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
                      </span>
                      <span className="leaderboard-fan-name">{displayName}</span>
                      {isYou ? (
                        <span className="leaderboard-you-marker"> (You)</span>
                      ) : null}
                    </td>
                    <td className="leaderboard-table__points tabular-nums">
                      {gain !== undefined && (
                        <span className="leaderboard-gain" aria-label={'Gained ' + gain + ' points'}>▲ +{gain}</span>
                      )}
                      {entry.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
