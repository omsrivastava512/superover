import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
    const { rerender } = render(<ChatPanel {...options} timeline={{ deliveries, messages, onAccept }} />);
    const list = screen.getByTestId('chat-list');
    const sample = list.querySelector('[data-message-id="fixture-msg-1"]');
    expect(sample?.previousElementSibling?.lastElementChild).toHaveAttribute('data-delivery-seq', '2');
    expect(list.querySelectorAll('[data-message-id="fixture-msg-1"]')).toHaveLength(1);
    expect(list.querySelector('[data-message-id="fixture-msg-6"]')).toBeNull();

    Object.defineProperties(list, {
      clientHeight: { value: 100, configurable: true },
      scrollHeight: { value: 400, configurable: true },
    });
    list.scrollTop = 60;
    fireEvent.scroll(list);
    rerender(<ChatPanel {...options} timeline={{ deliveries: getDemoDeliveries(13), messages, onAccept }} />);
    expect(list.scrollTop).toBe(60);
    expect(list.querySelector('[data-delivery-seq="13"]')).toHaveTextContent('WIDE');

    list.scrollTop = 300;
    fireEvent.scroll(list);
    Object.defineProperty(list, 'scrollHeight', { value: 480, configurable: true });
    rerender(<ChatPanel {...options} timeline={{ deliveries: getDemoDeliveries(15), messages, onAccept }} />);
    expect(list.scrollTop).toBe(480);
    expect(list.querySelector('[data-message-id="fixture-msg-6"]')?.previousElementSibling?.lastElementChild).toHaveAttribute('data-delivery-seq', '15');
  });

  it('renders populated synthetic messages in an ordered list without a demo badge', () => {
    render(<ChatPanel isSignedIn={true} fanName="Ananya" onRequestAuth={vi.fn()} />);

    expect(screen.queryByText('Demo / synthetic chat')).not.toBeInTheDocument();

    const list = screen.getByTestId('chat-list');
    expect(list.tagName).toBe('OL');

    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(CHAT_MESSAGES_FIXTURE.length);
    expect(items[0]).toHaveTextContent('Aarav');
    expect(items[0]).toHaveTextContent('0.2');
    expect(items[3]).toHaveTextContent('You');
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
    expect(screen.getByText('THE STANDS.')).toBeInTheDocument();
  });

  it('keeps messages visible for guests and calls onRequestAuth when Sign in to chat is clicked', () => {
    const onRequestAuth = vi.fn();
    render(<ChatPanel isSignedIn={false} onRequestAuth={onRequestAuth} />);

    const list = screen.getByTestId('chat-list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(CHAT_MESSAGES_FIXTURE.length);
    expect(within(list).queryByText('You')).not.toBeInTheDocument();

    const guestPrompt = screen.getByTestId('chat-guest-prompt');
    expect(guestPrompt).toHaveTextContent('Sign in');
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Guest draft' } });
    expect(guestPrompt).not.toHaveTextContent('I02');

    const signInButton = screen.getByRole('button', { name: 'Sign in to chat' });
    fireEvent.click(signInButton);
    expect(onRequestAuth).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Message')).toHaveValue('Guest draft');
    expect(within(list).queryByText('Guest draft')).toBeNull();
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
    expect(appended).toHaveTextContent('You');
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
    expect(sendButton).toBeDisabled();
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

    expect(screen.getByRole('button', { name: /^Send$/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'New draft' } });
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

    expect(screen.getByTestId('chat-list').querySelectorAll('[data-message-id]')).toHaveLength(11);

    // 6th message within 10s is rejected with HTTP 429 and not appended
    vi.useFakeTimers();
    nowMs = 12_000;
    fireEvent.change(input, { target: { value: 'Sixth burst message' } });
    fireEvent.click(sendButton);

    expect(screen.getByRole('alert')).toHaveTextContent(
      CHAT_SCRIPTED_RESPONSES['rate-limited'],
    );
    expect(screen.queryByText('Sixth burst message')).not.toBeInTheDocument();
    expect(screen.getByTestId('chat-list').querySelectorAll('[data-message-id]')).toHaveLength(11);

    // Advancing past 10s from the first burst message frees a slot
    expect(sendButton).toBeDisabled();
    act(() => vi.advanceTimersByTime(8300));
    vi.useRealTimers();
    nowMs = 20_300;
    fireEvent.change(input, { target: { value: 'Allowed after window' } });
    fireEvent.click(sendButton);
    expect(screen.getByText('Allowed after window')).toBeInTheDocument();
    expect(screen.getByTestId('chat-list').querySelectorAll('[data-message-id]')).toHaveLength(12);
  });
});

