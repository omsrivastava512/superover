import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  CHAT_EMPTY_FIXTURE,
  CHAT_MESSAGES_FIXTURE,
  CHAT_RATE_LIMIT_MAX_MESSAGES,
  CHAT_SCRIPTED_RESPONSES,
  evaluateChatRateLimit,
  type ChatFeedView,
  type ChatMessage,
  type ChatSendOutcome,
} from '../fan/chatFixtures';
import type { BallRow } from '../types';
import '../styles/chat.css';

export interface ChatPanelProps {
  readonly isSignedIn: boolean;
  readonly fanName?: string | undefined;
  readonly onRequestAuth: () => void;
  readonly now?: (() => number) | undefined;
  /** Test seam for scripted send outcomes and empty-feed preview. */
  readonly sendOutcome?: ChatSendOutcome | undefined;
  readonly previewFeedView?: ChatFeedView | undefined;
  readonly onFeedViewChange?: ((view: ChatFeedView) => void) | undefined;
  readonly demoTimeline?: {
    readonly deliveries: readonly BallRow[];
    readonly connected?: boolean | undefined;
    readonly messages: readonly ChatMessage[];
    readonly onAccept: (message: ChatMessage) => void;
  } | undefined;
}

type DemoChatEntry =
  | { readonly kind: 'delivery'; readonly seq: number; readonly ball: BallRow }
  | { readonly kind: 'message'; readonly seq: number; readonly message: ChatMessage };

