import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
});

describe('Match centre integration', () => {
  it('keeps Scoreboard updating live while Predictions, Chat, Commentary, and Ask panels are open', async () => {
    render(<App scenario="live" />);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Connected');
    });
    expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');

    fireEvent.click(screen.getByText('Demo tools & registry notes'));

    // Predict tab -> commit seq 13 (Wide -> 11/1)
    fireEvent.click(screen.getByRole('tab', { name: 'Predict' }));
    const predictionsPanel = screen.getByTestId('predictions-panel');
    expect(predictionsPanel).toBeInTheDocument();
    expect(predictionsPanel).toHaveTextContent('Target: Over 3');
    expect(predictionsPanel).not.toHaveTextContent('Target: Over 2');
    fireEvent.click(screen.getByText('Demo tools & registry notes'));
    fireEvent.click(screen.getByRole('button', { name: 'Commit Next Ball' }));
    expect(screen.getByTestId('score-value')).toHaveTextContent('11/1');
    expect(predictionsPanel).toHaveTextContent('Target: Over 3');

    // Chat tab -> commit seq 14 (2 runs -> 13/1)
    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }));
    expect(screen.getByTestId('chat-list')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Demo tools & registry notes'));
    fireEvent.click(screen.getByRole('button', { name: 'Commit Next Ball' }));
    expect(screen.getByTestId('score-value')).toHaveTextContent('13/1');

    // Commentary tab -> shows seq 14 and keeps updating on seq 15 (4 runs -> 17/1)
    fireEvent.click(screen.getByRole('tab', { name: 'Commentary' }));
    expect(screen.getByTestId('commentary-list').querySelectorAll('li')).toHaveLength(14);
    fireEvent.click(screen.getByRole('button', { name: 'Commit Next Ball' }));
    expect(screen.getByTestId('score-value')).toHaveTextContent('17/1');
    expect(screen.getByTestId('commentary-list').querySelectorAll('li')).toHaveLength(15);

    // Ask tab -> commit seq 16 (1 run -> 18/1)
    fireEvent.click(screen.getByRole('tab', { name: 'Ask' }));
    expect(screen.getByRole('region', { name: 'Ask the Match' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Commit Next Ball' }));
    expect(screen.getByTestId('score-value')).toHaveTextContent('18/1');
  });

  it('handles guest -> panel prompt -> focused AuthView (compact live score) -> sign in -> unlock -> sign out', () => {
    render(<App scenario="snapshot-12" />);

    expect(screen.getByTestId('session-control')).toHaveTextContent('Guest');

    // Guest prompt from Predict opens focused AuthView with compact live score bar
    fireEvent.click(screen.getByRole('tab', { name: 'Predict' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to predict' }));

    expect(screen.getByTestId('auth-workspace')).toBeInTheDocument();
    expect(screen.getByTestId('compact-score-bar')).toHaveTextContent('10/1');
    expect(screen.getByTestId('compact-score-bar')).toHaveTextContent('1.2 ov');
    expect(screen.getByTestId('compact-score-bar')).toHaveTextContent('RR 7.50');

    // Sign in with synthetic demo account
    const authWorkspace = screen.getByTestId('auth-workspace');
    fireEvent.click(within(authWorkspace).getByRole('button', { name: 'Use Ananya' }));
    fireEvent.click(within(authWorkspace).getByRole('button', { name: 'Sign in' }));
    expect(screen.getByTestId('auth-signed-in')).toHaveTextContent('Ananya Rao');

    // Return to match centre -> Predictions unlocked
    fireEvent.click(screen.getByRole('button', { name: 'Return to match centre' }));
    expect(screen.getByTestId('session-control')).toHaveTextContent('Ananya Rao');
    expect(screen.getByTestId('predictions-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('guest-prompt')).not.toBeInTheDocument();

    // Chat composer unlocked for signed-in fan
    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }));
    expect(screen.queryByTestId('chat-guest-prompt')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();

    // Sign out via header Account button -> returns to guest state
    fireEvent.click(screen.getByRole('button', { name: 'Account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue as guest' }));

    expect(screen.getByTestId('session-control')).toHaveTextContent('Guest');
    expect(screen.getByTestId('chat-guest-prompt')).toBeInTheDocument();

    // Guest prompt from Chat also opens AuthView
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to chat' }));
    expect(screen.getByTestId('auth-workspace')).toBeInTheDocument();
  });

  it('supports keyboard navigation (ArrowRight, ArrowLeft, Home, End) on match-centre tabs', () => {
    render(<App scenario="connected" />);

    const feedTab = screen.getByRole('tab', { name: 'Live Feed' });
    const predictionsTab = screen.getByRole('tab', { name: 'Predict' });
    const askTab = screen.getByRole('tab', { name: 'Ask' });

    feedTab.focus();
    expect(feedTab).toHaveFocus();
    expect(feedTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(feedTab, { key: 'ArrowRight' });
    expect(predictionsTab).toHaveFocus();
    expect(predictionsTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('predictions-panel')).toBeInTheDocument();

    fireEvent.keyDown(predictionsTab, { key: 'End' });
    expect(askTab).toHaveFocus();
    expect(askTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('region', { name: 'Ask the Match' })).toBeInTheDocument();

    fireEvent.keyDown(askTab, { key: 'Home' });
    expect(feedTab).toHaveFocus();
    expect(feedTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('region', { name: 'Live feed' })).toBeInTheDocument();

    fireEvent.keyDown(feedTab, { key: 'ArrowLeft' });
    expect(askTab).toHaveFocus();
    expect(askTab).toHaveAttribute('aria-selected', 'true');
  });

  it('syncs delayed commentary toggle between BallFeed and Commentary while keeping all balls visible', () => {
    render(<App scenario="connected" />);

    const ballFeed = screen.getByRole('region', { name: 'Live feed' });
    expect(ballFeed.querySelector('[aria-live]')).toBeNull();
    expect(screen.getByTestId('ball-list').querySelectorAll('li')).toHaveLength(16);

    fireEvent.click(screen.getByText('Demo tools & registry notes'));
    const feedToggle = screen.getByRole('button', { name: 'Simulate delayed line' });
    fireEvent.click(feedToggle);

    // Only latest ball (seq 16) shows pending note; earlier balls remain ready and all 16 stay visible
    expect(screen.getByTestId('ball-list').querySelectorAll('li')).toHaveLength(16);
    expect(screen.getByTestId('inline-commentary-16')).toHaveTextContent(/pending/i);
    expect(screen.getByTestId('inline-commentary-15')).toHaveTextContent(/Sample AI:/);
    expect(screen.queryByText(/caught up/i)).not.toBeInTheDocument();

    // Switching to Commentary tab preserves synced delayed state
    fireEvent.click(screen.getByRole('tab', { name: 'Commentary' }));
    expect(
      screen.getByRole('button', { name: 'Show all commentary' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('commentary-list').querySelectorAll('li')).toHaveLength(16);
    const item16 = screen.getByTestId('commentary-list').querySelector('[data-seq="16"]');
    expect(item16).toHaveAttribute('data-status', 'pending');

    // Resetting from Commentary tab syncs back to Live Feed
    fireEvent.click(screen.getByRole('button', { name: 'Show all commentary' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Live Feed' }));
    expect(screen.getByTestId('inline-commentary-16')).toHaveTextContent(/Sample AI:/);
  });

  it('routes initial view from ?view= query param without breaking ?scenario=', () => {
    const viewCases: readonly {
      readonly search: string;
      readonly assertVisible: () => void;
    }[] = [
      {
        search: '?scenario=snapshot-12&view=auth',
        assertVisible: () => {
          expect(screen.getByTestId('auth-workspace')).toBeInTheDocument();
          expect(screen.getByTestId('compact-score-bar')).toHaveTextContent('10/1');
        },
      },
      {
        search: '?scenario=snapshot-12&view=predictions',
        assertVisible: () => {
          expect(screen.getByTestId('predictions-panel')).toBeInTheDocument();
          expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');
        },
      },
      {
        search: '?scenario=snapshot-12&view=chat',
        assertVisible: () => {
          expect(screen.getByTestId('chat-list')).toBeInTheDocument();
          expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');
        },
      },
      {
        search: '?scenario=snapshot-12&view=commentary',
        assertVisible: () => {
          expect(screen.getByTestId('commentary-list')).toBeInTheDocument();
          expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');
        },
      },
      {
        search: '?scenario=snapshot-12&view=ask',
        assertVisible: () => {
          expect(screen.getByRole('region', { name: 'Ask the Match' })).toBeInTheDocument();
          expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');
        },
      },
      {
        search: '?scenario=snapshot-12&view=unknown',
        assertVisible: () => {
          expect(screen.getByRole('region', { name: 'Live feed' })).toBeInTheDocument();
          expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');
        },
      },
    ];

    for (const viewCase of viewCases) {
      window.history.replaceState({}, '', `/${viewCase.search}`);
      const { unmount } = render(<App />);
      viewCase.assertVisible();
      unmount();
    }
  });
});
