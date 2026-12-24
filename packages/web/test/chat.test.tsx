import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatPanel } from '../src/components/ChatPanel';
import {
  CHAT_MESSAGES_FIXTURE,
  CHAT_SCRIPTED_RESPONSES,
} from '../src/fan/chatFixtures';

afterEach(() => {
  cleanup();
});

describe('ChatPanel feed and guest access', () => {
  it('renders populated synthetic messages in an ordered list with demo badge', () => {
    render(<ChatPanel isSignedIn={true} fanName="Ananya Demo" onRequestAuth={vi.fn()} />);

    expect(screen.getByText('Demo / synthetic chat')).toBeInTheDocument();

    const list = screen.getByTestId('chat-list');
    expect(list.tagName).toBe('OL');

    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(CHAT_MESSAGES_FIXTURE.length);
    expect(items[0]).toHaveTextContent('Aarav');
    expect(items[0]).toHaveTextContent('Over 0.2');
    expect(items[3]).toHaveTextContent('Ananya Demo');
    expect(items[3]).toHaveTextContent('(You)');
  });

  it('toggles between populated Messages and Empty state with aria-pressed', () => {
    render(<ChatPanel isSignedIn={false} onRequestAuth={vi.fn()} />);

    const messagesButton = screen.getByRole('button', { name: 'Messages' });
    const emptyButton = screen.getByRole('button', { name: 'Empty' });

    expect(messagesButton).toHaveAttribute('aria-pressed', 'true');
    expect(emptyButton).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('chat-list')).toBeInTheDocument();

    fireEvent.click(emptyButton);

    expect(messagesButton).toHaveAttribute('aria-pressed', 'false');
    expect(emptyButton).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByTestId('chat-list')).not.toBeInTheDocument();
    expect(screen.getByTestId('chat-empty')).toHaveTextContent('No chat messages yet');

    fireEvent.click(messagesButton);
    expect(screen.getByTestId('chat-list')).toBeInTheDocument();
  });

  it('keeps messages visible for guests and calls onRequestAuth when Sign in to chat is clicked', () => {
    const onRequestAuth = vi.fn();
    render(<ChatPanel isSignedIn={false} onRequestAuth={onRequestAuth} />);

    const list = screen.getByTestId('chat-list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(CHAT_MESSAGES_FIXTURE.length);
    expect(within(list).queryByText('(You)')).not.toBeInTheDocument();

    const guestPrompt = screen.getByTestId('chat-guest-prompt');
    expect(guestPrompt).toHaveTextContent('I02');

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
    const sendButton = screen.getByRole('button', { name: 'Send' });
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
    expect(screen.getByRole('status')).toHaveTextContent('Demo / scripted outcome');
  });

  it('validates empty and whitespace-only submissions with accessible error attributes', () => {
    render(<ChatPanel isSignedIn={true} fanName="Priya Demo" onRequestAuth={vi.fn()} />);

    const input = screen.getByLabelText('Message');
    const sendButton = screen.getByRole('button', { name: 'Send' });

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
    render(<ChatPanel isSignedIn={true} fanName="Priya Demo" onRequestAuth={vi.fn()} />);

    const outcomeSelect = screen.getByLabelText('Next send outcome');
    const input = screen.getByLabelText('Message');
    const sendButton = screen.getByRole('button', { name: 'Send' });

    fireEvent.change(outcomeSelect, { target: { value: 'sending' } });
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

    fireEvent.change(outcomeSelect, { target: { value: 'accept' } });
    expect(sendButton).not.toBeDisabled();
  });

  it('shows HTTP 422 moderation alert without adding message to the feed', () => {
    render(<ChatPanel isSignedIn={true} fanName="Priya Demo" onRequestAuth={vi.fn()} />);

    const outcomeSelect = screen.getByLabelText('Next send outcome');
    const input = screen.getByLabelText('Message');

    fireEvent.change(outcomeSelect, { target: { value: 'moderated' } });
    fireEvent.change(input, { target: { value: 'Blocked demo message' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(CHAT_SCRIPTED_RESPONSES.moderated);
    expect(alert).toHaveTextContent('Demo / scripted outcome');
    expect(screen.queryByText('Blocked demo message')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('chat-list')).getAllByRole('listitem')).toHaveLength(
      CHAT_MESSAGES_FIXTURE.length,
    );
  });

  it('shows HTTP 429 rate-limit alert noting open D12 policy without adding message to the feed', () => {
    render(<ChatPanel isSignedIn={true} fanName="Priya Demo" onRequestAuth={vi.fn()} />);

    const outcomeSelect = screen.getByLabelText('Next send outcome');
    const input = screen.getByLabelText('Message');

    fireEvent.change(outcomeSelect, { target: { value: 'rate-limited' } });
    fireEvent.change(input, { target: { value: 'Rate limited message' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(CHAT_SCRIPTED_RESPONSES['rate-limited']);
    expect(alert).toHaveTextContent('D12');
    expect(screen.queryByText('Rate limited message')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('chat-list')).getAllByRole('listitem')).toHaveLength(
      CHAT_MESSAGES_FIXTURE.length,
    );
  });
});
