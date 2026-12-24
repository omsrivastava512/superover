import { useId, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CHAT_EMPTY_FIXTURE,
  CHAT_MESSAGES_FIXTURE,
  CHAT_SCRIPTED_RESPONSES,
  type ChatFeedView,
  type ChatMessage,
  type ChatSendOutcome,
} from '../fan/chatFixtures';
import '../styles/chat.css';

export interface ChatPanelProps {
  readonly isSignedIn: boolean;
  readonly fanName?: string | undefined;
  readonly onRequestAuth: () => void;
}

type FeedbackState =
  | { readonly kind: 'accepted'; readonly text: string }
  | { readonly kind: 'sending'; readonly text: string }
  | { readonly kind: 'moderated'; readonly text: string; readonly detail: string }
  | { readonly kind: 'rate-limited'; readonly text: string; readonly detail: string }
  | null;

interface ChatComposerProps {
  readonly fanName: string | undefined;
  readonly onAcceptMessage: (author: string, text: string) => void;
}

const OUTCOME_OPTIONS: readonly { readonly value: ChatSendOutcome; readonly label: string }[] = [
  { value: 'accept', label: 'Accept (demo append)' },
  { value: 'sending', label: 'Sending' },
  { value: 'moderated', label: 'Moderation blocked (422)' },
  { value: 'rate-limited', label: 'Rate limited (429)' },
];

const DEMO_SEND_OVER_LABEL = '1.5';

