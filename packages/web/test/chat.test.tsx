import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatPanel } from '../src/components/ChatPanel';
import { getDemoDeliveries } from '../src/fixtures';
import {
  CHAT_MESSAGES_FIXTURE,
  CHAT_SCRIPTED_RESPONSES,
  evaluateChatRateLimit,
} from '../src/fan/chatFixtures';

afterEach(() => {
  cleanup();
});

describe('ChatPanel feed and guest access', () => {
  it('orders messages with the delivery timeline and only follows while at the end', () => {
    const options = {
      isSignedIn: false,
      onRequestAuth: vi.fn(),
    };
    const deliveries = getDemoDeliveries(12);
    const messages = [...CHAT_MESSAGES_FIXTURE, CHAT_MESSAGES_FIXTURE[0]!];
    const onAccept = vi.fn();
    const { rerender } = render(<ChatPanel {...options} demoTimeline={{ deliveries, messages, onAccept }} />);
    const list = screen.getByTestId('chat-list');
    const sample = list.querySelector('[data-message-id="fixture-msg-1"]');
    expect(sample?.previousElementSibling).toHaveAttribute('data-delivery-seq', '2');
    expect(list.querySelectorAll('[data-message-id="fixture-msg-1"]')).toHaveLength(1);
    expect(list.querySelector('[data-message-id="fixture-msg-6"]')).toBeNull();

    Object.defineProperties(list, {
      clientHeight: { value: 100, configurable: true },
      scrollHeight: { value: 400, configurable: true },
    });
    list.scrollTop = 60;
    fireEvent.scroll(list);
    rerender(<ChatPanel {...options} demoTimeline={{ deliveries: getDemoDeliveries(13), messages, onAccept }} />);
    expect(list.scrollTop).toBe(60);
    expect(list.querySelector('[data-delivery-seq="13"]')).toHaveTextContent('Wide');

    list.scrollTop = 300;
    fireEvent.scroll(list);
    Object.defineProperty(list, 'scrollHeight', { value: 480, configurable: true });
    rerender(<ChatPanel {...options} demoTimeline={{ deliveries: getDemoDeliveries(15), messages, onAccept }} />);
    expect(list.scrollTop).toBe(480);
    expect(list.querySelector('[data-message-id="fixture-msg-6"]')?.previousElementSibling).toHaveAttribute('data-delivery-seq', '15');
  });

  it('renders populated synthetic messages in an ordered list without a demo badge', () => {
    render(<ChatPanel isSignedIn={true} fanName="Ananya" onRequestAuth={vi.fn()} />);

    expect(screen.queryByText('Demo / synthetic chat')).not.toBeInTheDocument();

    const list = screen.getByTestId('chat-list');
    expect(list.tagName).toBe('OL');

    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(CHAT_MESSAGES_FIXTURE.length);
    expect(items[0]).toHaveTextContent('Aarav');
    expect(items[0]).toHaveTextContent('O.B 0.2');
    expect(items[3]).toHaveTextContent('Ananya');
    expect(items[3]).toHaveTextContent('(You)');
  });

  it('renders the empty feed preview without demo toggle controls', () => {
    render(
      <ChatPanel
        isSignedIn={false}
        onRequestAuth={vi.fn()}
        previewFeedView="empty"
      />,
    );

    expect(screen.queryByRole('button', { name: 'Messages' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('chat-list')).not.toBeInTheDocument();
    expect(screen.getByTestId('chat-empty')).toHaveTextContent('No chat messages yet');
    expect(screen.getByTestId('chat-count')).toHaveTextContent('0 messages');
  });

  it('keeps messages visible for guests and calls onRequestAuth when Sign in to chat is clicked', () => {
    const onRequestAuth = vi.fn();
    render(<ChatPanel isSignedIn={false} onRequestAuth={onRequestAuth} />);

    const list = screen.getByTestId('chat-list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(CHAT_MESSAGES_FIXTURE.length);
    expect(within(list).queryByText('(You)')).not.toBeInTheDocument();

    const guestPrompt = screen.getByTestId('chat-guest-prompt');
    expect(guestPrompt).toHaveTextContent('Sign in to post');
    expect(guestPrompt).not.toHaveTextContent('I02');

    const signInButton = screen.getByRole('button', { name: 'Sign in to chat' });
    fireEvent.click(signInButton);
    expect(onRequestAuth).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
  });
});

describe('ChatPanel signed-in composer', () => {
  it('appends accepted messages safely with deterministic demo IDs and clears the input', () => {
    render(<ChatPanel isSignedIn={true} fanName="Priya Demo" onRequestAuth={vi.fn()} />);

    const input = screen.getByLabelText('Message');
    const sendButton = screen.getByRole('button', { name: /^Send$/ });
    const xssPayload = '<img src=x onerror="alert(1)"> What a shot!';

    fireEvent.change(input, { target: { value: xssPayload } });
    fireEvent.click(sendButton);

    const list = screen.getByTestId('chat-list');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(CHAT_MESSAGES_FIXTURE.length + 1);

    const appended = items[items.length - 1];
    expect(appended).toHaveAttribute('data-message-id', 'demo-msg-1');
    expect(appended).toHaveTextContent('Priya Demo');
    expect(appended).toHaveTextContent('(You)');
    expect(appended).toHaveTextContent(xssPayload);
    expect(list.querySelector('img')).toBeNull();
    expect(input).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent('Message posted');
  });

  it('validates empty and whitespace-only submissions with accessible error attributes', () => {
    render(<ChatPanel isSignedIn={true} fanName="Priya Demo" onRequestAuth={vi.fn()} />);

    const input = screen.getByLabelText('Message');
    const sendButton = screen.getByRole('button', { name: /^Send$/ });

    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(sendButton);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Enter a message before sending.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', alert.id);
    expect(within(screen.getByTestId('chat-list')).getAllByRole('listitem')).toHaveLength(
      CHAT_MESSAGES_FIXTURE.length,
    );

    fireEvent.change(input, { target: { value: 'Great over!' } });
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows sending feedback, disables Send, and resets when cancelled or outcome changes', () => {
    const { rerender } = render(
      <ChatPanel
        isSignedIn={true}
        fanName="Priya Demo"
        onRequestAuth={vi.fn()}
        sendOutcome="sending"
      />,
    );

    const input = screen.getByLabelText('Message');
    const sendButton = screen.getByRole('button', { name: /^Send$/ });

    fireEvent.change(input, { target: { value: 'Testing pending state' } });
    fireEvent.click(sendButton);

    expect(screen.getByRole('status')).toHaveTextContent(CHAT_SCRIPTED_RESPONSES.sending);
    expect(sendButton).toBeDisabled();
    expect(within(screen.getByTestId('chat-list')).getAllByRole('listitem')).toHaveLength(
      CHAT_MESSAGES_FIXTURE.length,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(sendButton).not.toBeDisabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    fireEvent.click(sendButton);
    expect(sendButton).toBeDisabled();

    rerender(
      <ChatPanel
        isSignedIn={true}
        fanName="Priya Demo"
        onRequestAuth={vi.fn()}
        sendOutcome="accept"
      />,
    );
    expect(sendButton).not.toBeDisabled();
  });

  it('clears sending state if the user signs out while sending', () => {
    const { rerender } = render(
      <ChatPanel
        isSignedIn={true}
        fanName="Priya Demo"
        onRequestAuth={vi.fn()}
        sendOutcome="sending"
      />,
    );

    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'Pending draft' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));
    expect(screen.getByRole('button', { name: /^Send$/ })).toBeDisabled();

    rerender(
      <ChatPanel
        isSignedIn={false}
        onRequestAuth={vi.fn()}
        sendOutcome="sending"
      />,
    );
    rerender(
      <ChatPanel
        isSignedIn={true}
        fanName="Priya Demo"
        onRequestAuth={vi.fn()}
        sendOutcome="sending"
      />,
    );

    expect(screen.getByRole('button', { name: /^Send$/ })).not.toBeDisabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows HTTP 422 moderation alert without adding message to the feed', () => {
    render(
      <ChatPanel
        isSignedIn={true}
        fanName="Priya Demo"
        onRequestAuth={vi.fn()}
        sendOutcome="moderated"
      />,
    );

    const input = screen.getByLabelText('Message');
    fireEvent.change(input, { target: { value: 'Blocked demo message' } });
    fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(CHAT_SCRIPTED_RESPONSES.moderated);
    expect(alert).toHaveTextContent('Message was not added to the feed.');
    expect(screen.queryByText('Blocked demo message')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('chat-list')).getAllByRole('listitem')).toHaveLength(
      CHAT_MESSAGES_FIXTURE.length,
    );
  });

  it('shows HTTP 429 rate-limit alert without adding message to the feed', () => {
    render(
      <ChatPanel
        isSignedIn={true}
        fanName="Priya Demo"
        onRequestAuth={vi.fn()}
        sendOutcome="rate-limited"
      />,
    );

    const input = screen.getByLabelText('Message');
    fireEvent.change(input, { target: { value: 'Rate limited message' } });
    fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(CHAT_SCRIPTED_RESPONSES['rate-limited']);
    expect(alert).toHaveTextContent('Wait before retrying.');
    expect(screen.queryByText('Rate limited message')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('chat-list')).getAllByRole('listitem')).toHaveLength(
      CHAT_MESSAGES_FIXTURE.length,
    );
  });

  it('enforces the deterministic M5 rate limit (5 messages per 10s) and resets after window slides', () => {
    let timestamps: readonly number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const res = evaluateChatRateLimit(timestamps, 1_000 + i * 500);
      expect(res.allowed).toBe(true);
      expect(res.remaining).toBe(4 - i);
      timestamps = res.timestamps;
    }

    const blocked = evaluateChatRateLimit(timestamps, 5_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterMs).toBe(6_000);

    const recovered = evaluateChatRateLimit(timestamps, 11_000);
    expect(recovered.allowed).toBe(true);

    // Component integration with injected clock
    let nowMs = 10_000;
    render(
      <ChatPanel
        isSignedIn={true}
        fanName="Priya Demo"
        onRequestAuth={vi.fn()}
        now={() => nowMs}
      />,
    );

    const input = screen.getByLabelText('Message');
    const sendButton = screen.getByRole('button', { name: /^Send$/ });

    for (let i = 1; i <= 5; i += 1) {
      nowMs = 10_000 + i * 200;
      fireEvent.change(input, { target: { value: `Burst message ${i}` } });
      fireEvent.click(sendButton);
    }

    expect(screen.getByTestId('chat-count')).toHaveTextContent('11 messages');

    // 6th message within 10s is rejected with HTTP 429 and not appended
    nowMs = 12_000;
    fireEvent.change(input, { target: { value: 'Sixth burst message' } });
    fireEvent.click(sendButton);

    expect(screen.getByRole('alert')).toHaveTextContent(
      CHAT_SCRIPTED_RESPONSES['rate-limited'],
    );
    expect(screen.queryByText('Sixth burst message')).not.toBeInTheDocument();
    expect(screen.getByTestId('chat-count')).toHaveTextContent('11 messages');

    // Advancing past 10s from the first burst message frees a slot
    nowMs = 20_300;
    fireEvent.change(input, { target: { value: 'Allowed after window' } });
    fireEvent.click(sendButton);
    expect(screen.getByText('Allowed after window')).toBeInTheDocument();
    expect(screen.getByTestId('chat-count')).toHaveTextContent('12 messages');
  });
});