it('keeps delivery markers in an empty feed and distinguishes no-ball boundaries', () => {
  const ball = { seq: 1, deliveryType: 'no-ball' as const, runsDelta: 5, batRuns: 4,
    wicketDelta: 0 as const, label: 'No ball', overLabel: '0.0 NB' };
  render(<ChatPanel isSignedIn={false} onRequestAuth={vi.fn()} previewFeedView="empty"
    timeline={{ deliveries: [ball, ball], connected: true }} />);
  expect(screen.getByText('● Live')).toBeInTheDocument();
  expect(screen.getByText('No chat messages yet')).toBeInTheDocument();
  expect(screen.getByText('· NO-BALL + FOUR')).toHaveAttribute('data-major', 'true');
});

it('keeps a failed draft and retries once after recovery', () => {
  const props = { isSignedIn: true, onRequestAuth: vi.fn() };
  const { rerender } = render(<ChatPanel {...props} sendOutcome="failed" />);
  const input = screen.getByLabelText('Message');
  fireEvent.change(input, { target: { value: 'Great catch' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(input).toHaveValue('Great catch');
  rerender(<ChatPanel {...props} sendOutcome="accept" />);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(screen.getByText('Great catch')).toBeInTheDocument();
  expect(input).toHaveValue('');
});

it('distinguishes disconnected, loading and failed retrieval from an empty feed', () => {
  const retry = vi.fn();
  const props = { isSignedIn: true, onRequestAuth: vi.fn(), previewFeedView: 'empty' as const };
  const { rerender } = render(<ChatPanel {...props} timeline={{ deliveries: [], connected: false }} />);
  const input = screen.getByLabelText('Message');
  fireEvent.change(input, { target: { value: 'Draft' } });
  expect(screen.getByText('Disconnected')).toBeInTheDocument();
  expect(screen.queryByTestId('chat-empty')).toBeNull();
  rerender(<ChatPanel {...props} timeline={{ deliveries: [], loading: true }} />);
  expect(screen.getByText('Loading chat…')).toBeInTheDocument();
  rerender(<ChatPanel {...props} timeline={{ deliveries: [], error: true, retry }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(retry).toHaveBeenCalledOnce();
  expect(input).toHaveValue('Draft');
  expect(screen.queryByTestId('chat-empty')).toBeNull();
});

it('orders a burst of five fans before the next live ball and deduplicates replay', () => {
  const props = { isSignedIn: false, onRequestAuth: vi.fn() };
  const first = { seq: 1, deliveryType: 'legal' as const, runsDelta: 0, wicketDelta: 0 as const,
    label: 'Dot', overLabel: '0.1' };
  const next = { seq: 2, deliveryType: 'no-ball' as const, runsDelta: 5, wicketDelta: 0 as const,
    label: 'No ball +4' };
  const messages = Array.from({ length: 5 }, (_, i) => ({
    id: String(i), author: 'Fan ' + i, text: 'Message ' + i, overLabel: '0.1', deliverySeq: 1,
  }));
  const { rerender } = render(<ChatPanel {...props} timeline={{ deliveries: [first], messages: [] }} />);
  const list = screen.getByTestId('chat-list');
  Object.defineProperties(list, { clientHeight: { value: 100 }, scrollHeight: { value: 400 } });
  list.scrollTop = 10;
  fireEvent.scroll(list);
  rerender(<ChatPanel {...props} timeline={{ deliveries: [next, first, next], messages: [...messages, messages[0]!] }} />);
  expect(screen.getByText('↓ 5 new messages')).toBeInTheDocument();
  expect(list.scrollTop).toBe(10);
  expect(Array.from(list.querySelectorAll('[data-message-id], [data-delivery-seq]'),
    node => node.getAttribute('data-delivery-seq') ?? node.getAttribute('data-message-id')))
    .toEqual(['1', '0', '1', '2', '3', '4', '2']);
  expect(list.lastElementChild).toHaveTextContent('0.1· NO-BALL + FOUR');
});

it('hides the send counter and rate-limit banner while still enforcing the limit', () => {
  render(<ChatPanel isSignedIn={true} onRequestAuth={vi.fn()} now={() => 1_000} hideSendNotices />);
  const input = screen.getByLabelText('Message');
  const send = (text: string) => {
    fireEvent.change(input, { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  };

  for (let i = 1; i <= 5; i++) send('Burst ' + i);
  expect(screen.queryByText(/left in the current 10s window/)).toBeNull();

  send('Sixth');
  expect(screen.queryByText(/Rate limit reached/)).toBeNull();
  expect(screen.queryByText('Sixth')).toBeNull();
  expect(input).toHaveValue('Sixth');
  expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
});