function ChatComposer({ fanName, onAcceptMessage }: ChatComposerProps) {
  const inputId = useId();
  const outcomeId = useId();
  const validationId = useId();

  const [draft, setDraft] = useState('');
  const [nextOutcome, setNextOutcome] = useState<ChatSendOutcome>('accept');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  const isSending = feedback?.kind === 'sending';
  const trimmedFanName = fanName?.trim();
  const resolvedAuthor =
    trimmedFanName !== undefined && trimmedFanName.length > 0 ? trimmedFanName : 'You';

  function handleDraftChange(event: ChangeEvent<HTMLInputElement>) {
    setDraft(event.target.value);
    if (validationError !== null) {
      setValidationError(null);
    }
  }

  function handleOutcomeChange(event: ChangeEvent<HTMLSelectElement>) {
    const value = event.target.value as ChatSendOutcome;
    setNextOutcome(value);
    if (feedback?.kind === 'sending') {
      setFeedback(null);
    }
  }

  function handleCancelSending() {
    setFeedback(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSending) {
      return;
    }

    const trimmed = draft.trim();
    if (trimmed.length === 0) {
      setValidationError('Enter a message before sending.');
      setFeedback(null);
      return;
    }

    setValidationError(null);

    if (nextOutcome === 'sending') {
      setFeedback({
        kind: 'sending',
        text: CHAT_SCRIPTED_RESPONSES.sending,
      });
      return;
    }

    if (nextOutcome === 'moderated') {
      setFeedback({
        kind: 'moderated',
        text: CHAT_SCRIPTED_RESPONSES.moderated,
        detail:
          'Message was not added to the feed. Demo / scripted outcome — moderation criteria & outage policy (C02–C04) remain open.',
      });
      return;
    }

    if (nextOutcome === 'rate-limited') {
      setFeedback({
        kind: 'rate-limited',
        text: CHAT_SCRIPTED_RESPONSES['rate-limited'],
        detail:
          'Message was not added to the feed. Demo / scripted outcome — wait before retrying (open D12: which messages count toward 5 in 10s, C01 enforcement).',
      });
      return;
    }

    onAcceptMessage(resolvedAuthor, trimmed);
    setDraft('');
    setFeedback({
      kind: 'accepted',
      text: 'Message posted to the demo feed (Demo / scripted outcome).',
    });
  }

  return (
    <form className="chat-composer" onSubmit={handleSubmit} noValidate>
      <div className="chat-composer__field">
        <label htmlFor={outcomeId} className="chat-composer__label">
          Next send outcome
        </label>
        <select
          id={outcomeId}
          className="chat-composer__select"
          value={nextOutcome}
          onChange={handleOutcomeChange}
        >
          {OUTCOME_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <p className="chat-composer__note">
          Demo / scripted outcome selector for reviewing all send states. Policies D12 and
          C01–C06 remain open.
        </p>
      </div>

      <div className="chat-composer__field">
        <label htmlFor={inputId} className="chat-composer__label">
          Message
        </label>
        <div className="chat-composer__row">
          <input
            id={inputId}
            type="text"
            className="chat-composer__input"
            value={draft}
            onChange={handleDraftChange}
            placeholder="Share your reaction to the match…"
            autoComplete="off"
            aria-invalid={validationError !== null ? true : undefined}
            aria-describedby={validationError !== null ? validationId : undefined}
          />
          <button type="submit" className="btn btn--primary" disabled={isSending}>
            Send
          </button>
          {isSending ? (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={handleCancelSending}
            >
              Cancel
            </button>
          ) : null}
        </div>
      </div>

      {validationError !== null ? (
        <div
          id={validationId}
          className="chat-feedback chat-feedback--validation"
          role="alert"
        >
          <span className="chat-feedback__icon" aria-hidden="true">
            !
          </span>
          <p className="chat-feedback__text">{validationError}</p>
        </div>
      ) : null}

      {feedback?.kind === 'sending' ? (
        <div
          className="chat-feedback chat-feedback--sending"
          role="status"
          aria-live="polite"
        >
          <span className="chat-feedback__icon" aria-hidden="true">
            …
          </span>
          <div className="chat-feedback__content">
            <p className="chat-feedback__text">{feedback.text}</p>
            <p className="chat-feedback__detail">
              Demo / scripted outcome. Switch outcome or select Cancel to try again.
            </p>
          </div>
        </div>
      ) : null}

      {feedback?.kind === 'accepted' ? (
        <div
          className="chat-feedback chat-feedback--accepted"
          role="status"
          aria-live="polite"
        >
          <span className="chat-feedback__icon" aria-hidden="true">
            ✓
          </span>
          <p className="chat-feedback__text">{feedback.text}</p>
        </div>
      ) : null}

      {feedback?.kind === 'moderated' ? (
        <div className="chat-feedback chat-feedback--moderated" role="alert">
          <span className="chat-feedback__icon" aria-hidden="true">
            ⊘
          </span>
          <div className="chat-feedback__content">
            <p className="chat-feedback__text">{feedback.text}</p>
            <p className="chat-feedback__detail">{feedback.detail}</p>
          </div>
        </div>
      ) : null}

      {feedback?.kind === 'rate-limited' ? (
        <div className="chat-feedback chat-feedback--rate-limited" role="alert">
          <span className="chat-feedback__icon" aria-hidden="true">
            ⚠
          </span>
          <div className="chat-feedback__content">
            <p className="chat-feedback__text">{feedback.text}</p>
            <p className="chat-feedback__detail">{feedback.detail}</p>
          </div>
        </div>
      ) : null}
    </form>
  );
}

export function ChatPanel({ isSignedIn, fanName, onRequestAuth }: ChatPanelProps) {
  const [feedView, setFeedView] = useState<ChatFeedView>('populated');
  const [messages, setMessages] = useState<readonly ChatMessage[]>(CHAT_MESSAGES_FIXTURE);
  const [nextId, setNextId] = useState(1);

  const visibleMessages = feedView === 'populated' ? messages : CHAT_EMPTY_FIXTURE;

  function handleAcceptMessage(author: string, text: string) {
    const newMessage: ChatMessage = {
      id: `demo-msg-${nextId}`,
      author,
      text,
      overLabel: DEMO_SEND_OVER_LABEL,
      isCurrentFan: true,
    };
    setMessages((current) => [...current, newMessage]);
    setNextId((current) => current + 1);
    setFeedView('populated');
  }

  return (
    <section className="card chat-panel" aria-label="Fan chat">
      <div className="card__header">
        <div className="chat-panel__heading">
          <h2 className="card__title">Fan Chat</h2>
          <span className="chat-panel__badge">Demo / synthetic chat</span>
        </div>
        <div className="chat-toolbar" role="group" aria-label="Chat feed preview">
          <button
            type="button"
            className={`btn chat-toolbar__btn ${
              feedView === 'populated' ? 'btn--secondary chat-toolbar__btn--active' : 'btn--ghost'
            }`}
            aria-pressed={feedView === 'populated'}
            onClick={() => setFeedView('populated')}
          >
            Messages
          </button>
          <button
            type="button"
            className={`btn chat-toolbar__btn ${
              feedView === 'empty' ? 'btn--secondary chat-toolbar__btn--active' : 'btn--ghost'
            }`}
            aria-pressed={feedView === 'empty'}
            onClick={() => setFeedView('empty')}
          >
            Empty
          </button>
        </div>
      </div>

      <p className="card__meta chat-panel__policy-note">
        Demo / scripted outcomes only. Ordering, history, moderation, and rate limits
        (C01–C06, D12) are open.
      </p>

      {visibleMessages.length === 0 ? (
        <div className="state-panel state-panel--empty" data-testid="chat-empty">
          <p className="state-panel__title">No chat messages yet</p>
          <p className="state-panel__text">
            Start the conversation once play begins or switch back to Messages to preview
            the demo feed.
          </p>
        </div>
      ) : (
        <ol className="chat-list" aria-label="Chat messages" data-testid="chat-list">
          {visibleMessages.map((message) => {
            const isSelf = isSignedIn && message.isCurrentFan === true;
            return (
              <li
                key={message.id}
                className={`chat-message ${isSelf ? 'chat-message--self' : ''}`}
                data-message-id={message.id}
              >
                <div className="chat-message__header">
                  <span className="chat-message__author-group">
                    <span className="chat-message__author">{message.author}</span>
                    {isSelf ? (
                      <span className="chat-message__self-marker">(You)</span>
                    ) : null}
                  </span>
                  <span className="chat-message__over tabular-nums">
                    Over {message.overLabel}
                  </span>
                </div>
                <p className="chat-message__text">{message.text}</p>
              </li>
            );
          })}
        </ol>
      )}

      <div className="chat-panel__footer">
        {isSignedIn ? (
          <ChatComposer fanName={fanName} onAcceptMessage={handleAcceptMessage} />
        ) : (
          <div className="state-panel chat-guest-prompt" data-testid="chat-guest-prompt">
            <p className="state-panel__title">Sign in to join the chat</p>
            <p className="state-panel__text">
              Guests can read demo messages above (guest read policy I02 is still open).
              Sign in as a demo fan to post messages.
            </p>
            <button
              type="button"
              className="btn btn--primary"
              onClick={onRequestAuth}
            >
              Sign in to chat
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
