import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { DemoSurface } from '../src/demo/DemoSurface';
import { SYNTHETIC_ACCOUNTS } from '../src/fan/authFixtures';

class FakeWebSocket {
  addEventListener(): void {}
  removeEventListener(): void {}
  close(): void {}
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Match centre integration', () => {
  it('keeps Scoreboard updating live while Predictions, Chat, and Ask panels are open', async () => {
    render(<DemoSurface scenario="live" />);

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

    // Ask tab -> commit seq 15 (4 runs -> 17/1) and seq 16 (1 run -> 18/1)
    fireEvent.click(screen.getByRole('tab', { name: 'Ask' }));
    expect(screen.getByRole('region', { name: 'Ask the Match' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Demo tools & registry notes'));
    fireEvent.click(screen.getByRole('button', { name: 'Commit Next Ball' }));
    expect(screen.getByTestId('score-value')).toHaveTextContent('17/1');
    fireEvent.click(screen.getByRole('button', { name: 'Commit Next Ball' }));
    expect(screen.getByTestId('score-value')).toHaveTextContent('18/1');
  });

  it('handles guest -> panel prompt -> focused AuthView (compact live score) -> sign in -> unlock -> sign out', () => {
    render(<DemoSurface scenario="snapshot-12" />);

    expect(screen.getByTestId('session-control')).toHaveTextContent('Guest');

    // Guest prompt from Predict opens focused AuthView with compact live score bar
    fireEvent.click(screen.getByRole('tab', { name: 'Predict' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Sign in to submit prediction' }),
    );

    expect(screen.getByTestId('auth-workspace')).toBeInTheDocument();
    expect(screen.getByTestId('compact-score-bar')).toHaveTextContent('10/1');
    expect(screen.getByTestId('compact-score-bar')).toHaveTextContent('1.2 ov');
    expect(screen.getByTestId('compact-score-bar')).toHaveTextContent('RR 7.50');

    const account = SYNTHETIC_ACCOUNTS[0];
    expect(account).toBeDefined();
    const authWorkspace = screen.getByTestId('auth-workspace');
    fireEvent.change(within(authWorkspace).getByLabelText('Email'), {
      target: { value: account!.user.email },
    });
    fireEvent.change(within(authWorkspace).getByLabelText('Passphrase'), {
      target: { value: account!.demoPassphraseHint },
    });
    fireEvent.click(within(authWorkspace).getByRole('button', { name: 'Sign in' }));
    expect(screen.getByTestId('auth-signed-in')).toHaveTextContent('Ananya Rao');

    // Return to match -> Predictions unlocked
    fireEvent.click(screen.getByRole('button', { name: 'Return to match' }));
    expect(screen.getByTestId('session-control')).toHaveTextContent('Ananya Rao');
    expect(screen.getByTestId('predictions-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('guest-prompt')).not.toBeInTheDocument();

    // Chat composer unlocked for signed-in fan
    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }));
    expect(screen.queryByTestId('chat-guest-prompt')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Send$/ })).toBeInTheDocument();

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
    render(<DemoSurface scenario="connected" />);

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

  it('renders 4 match-centre tabs (Commentary merged into Live Feed) and keeps fallback commentary without pending labels', () => {
    render(<DemoSurface scenario="connected" />);

    expect(
      screen.getAllByRole('tab').map((tab) => tab.textContent?.trim()),
    ).toEqual(['Live Feed', 'Predict', 'Chat', 'Ask']);

    const ballFeed = screen.getByRole('region', { name: 'Live feed' });
    expect(ballFeed.querySelector('[aria-live]')).toBeNull();
    expect(screen.getByTestId('ball-list').querySelectorAll('li')).toHaveLength(8);

    fireEvent.click(screen.getByText('Demo tools & registry notes'));
    const feedToggle = screen.getByRole('button', { name: 'Simulate AI unavailable' });
    fireEvent.click(feedToggle);

    // Current over rows remain visible with fallback commentary and zero pending indicator
    expect(screen.getByTestId('ball-list').querySelectorAll('li')).toHaveLength(8);
    expect(screen.getByTestId('inline-commentary-16')).toHaveTextContent(
      '1.5: 1 run added.',
    );
    expect(screen.getByTestId('inline-commentary-15')).toHaveTextContent(
      '1.4: Boundary, 4 runs.',
    );
    expect(
      screen.getByRole('button', { name: 'Restore AI stream' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(document.body.textContent).not.toMatch(/commentary pending/i);
    expect(screen.queryByText(/caught up/i)).not.toBeInTheDocument();

    // Switching away and back preserves simulated AI unavailable state
    fireEvent.click(screen.getByRole('tab', { name: 'Ask' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Live Feed' }));
    expect(screen.getByTestId('inline-commentary-16')).toHaveTextContent(
      '1.5: 1 run added.',
    );
  });

  it('opens match-centre tabs from UI controls on /demo without URL view params', () => {
    render(<DemoSurface scenario="snapshot-12" />);

    fireEvent.click(screen.getByRole('tab', { name: 'Predict' }));
    expect(screen.getByTestId('predictions-panel')).toBeInTheDocument();
    expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');

    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }));
    expect(screen.getByTestId('chat-list')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Ask' }));
    expect(screen.getByRole('region', { name: 'Ask the Match' })).toBeInTheDocument();

    fireEvent.click(
      within(screen.getByTestId('session-control')).getByRole('button', {
        name: 'Sign in',
      }),
    );
    expect(screen.getByTestId('auth-workspace')).toBeInTheDocument();
    expect(screen.getByTestId('compact-score-bar')).toHaveTextContent('10/1');
  });

  it('keeps production / free of demo disclosures and timeline controls', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          balls: [
            {
              type: 'ball',
              seq: 1,
              deliveryType: 'legal',
              runsDelta: 4,
              wicketDelta: 0,
              label: '4 runs',
              overLabel: '0.1',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('WebSocket', FakeWebSocket);

    render(<App route={{ route: 'production', isDemo: false }} />);
    expect(await screen.findByTestId('score-value')).toHaveTextContent('4/0');

    expect(screen.queryByText('Demo tools & registry notes')).toBeNull();
    expect(screen.queryByText('Commit Next Ball')).toBeNull();
    expect(screen.queryByText('Inject Duplicate 14')).toBeNull();
    expect(screen.queryByText('Demo session')).toBeNull();
    expect(screen.queryByTestId('latest-commentary')).toBeNull();

    for (const tabName of ['Predict', 'Chat', 'Ask']) {
      fireEvent.click(screen.getByRole('tab', { name: tabName }));
      expect(screen.queryByText('Demo tools & registry notes')).toBeNull();
      expect(screen.queryByText(/Demo \/ /)).toBeNull();
    }
  });
});
