import { useLayoutEffect, useRef } from 'react';
import type { DemoRank } from '../demo/predictionTimeline';
import {
  LEADERBOARD_FIXTURE_EMPTY,
  LEADERBOARD_FIXTURE_POPULATED,
  type LeaderboardView,
} from '../fan/predictionsFixtures';
import '../styles/predictions.css';

interface LeaderboardProps {
  readonly isSignedIn: boolean;
  readonly fanName?: string | undefined;
  readonly view?: LeaderboardView | undefined;
  readonly rankings?: readonly DemoRank[] | undefined;
  readonly pointsGains?: ReadonlyMap<string, number> | undefined;
  readonly previewRank?: number | null | undefined;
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
}: LeaderboardProps) {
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
  }, [rankings, view]);

  const baseRows = view === 'populated'
    ? (rankings ?? LEADERBOARD_FIXTURE_POPULATED)
    : LEADERBOARD_FIXTURE_EMPTY;
  const leaderboardRows = previewRank !== null && baseRows.length > 0
    ? withPreviewRank(baseRows, previewRank, fanName)
    : baseRows;
  const effectiveIsSignedIn = isSignedIn || previewRank !== null;
  const pinnedFan = rankings === undefined && previewRank === null
    ? undefined
    : leaderboardRows.find((row) => row.isCurrentFan && row.rank > 5);
  const displayedRows = pinnedFan === undefined
    ? leaderboardRows
    : [...leaderboardRows.filter((row) => row !== pinnedFan), pinnedFan];
  return (
    <section className="leaderboard" aria-label="Leaderboard">
      {view === 'empty' || leaderboardRows.length === 0 ? (
        <div
          className="standings-empty"
          data-testid="leaderboard-empty"
        >
          <strong>No rankings yet</strong>
          <p>
            {rankings === undefined ? 'Standings will appear once predictions for a completed over are settled.' : 'Fans appear after their first accepted prediction.'}
          </p>
        </div>
      ) : (
        <div
          ref={rankings === undefined ? undefined : leaderboardRef}
          className={`leaderboard-table-wrap${rankings === undefined ? '' : ' leaderboard-table-wrap--demo'}${pinnedFan === undefined ? '' : ' leaderboard-table-wrap--pinned'}`}
          tabIndex={rankings === undefined ? undefined : 0}
          role={rankings === undefined ? undefined : 'region'}
          aria-label={rankings === undefined ? undefined : 'Match standings'}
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
                const fanId = 'fanId' in entry ? String(entry.fanId) : undefined;
                const gain = fanId === undefined ? undefined : pointsGains?.get(fanId);
                const pinned = entry === pinnedFan;
                const rowClass = isYou
                  ? `leaderboard-table__row--current${pinned ? ' leaderboard-table__row--pinned' : ''}`
                  : undefined;
                return (
                  <tr
                    key={fanId ?? `${entry.rank}-${entry.fanName}`}
                    className={rowClass}
                    data-rank={entry.rank}
                    ref={fanId === undefined ? undefined : (row) => {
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
                      {rankings !== undefined && (
                        <span className="leaderboard-initials" aria-hidden="true">
                          {displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
                        </span>
                      )}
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