function makeDemoChatEntries(deliveries: readonly BallRow[], messages: readonly ChatMessage[]): readonly DemoChatEntry[] {
  const uniqueBalls = new Map(deliveries.map((ball) => [ball.seq, ball]));
  const uniqueMessages = new Map(messages.map((message) => [message.id, message]));
  const cursor = deliveries.at(-1)?.seq ?? 0;
  const entries: DemoChatEntry[] = [
    ...[...uniqueBalls.values()].map((ball) => ({ kind: 'delivery' as const, seq: ball.seq, ball })),
    ...[...uniqueMessages.values()].flatMap((message) => {
      const seq = message.deliverySeq ?? 0;
      return seq <= cursor ? [{ kind: 'message' as const, seq, message }] : [];
    }),
  ];
  // A message anchored to a delivery follows it. Keep arrival order within each anchor.
  return entries.sort((a, b) => a.seq - b.seq);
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
          'Message was not added to the feed.',
      });
      return;
    }

    if (nextOutcome === 'rate-limited') {
      onFeedbackChange({
        kind: 'rate-limited',
        text: CHAT_SCRIPTED_RESPONSES['rate-limited'],
        detail:
          'Message was not added to the feed. Wait before retrying.',
      });
      return;
    }

    const rateLimit = onTryAcceptMessage(resolvedAuthor, trimmed);
    if (!rateLimit.allowed) {
      const waitSeconds = Math.max(1, Math.ceil(rateLimit.retryAfterMs / 1000));
      onFeedbackChange({
        kind: 'rate-limited',
        text: CHAT_SCRIPTED_RESPONSES['rate-limited'],
        detail: `Message was not added to the feed. Wait ${waitSeconds}s before retrying.`,
      });
      return;
    }

    setDraft('');
    onFeedbackChange({
      kind: 'accepted',
      text: `Message posted. ${rateLimit.remaining} of ${CHAT_RATE_LIMIT_MAX_MESSAGES} left in the current 10s window.`,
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
            <p className="chat-feedback__detail">
              Select Cancel to return to your draft.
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
  now = defaultNow,
  sendOutcome,
  previewFeedView,
  onFeedViewChange,
  demoTimeline,
}: ChatPanelProps) {
  const [internalFeedView, setFeedView] = useState<ChatFeedView>('populated');
  const feedView = previewFeedView ?? internalFeedView;
  const nextOutcome = sendOutcome ?? 'accept';
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [messages, setMessages] = useState<readonly ChatMessage[]>(CHAT_MESSAGES_FIXTURE);
  const [nextId, setNextId] = useState(1);
  const sendTimestampsRef = useRef<readonly number[]>([]);

  const visibleMessages = feedView === 'populated'
    ? (demoTimeline?.messages ?? messages)
    : CHAT_EMPTY_FIXTURE;
  const entries = demoTimeline
    ? makeDemoChatEntries(demoTimeline.deliveries, visibleMessages)
    : visibleMessages.map((message): DemoChatEntry => ({ kind: 'message', seq: 0, message }));
  const messageCount = entries.filter((entry) => entry.kind === 'message').length;
  const countLabel = `${messageCount} ${messageCount === 1 ? 'message' : 'messages'}`;
  const listRef = useRef<HTMLOListElement>(null);
  const followsLatest = useRef(true);
  const [newMessages, setNewMessages] = useState(0);
  const [hasNewDelivery, setHasNewDelivery] = useState(false);
  const latestDeliverySeq = demoTimeline?.deliveries.at(-1)?.seq;
  const lastVisible = useRef({ messageCount, latestDeliverySeq });

  useLayoutEffect(() => {
    const list = listRef.current;
    if (demoTimeline !== undefined && list) {
      if (followsLatest.current) {
        list.scrollTop = list.scrollHeight;
      } else {
        const gained = messageCount - lastVisible.current.messageCount;
        if (gained > 0) setNewMessages((count) => count + gained);
        if (latestDeliverySeq !== lastVisible.current.latestDeliverySeq) setHasNewDelivery(true);
      }
    }
    lastVisible.current = { messageCount, latestDeliverySeq };
  }, [demoTimeline, latestDeliverySeq, messageCount]);

  const returnToLive = () => {
    followsLatest.current = true;
    setNewMessages(0);
    setHasNewDelivery(false);
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  };

  const trackScroll = () => {
    const list = listRef.current;
    if (list) {
      followsLatest.current = list.scrollHeight - list.clientHeight - list.scrollTop <= 24;
      if (followsLatest.current) {
        setNewMessages(0);
        setHasNewDelivery(false);
      }
    }
  };

  useEffect(() => {
    if (!isSignedIn && feedback?.kind === 'sending') {
      setFeedback(null);
    }
  }, [isSignedIn, feedback?.kind]);

  useEffect(() => {
    if (feedback?.kind === 'sending' && nextOutcome !== 'sending') {
      setFeedback(null);
    }
  }, [feedback?.kind, nextOutcome]);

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

    const lastDelivery = demoTimeline?.deliveries.at(-1);
    const newMessage: ChatMessage = {
      id: `demo-msg-${demoTimeline === undefined ? nextId : demoTimeline.messages.length + 1}`,
      author,
      text,
      overLabel: demoTimeline === undefined ? DEMO_SEND_OVER_LABEL : (lastDelivery?.overLabel ?? ''),
      deliverySeq: lastDelivery?.seq,
      isCurrentFan: true,
    };
    if (demoTimeline !== undefined) {
      demoTimeline.onAccept(newMessage);
    } else {
      setMessages((current) => [...current, newMessage]);
      setNextId((current) => current + 1);
    }
    setFeedView('populated');
    onFeedViewChange?.('populated');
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
              <h3 className="ledger__title">{demoTimeline === undefined ? 'Messages' : 'The Stands.'}</h3>
            </div>
            <span className="ledger__meta tabular-nums" data-testid="chat-count">
              {demoTimeline === undefined ? countLabel : demoTimeline.connected ? '● Live' : 'Reconnecting'}
            </span>
          </div>

          {entries.length === 0 ? (
            <div className="chat-empty" data-testid="chat-empty">
              <p className="chat-empty__title">No chat messages yet</p>
              <p className="chat-empty__text">
                Start the conversation once play begins.
              </p>
            </div>
          ) : (
            <ol
              ref={listRef}
              className={`chat-list${demoTimeline === undefined ? '' : ' chat-list--timeline'}`}
              aria-label={demoTimeline === undefined ? 'Chat messages' : 'Chat and deliveries'}
              tabIndex={demoTimeline === undefined ? undefined : 0}
              data-testid="chat-list"
              onScroll={demoTimeline === undefined ? undefined : trackScroll}
            >
              {entries.map((entry) => {
                if (entry.kind === 'delivery') {
                  return (
                    <li key={`ball-${entry.seq}`} className="chat-delivery" data-delivery-seq={entry.seq}>
                      <span className="sr-only">Delivery: </span>
                      <span className="chat-delivery__over tabular-nums">{entry.ball.overLabel}</span>
                      <strong data-major={entry.ball.wicketDelta === 1 || (entry.ball.deliveryType === 'legal' && (entry.ball.runsDelta === 4 || entry.ball.runsDelta === 6))}>{entry.ball.label}</strong>
                    </li>
                  );
                }
                const message = entry.message;
                const isSelf = isSignedIn && message.isCurrentFan === true;
                return (
                  <li
                    key={message.id}
                    className={`chat-message${isSelf ? ' chat-message--self' : ''}${demoTimeline === undefined ? '' : ' chat-message--timeline'}`}
                    data-message-id={message.id}
                  >
                    {demoTimeline === undefined && (
                      <span className="chat-message__avatar" aria-hidden="true">
                        {getInitials(message.author)}
                      </span>
                    )}
                    <div className="chat-message__author-group">
                      <span className="chat-message__author">{message.author}</span>
                      {isSelf ? (
                        <span className="chat-message__self-marker"> (You)</span>
                      ) : null}
                    </div>
                    {message.overLabel && (
                      <span className="chat-message__over tabular-nums">
                        {demoTimeline === undefined && 'O.B '}{message.overLabel}
                      </span>
                    )}
                    <p className="chat-message__text">{message.text}</p>
                  </li>
                );
              })}
            </ol>
          )}
          {demoTimeline !== undefined && (newMessages > 0 || hasNewDelivery) && (
            <button type="button" className="btn btn--secondary chat-back-to-live" onClick={returnToLive}>
              {newMessages > 0 ? '↓ ' + newMessages + (newMessages === 1 ? ' new message' : ' new messages') : 'Back to live'}
            </button>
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
                Guests can read messages alongside the match. Sign in to post.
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
    </section>
  );
}
