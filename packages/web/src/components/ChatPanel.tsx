import {
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import {
  CHAT_EMPTY_FIXTURE,
  CHAT_MESSAGES_FIXTURE,
  CHAT_RATE_LIMIT_MAX_MESSAGES,
  CHAT_RATE_LIMIT_WINDOW_MS,
  CHAT_SCRIPTED_RESPONSES,
  evaluateChatRateLimit,
  type ChatFeedView,
  type ChatMessage,
  type ChatSendOutcome,
} from '../fan/chatFixtures';
import '../styles/chat.css';

export interface ChatPanelProps {
  readonly isSignedIn: boolean;
  readonly fanName?: string | undefined;
  readonly onRequestAuth: () => void;
  readonly demoTimelineSlot?: ReactNode | undefined;
  readonly now?: (() => number) | undefined;
}

type FeedbackState =
  | { readonly kind: 'accepted'; readonly text: string }
  | { readonly kind: 'sending'; readonly text: string }
  | { readonly kind: 'moderated'; readonly text: string; readonly detail: string }
  | { readonly kind: 'rate-limited'; readonly text: string; readonly detail: string }
  | null;

interface ChatComposerProps {
  readonly fanName: string | undefined;
  readonly nextOutcome: ChatSendOutcome;
  readonly feedback: FeedbackState;
  readonly onFeedbackChange: (next: FeedbackState) => void;
  readonly onTryAcceptMessage: (author: string, text: string) => {
    readonly allowed: boolean;
    readonly retryAfterMs: number;
    readonly remaining: number;
  };
}

const OUTCOME_OPTIONS: readonly { readonly value: ChatSendOutcome; readonly label: string }[] = [
  { value: 'accept', label: 'Accept' },
  { value: 'sending', label: 'Sending' },
  { value: 'moderated', label: 'Moderation blocked (422)' },
  { value: 'rate-limited', label: 'Rate limited (429)' },
];

const DEMO_SEND_OVER_LABEL = '1.5';

function getInitials(author: string): string {
  const parts = author.trim().split(/\s+/).filter((part) => part.length > 0);
  if (parts.length === 0) {
    return '?';
  }
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

function ChatComposer({
  fanName,
  nextOutcome,
  feedback,
  onFeedbackChange,
  onTryAcceptMessage,
}: ChatComposerProps) {
  const inputId = useId();
  const validationId = useId();

  const [draft, setDraft] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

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

  function handleCancelSending() {
    onFeedbackChange(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSending) {
      return;
    }

    const trimmed = draft.trim();
    if (trimmed.length === 0) {
      setValidationError('Enter a message before sending.');
      onFeedbackChange(null);
      return;
    }

    setValidationError(null);

    if (nextOutcome === 'sending') {
      onFeedbackChange({
        kind: 'sending',
        text: CHAT_SCRIPTED_RESPONSES.sending,
      });
      return;
    }

    if (nextOutcome === 'moderated') {
      onFeedbackChange({
        kind: 'moderated',
        text: CHAT_SCRIPTED_RESPONSES.moderated,
        detail:
          'Message was not added to the feed. Demo / scripted outcome: moderation criteria and outage policy (C02-C04) remain open.',
      });
      return;
    }

    if (nextOutcome === 'rate-limited') {
      onFeedbackChange({
        kind: 'rate-limited',
        text: CHAT_SCRIPTED_RESPONSES['rate-limited'],
        detail:
          'Message was not added to the feed. Demo / scripted outcome: wait before retrying (open D12: which messages count toward 5 in 10s, C01 enforcement).',
      });
      return;
    }

    const rateLimit = onTryAcceptMessage(resolvedAuthor, trimmed);
    if (!rateLimit.allowed) {
      const waitSeconds = Math.max(1, Math.ceil(rateLimit.retryAfterMs / 1000));
      onFeedbackChange({
        kind: 'rate-limited',
        text: CHAT_SCRIPTED_RESPONSES['rate-limited'],
        detail: `Message was not added to the feed. Wait ${waitSeconds}s before retrying (demo M5 limit: ${CHAT_RATE_LIMIT_MAX_MESSAGES} messages per ${CHAT_RATE_LIMIT_WINDOW_MS / 1000}s, open D12).`,
      });
      return;
    }

    setDraft('');
    onFeedbackChange({
      kind: 'accepted',
      text: `Message posted to the demo feed (Demo / scripted outcome; ${rateLimit.remaining} of ${CHAT_RATE_LIMIT_MAX_MESSAGES} left in current 10s window).`,
    });
  }

  return (
    <form className="chat-composer" onSubmit={handleSubmit} noValidate>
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
          <button type="submit" className="btn btn--action" disabled={isSending}>
            Send
          </button>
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
          data-tone=""
          role="status"
          aria-live="polite"
        >
          <div className="chat-feedback__content">
            <strong>{feedback.text}</strong>
            <p className="chat-feedback__text">Cancel to return to your draft.</p>
            <p className="chat-feedback__detail">
              Demo / scripted outcome. Switch outcome or select Cancel to try again.
            </p>
            <button
              type="button"
              className="btn btn--secondary chat-feedback__cancel"
              onClick={handleCancelSending}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {feedback?.kind === 'accepted' ? (
        <div
          className="chat-feedback chat-feedback--accepted"
          data-tone="success"
          role="status"
          aria-live="polite"
        >
          <div className="chat-feedback__content">
            <strong>Message posted</strong>
            <p className="chat-feedback__text">{feedback.text}</p>
          </div>
        </div>
      ) : null}

      {feedback?.kind === 'moderated' ? (
        <div
          className="chat-feedback chat-feedback--moderated"
          data-tone="error"
          role="alert"
        >
          <div className="chat-feedback__content">
            <strong>Message blocked</strong>
            <p className="chat-feedback__text">{feedback.text}</p>
            <p className="chat-feedback__detail">{feedback.detail}</p>
          </div>
        </div>
      ) : null}

      {feedback?.kind === 'rate-limited' ? (
        <div
          className="chat-feedback chat-feedback--rate-limited"
          data-tone="warn"
          role="alert"
        >
          <div className="chat-feedback__content">
            <strong>Rate limit reached</strong>
            <p className="chat-feedback__text">{feedback.text}</p>
            <p className="chat-feedback__detail">{feedback.detail}</p>
          </div>
        </div>
      ) : null}
    </form>
  );
}

const defaultNow = () => Date.now();

export function ChatPanel({
  isSignedIn,
  fanName,
  onRequestAuth,
  demoTimelineSlot,
  now = defaultNow,
}: ChatPanelProps) {
  const [feedView, setFeedView] = useState<ChatFeedView>('populated');
  const [nextOutcome, setNextOutcome] = useState<ChatSendOutcome>('accept');
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [messages, setMessages] = useState<readonly ChatMessage[]>(CHAT_MESSAGES_FIXTURE);
  const [nextId, setNextId] = useState(1);
  const sendTimestampsRef = useRef<readonly number[]>([]);

  const visibleMessages = feedView === 'populated' ? messages : CHAT_EMPTY_FIXTURE;
  const countLabel = `${visibleMessages.length} ${visibleMessages.length === 1 ? 'message' : 'messages'}`;

  useEffect(() => {
    if (!isSignedIn && feedback?.kind === 'sending') {
      setFeedback(null);
    }
  }, [isSignedIn, feedback?.kind]);

  function handleSelectOutcome(value: ChatSendOutcome) {
    if (value === nextOutcome) {
      return;
    }
    setNextOutcome(value);
    if (feedback?.kind === 'sending') {
      setFeedback(null);
    }
  }

  function handleTryAcceptMessage(author: string, text: string) {
    const result = evaluateChatRateLimit(sendTimestampsRef.current, now());
    sendTimestampsRef.current = result.timestamps;
    if (!result.allowed) {
      return {
        allowed: false,
        retryAfterMs: result.retryAfterMs,
        remaining: result.remaining,
      };
    }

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
    return {
      allowed: true,
      retryAfterMs: 0,
      remaining: result.remaining,
    };
  }

  return (
    <section className="chat-view" aria-label="Fan chat">
      <div className="chat-grid">
        <section className="ledger chat-ledger" aria-label="Chat messages">
          <div className="ledger__head">
            <div className="chat-ledger__head-left">
              <h3 className="ledger__title">Messages</h3>
              <span className="chat-ledger__badge">Demo / synthetic chat</span>
            </div>
            <span className="ledger__meta tabular-nums" data-testid="chat-count">
              {countLabel}
            </span>
          </div>

          {visibleMessages.length === 0 ? (
            <div className="chat-empty" data-testid="chat-empty">
              <p className="chat-empty__title">No chat messages yet</p>
              <p className="chat-empty__text">
                Start the conversation once play begins or switch back to Messages to
                preview the demo feed.
              </p>
            </div>
          ) : (
            <ol className="chat-list" aria-label="Chat messages" data-testid="chat-list">
              {visibleMessages.map((message) => {
                const isSelf = isSignedIn && message.isCurrentFan === true;
                return (
                  <li
                    key={message.id}
                    className={`chat-message${isSelf ? ' chat-message--self' : ''}`}
                    data-message-id={message.id}
                  >
                    <span className="chat-message__avatar" aria-hidden="true">
                      {getInitials(message.author)}
                    </span>
                    <div className="chat-message__author-group">
                      <span className="chat-message__author">{message.author}</span>
                      {isSelf ? (
                        <span className="chat-message__self-marker"> (You)</span>
                      ) : null}
                    </div>
                    <span className="chat-message__over tabular-nums">
                      O.B {message.overLabel}
                    </span>
                    <p className="chat-message__text">{message.text}</p>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <div className="chat-side">
          {isSignedIn ? (
            <section className="chat-action-card" aria-label="Chat composer">
              <h3 className="chat-action-card__title">Join the chat</h3>
              <ChatComposer
                fanName={fanName}
                nextOutcome={nextOutcome}
                feedback={feedback}
                onFeedbackChange={setFeedback}
                onTryAcceptMessage={handleTryAcceptMessage}
              />
            </section>
          ) : (
            <section
              className="chat-action-card chat-guest-prompt"
              aria-label="Chat access"
              data-testid="chat-guest-prompt"
            >
              <h3 className="chat-action-card__title">Join the chat</h3>
              <p className="chat-action-card__text">
                Guests can read demo messages alongside the match (guest read policy
                I02 is still open). Sign in as a demo fan to post messages.
              </p>
              <button
                type="button"
                className="btn btn--action"
                onClick={onRequestAuth}
              >
                Sign in to chat
              </button>
            </section>
          )}
        </div>
      </div>

      <details className="demo">
        <summary>
          <span>Demo tools &amp; registry notes</span>
        </summary>
        <div className="demo__body">
          {demoTimelineSlot}

          <div className="demo__section">
            <h3 className="demo__heading">Chat fixture controls</h3>

            <div className="demo__group" role="group" aria-label="Chat feed preview">
              <span className="demo__label">Feed</span>
              <div className="demo__actions">
                <button
                  type="button"
                  className={`btn btn--secondary demo__btn${feedView === 'populated' ? ' demo__btn--active' : ''}`}
                  aria-pressed={feedView === 'populated'}
                  onClick={() => setFeedView('populated')}
                >
                  Messages
                </button>
                <button
                  type="button"
                  className={`btn btn--secondary demo__btn${feedView === 'empty' ? ' demo__btn--active' : ''}`}
                  aria-pressed={feedView === 'empty'}
                  onClick={() => setFeedView('empty')}
                >
                  Empty
                </button>
              </div>
            </div>

            <div
              className="demo__group"
              role="group"
              aria-label="Next send outcome"
            >
              <span className="demo__label">Next send outcome</span>
              <div className="demo__actions">
                {OUTCOME_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`btn btn--secondary demo__btn${nextOutcome === option.value ? ' demo__btn--active' : ''}`}
                    aria-pressed={nextOutcome === option.value}
                    onClick={() => handleSelectOutcome(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="demo__registry">
            <h3 className="demo__heading">Registry notes</h3>
            <p className="demo__note">
              Deterministic demo rate limit: {CHAT_RATE_LIMIT_MAX_MESSAGES} messages
              per {CHAT_RATE_LIMIT_WINDOW_MS / 1000} seconds (M5). Backend
              enforcement, moderation criteria, and guest read rules (C01-C06, D12,
              I02) remain open.
            </p>
          </div>
        </div>
      </details>
    </section>
  );
}
