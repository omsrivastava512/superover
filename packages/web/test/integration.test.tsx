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
  it.each([
    ['loading', 'Loading deliveries…'],
    ['empty', 'No deliveries yet'],
    ['error', 'Unable to load match snapshot.'],
  ])('honors the demo URL scenario %s', async (scenario, expectedText) => {
    window.history.replaceState({}, '', '/demo?scenario=' + scenario);
    render(<App route={{ route: 'demo', isDemo: true }} />);
    expect((await screen.findAllByText(expectedText)).length).toBeGreaterThan(0);
  });

  it('preserves explicit demo scenario overrides', () => {
    window.history.replaceState({}, '', '/demo?scenario=error');
    render(<DemoSurface scenario="empty" />);
    expect(screen.getByTestId('feed-empty')).toBeInTheDocument();
  });

  it.each(['', '?scenario=unknown'])('defaults to live demo for query %s', async (search) => {
    window.history.replaceState({}, '', '/demo' + search);
    render(<App route={{ route: 'demo', isDemo: true }} />);
    await waitFor(() => {
      expect(screen.getByTestId('score-value')).toHaveTextContent('10/1');
    });
  });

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

  it('signs in a demo fan, accepts or locks a confirmed prediction, and signs out', async () => {
    render(<DemoSurface scenario="live" />);

    expect(await screen.findByTestId('score-value')).toHaveTextContent('10/1');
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
    fireEvent.click(within(authWorkspace).getByText('Demo tools · Auth'));
    fireEvent.click(within(authWorkspace).getByRole('button', { name: 'Use Ananya' }));
    expect(within(authWorkspace).getByLabelText('Email')).toHaveValue(account!.user.email);
    expect(within(authWorkspace).getByLabelText('Passphrase')).toHaveValue(account!.demoPassphraseHint);
    expect(screen.queryByTestId('auth-signed-in')).not.toBeInTheDocument();
    fireEvent.click(within(authWorkspace).getByRole('button', { name: 'Sign in' }));
    expect(screen.getByTestId('auth-signed-in')).toHaveTextContent('Ananya Rao');

    // Return to match -> Predictions unlocked
    fireEvent.click(screen.getByRole('button', { name: 'Return to match' }));
    expect(screen.getByTestId('session-control')).toHaveTextContent('Ananya Rao');
    expect(screen.getByTestId('predictions-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('guest-prompt')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: '11+ runs' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit prediction' }));
    expect(screen.queryByTestId('prediction-submitted')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm prediction' }));
    expect(await screen.findByTestId('prediction-submitted')).toHaveTextContent(
      /Prediction logged.*11\+ runs/,
    );

    fireEvent.click(screen.getByText('Demo tools & registry notes'));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(await screen.findByTestId('score-value')).toHaveTextContent('10/1');
    const lockToggle = screen.getByRole('button', { name: 'Simulate over already started' });
    fireEvent.click(lockToggle);
    expect(lockToggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('radio', { name: '6–10 runs' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit prediction' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm prediction' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Over already started.');
    expect(screen.getByRole('button', { name: 'Prediction closed' })).toBeDisabled();

    // Chat composer unlocked for signed-in fan
    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }));
    expect(screen.queryByTestId('chat-guest-prompt')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Send$/ })).toBeInTheDocument();
    const chatFeed = screen.getByRole('group', { name: 'Chat feed preview' });
    fireEvent.click(within(chatFeed).getByRole('button', { name: 'Empty' }));
    expect(screen.getByTestId('chat-empty')).toBeInTheDocument();
    const chatOutcomes = screen.getByRole('group', { name: 'Next send outcome' });
    fireEvent.click(within(chatOutcomes).getByRole('button', { name: 'Moderation blocked (422)' }));
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Demo chat message' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Message blocked');
    expect(screen.getByTestId('chat-empty')).toBeInTheDocument();
    expect(within(chatFeed).getByRole('button', { name: 'Empty' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(within(chatOutcomes).getByRole('button', { name: 'Rate limited (429)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/not added to the feed/i);
    expect(screen.getByTestId('chat-empty')).toBeInTheDocument();
    expect(within(chatFeed).getByRole('button', { name: 'Empty' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(within(chatOutcomes).getByRole('button', { name: 'Accept' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.queryByTestId('chat-empty')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('chat-list')).getByText('Demo chat message')).toBeInTheDocument();
    expect(within(chatFeed).getByRole('button', { name: 'Messages' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(within(chatFeed).getByRole('button', { name: 'Empty' }));
    expect(screen.getByTestId('chat-empty')).toBeInTheDocument();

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

  it('shows the fixture tools for the active mobile demo tab', () => {
    render(<DemoSurface scenario="connected" />);
    expect(screen.queryByRole('group', { name: 'Chat feed preview', hidden: true })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }));
    fireEvent.click(screen.getByText('Demo tools & registry notes'));
    const chatFeed = screen.getByRole('group', { name: 'Chat feed preview' });
    const emptyChat = within(chatFeed).getByRole('button', { name: 'Empty' });
    fireEvent.click(emptyChat);
    expect(emptyChat).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('chat-empty')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Ask preview state' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Ask' }));
    const askPreviews = screen.getByRole('group', { name: 'Ask preview state' });
    fireEvent.click(within(askPreviews).getByRole('button', { name: 'Error' }));
    expect(screen.getByTestId('ask-response-error')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Chat feed preview' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(within(askPreviews).getByRole('button', { name: 'Use Ask form' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('ask-response-idle')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Predict' }));
    const predictionPreviews = screen.getByRole('group', { name: 'Prediction state' });
    fireEvent.click(within(predictionPreviews).getByRole('button', { name: 'Locked' }));
    expect(screen.getByTestId('prediction-locked')).toBeInTheDocument();
    const leaderboardPreviews = screen.getByRole('group', { name: 'Leaderboard view' });
    fireEvent.click(within(leaderboardPreviews).getByRole('button', { name: 'Empty' }));
    expect(screen.getByTestId('leaderboard-empty')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Ask preview state' })).not.toBeInTheDocument();
  });

  it('uses the selected auth outcome when simulating demo signup', () => {
    render(<DemoSurface scenario="connected" />);
    fireEvent.click(within(screen.getByTestId('session-control')).getByRole('button', { name: 'Sign in' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Sign up' }));
    fireEvent.click(screen.getByText('Demo tools · Auth'));
    fireEvent.click(screen.getByRole('button', { name: 'Use Rohan' }));
    expect(screen.getByLabelText('Display name')).toHaveValue('Rohan Kulkarni');
    const outcomes = within(screen.getByRole('group', { name: 'Demo outcome' }));

    fireEvent.click(outcomes.getByRole('button', { name: 'Submitting' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByRole('button', { name: 'Submitting…' })).toBeDisabled();

    fireEvent.click(outcomes.getByRole('button', { name: 'Fixture error' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByTestId('auth-error-alert')).toHaveTextContent('No account was created.');

    fireEvent.click(outcomes.getByRole('button', { name: 'Success' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByTestId('auth-signed-in')).toHaveTextContent('Rohan Kulkarni');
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
    expect(screen.queryByText('Simulate over already started')).toBeNull();
    expect(screen.queryByText('Demo session')).toBeNull();
    expect(screen.queryByTestId('latest-commentary')).toBeNull();

    for (const tabName of ['Predict', 'Chat', 'Ask']) {
      fireEvent.click(screen.getByRole('tab', { name: tabName }));
      expect(screen.queryByText('Demo tools & registry notes')).toBeNull();
      expect(screen.queryByText(/Demo \/ /)).toBeNull();
    }
    fireEvent.click(within(screen.getByTestId('session-control')).getByRole('button', { name: 'Sign in' }));
    expect(screen.queryByText('Demo tools · Auth')).not.toBeInTheDocument();
  });
});
