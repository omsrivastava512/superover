import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DemoSurface } from '../src/demo/DemoSurface';
import { chooseBoundary } from '../src/demo/ImpactDelivery';
import { rankDemoFans, settleDemoPicks, type DemoPick } from '../src/demo/predictionTimeline';
import { DEMO_CHASE_TARGET, getDemoDeliveries } from '../src/fixtures';

afterEach(cleanup);

describe('Fixture broadcast demo', () => {
  it('presents all seven motion previews and keeps the Impact panel on Leaderboard', async () => {
    render(<DemoSurface scenario="live" />);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Connected'));
    fireEvent.click(screen.getByText('Demo tools'));
    const impact = screen.getByRole('region', { name: 'Last delivery' });

    const variants = [
      ['Boundary skid', 'skid', 'Four'],
      ['Shallow bounce', 'shallow', 'Four'],
      ['Late bounce', 'late', 'Four'],
      ['Flat diagonal', 'flat', 'Six'],
      ['Southeast loft', 'southeast', 'Six'],
      ['Out of the park', 'out', 'Six'],
      ['Northeast loft', 'northeast', 'Six'],
    ];
    for (const [label, variant, outcome] of variants) {
      fireEvent.click(within(screen.getByRole('group', { name: 'Boundary motion previews' })).getByRole('button', { name: label! }));
      expect(impact).toHaveAttribute('data-variant', variant);
      expect(within(impact).getByRole('heading')).toHaveTextContent(outcome!);
      expect(impact.querySelector('svg')).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole('tab', { name: 'Leaderboard' }));
    expect(screen.getByRole('region', { name: 'Last delivery' })).toBe(impact);
    expect(screen.getByRole('region', { name: 'Leaderboard' })).toBeInTheDocument();
  });

  it('can select each boundary variant and treats extras separately from bat runs', () => {
    const ball = { seq: 1, deliveryType: 'legal', runsDelta: 4, wicketDelta: 0, label: 'Four' } as const;
    expect([0, .4, .8].map((value) => chooseBoundary(ball, () => value)?.shot.id))
      .toEqual(['skid', 'shallow', 'late']);
    expect([0, .3, .6, .9].map((value) => chooseBoundary({ ...ball, runsDelta: 6 }, () => value)?.shot.id))
      .toEqual(['flat', 'southeast', 'out', 'northeast']);
    expect(chooseBoundary({ ...ball, deliveryType: 'wide' })).toBeUndefined();
    expect(chooseBoundary({ ...ball, deliveryType: 'no-ball', runsDelta: 5, batRuns: 4 }, () => 0)?.runs).toBe(4);
  });

  it('moves into a chase on the same hero and starts a clean ranking for the next match', async () => {
    render(<DemoSurface scenario="live" />);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Connected'));
    fireEvent.click(screen.getByText('Demo tools'));
    const next = screen.getByRole('button', { name: 'Commit Next Ball' });
    for (let ball = 0; ball < 25; ball += 1) fireEvent.click(next);
    expect(await screen.findByTestId('target-value')).toHaveTextContent(String(DEMO_CHASE_TARGET));
    expect(screen.getByTestId('score-value')).toHaveTextContent('1/0');
    expect(screen.getByTestId('balls-remaining-value')).toHaveTextContent('29');
    expect(screen.getByRole('region', { name: 'Scoreboard' })).toHaveTextContent('off 29 balls.');
    for (let ball = 0; ball < 15; ball += 1) fireEvent.click(next);
    expect(screen.getByRole('region', { name: 'Scoreboard' })).toHaveTextContent('Bengaluru won the chase.');
    fireEvent.click(screen.getByRole('button', { name: 'Start next match' }));
    await waitFor(() => expect(screen.getByTestId('score-value')).toHaveTextContent('10/1'));
    fireEvent.click(screen.getByRole('tab', { name: 'Leaderboard' }));
    expect(screen.getByTestId('leaderboard-empty')).toBeInTheDocument();
  });

  it('settles the same over independently across innings and ranks accepted picks at zero', () => {
    const first: DemoPick = { matchCycle: 1, innings: 1, over: 2, fanId: 'a', fanName: 'Fan A', bucket: '6-10' };
    const second: DemoPick = { ...first, innings: 2, fanId: 'b', fanName: 'Fan B', bucket: '0-5' };
    const picks = [first, second];
    const results = settleDemoPicks(picks, getDemoDeliveries(51), false, 2);
    expect(results).toEqual([
      { ...first, kind: 'settled', atSeq: 17, runs: 10, points: 10 },
      { ...second, kind: 'settled', atSeq: 48, runs: 17, points: 0 },
    ]);
    expect(rankDemoFans(picks, [], 'b', false).map(({ fanId, points }) => [fanId, points]))
      .toEqual([['a', 0], ['b', 0]]);
    expect(rankDemoFans(picks, results, 'b', false).map(({ fanId, points }) => [fanId, points]))
      .toEqual([['a', 10], ['b', 0]]);
  });
});
