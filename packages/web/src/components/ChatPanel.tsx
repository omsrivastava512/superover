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
import { resolveBallsWithOverInfo } from './BallFeed';
import '../styles/chat.css';

export interface ChatPanelProps {
  readonly isSignedIn: boolean;
  readonly fanName?: string | undefined;
  readonly onRequestAuth: () => void;
  readonly draft?: string;
  readonly onDraftChange?: (value: string) => void;
  readonly now?: (() => number) | undefined;
  /** Hides the post-send counter and rate-limit banner; the limit still applies. */
  readonly hideSendNotices?: boolean | undefined;
  /** Test seam for scripted send outcomes and empty-feed preview. */
  readonly sendOutcome?: ChatSendOutcome | undefined;
  readonly previewFeedView?: ChatFeedView | undefined;
  readonly onFeedViewChange?: ((view: ChatFeedView) => void) | undefined;
  readonly timeline?: {
    readonly deliveries: readonly BallRow[];
    readonly loading?: boolean;
    readonly error?: boolean;
    readonly retry?: () => void;
    readonly reconnecting?: boolean;
    readonly connected?: boolean | undefined;
    readonly messages?: readonly ChatMessage[];
    readonly onAccept?: (message: ChatMessage) => void;
  } | undefined;
}

type ChatEntry =
  | { readonly kind: 'delivery'; readonly seq: number; readonly ball: BallRow }
  | { readonly kind: 'message'; readonly seq: number; readonly message: ChatMessage };

function makeChatEntries(deliveries: readonly BallRow[], messages: readonly ChatMessage[]): readonly ChatEntry[] {
  const uniqueBalls = new Map(deliveries.map((ball) => [ball.seq, ball]));
  const uniqueMessages = new Map(messages.map((message) => [message.id, message]));
  const ordered = [...uniqueBalls.values()].sort((a, b) => a.seq - b.seq);
  const cursor = ordered.at(-1)?.seq ?? Infinity;
  const entries: ChatEntry[] = [
    ...resolveBallsWithOverInfo(ordered).map(({ ball, displayOverLabel }) => ({
      kind: 'delivery' as const,
      seq: ball.seq,
      ball: displayOverLabel ? { ...ball, overLabel: displayOverLabel } : ball,
    })),
    ...[...uniqueMessages.values()].flatMap((message) => {
      const seq = message.deliverySeq ?? (cursor === Infinity ? Number.MAX_SAFE_INTEGER : cursor);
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
  | { readonly kind: 'rate-limited'; readonly retryAfterMs: number; readonly text: string; readonly detail: string }
  | { readonly kind: 'failed' }
  | null;

interface ChatComposerProps {
  readonly onRequestAuth: (() => void) | undefined;
  readonly draft: string;
  readonly setDraft: (value: string) => void;
  readonly fanName: string | undefined;
  readonly nextOutcome: ChatSendOutcome;
  readonly feedback: FeedbackState;
  readonly hideSendNotices: boolean;
  readonly onFeedbackChange: (next: FeedbackState) => void;
  readonly onTryAcceptMessage: (author: string, text: string) => {
    readonly allowed: boolean;
    readonly retryAfterMs: number;
    readonly remaining: number;
  };
}

function deliveryLabel(ball: BallRow) {
  const runs = ball.batRuns ?? (ball.deliveryType === 'legal' ? ball.runsDelta :
    ball.deliveryType === 'no-ball' ? Number(/\+(\d+)$/.exec(ball.label)?.[1] ?? 0) : 0);
  const outcome = ball.wicketDelta ? 'WICKET' : runs === 4 ? 'FOUR' : runs === 6 ? 'SIX' : '';
  const extra = ball.deliveryType === 'wide' ? 'WIDE' : ball.deliveryType === 'no-ball' ? 'NO-BALL' : '';
  return [extra, outcome].filter(Boolean).join(' + ') ||
    (ball.runsDelta === 0 ? 'DOT BALL' : ball.runsDelta === 1 ? 'SINGLE' : ball.runsDelta + ' RUNS');
}

function authorColor(author: string) {
  const colors = ['#62d7ca', '#ffb57a', '#c6a7ff', '#8fc8ff', '#ff9fbf'];
  const index = Array.from(author).reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % colors.length, 0);
  return colors[index];
}

function ChatComposer({
  onRequestAuth,
  draft,
  setDraft,
  fanName,
  nextOutcome,
  feedback,
  hideSendNotices,
  onFeedbackChange,
  onTryAcceptMessage,
}: ChatComposerProps) {
  const inputId = useId();
  const validationId = useId();

  const [validationError, setValidationError] = useState<string | null>(null);

  const [seconds, setSeconds] = useState(0);
  const retryAfterMs = feedback?.kind === 'rate-limited' ? feedback.retryAfterMs : 0;
  useEffect(() => {
    if (!retryAfterMs) {
      setSeconds(0);
      return;
    }
    const end = Date.now() + retryAfterMs;
    setSeconds(Math.ceil(retryAfterMs / 1000));
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [retryAfterMs]);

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
    if (onRequestAuth) {
      onRequestAuth();
      return;
    }
    if (isSending || seconds > 0) {
      return;
    }

    const trimmed = draft.trim();
    if (trimmed.length === 0) {
      setValidationError('Enter a message before sending.');
      onFeedbackChange(null);
      return;
    }

    setValidationError(null);

    if (nextOutcome === 'failed') {
      onFeedbackChange({ kind: 'failed' });
      return;
    }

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
        retryAfterMs: 10000,
        text: CHAT_SCRIPTED_RESPONSES['rate-limited'],
        detail:
          'Message was not added to the feed. Wait before retrying.',
      });
      return;
    }

    const rateLimit = onTryAcceptMessage(resolvedAuthor, trimmed);
    if (!rateLimit.allowed) {
      onFeedbackChange({
        kind: 'rate-limited',
        retryAfterMs: rateLimit.retryAfterMs,
        text: CHAT_SCRIPTED_RESPONSES['rate-limited'],
        detail: 'Message was not added to the feed.',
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
            placeholder="Join the conversation…"
            autoComplete="off"
            aria-invalid={validationError !== null ? true : undefined}
            aria-describedby={validationError !== null ? validationId : undefined}
          />
          {onRequestAuth ? (
            <button type="submit" className="btn btn--action" aria-label="Sign in to chat">Sign in</button>
          ) : (
            <button type="submit" className="btn btn--action" disabled={isSending || seconds > 0 || !draft.trim()} aria-label="Send">
              ➤
            </button>
          )}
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

      {feedback?.kind === 'accepted' && !hideSendNotices ? (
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

      {feedback?.kind === 'failed' && (
        <div role="alert">Message failed. <button type="submit" disabled={!draft.trim()}>Retry</button></div>
      )}
      {feedback?.kind === 'rate-limited' && seconds > 0 && !hideSendNotices ? (
        <div
          className="chat-feedback chat-feedback--rate-limited"
          data-tone="warn"
          role="alert"
        >
          <div className="chat-feedback__content">
            <strong>Rate limit reached · {seconds}s</strong>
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
  draft,
  onDraftChange,
  now = defaultNow,
  hideSendNotices = false,
  sendOutcome,
  previewFeedView,
  onFeedViewChange,
  timeline,
}: ChatPanelProps) {
  const [localDraft, setLocalDraft] = useState('');
  const [internalFeedView, setFeedView] = useState<ChatFeedView>('populated');
  const feedView = previewFeedView ?? internalFeedView;
  const nextOutcome = sendOutcome ?? 'accept';
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [messages, setMessages] = useState<readonly ChatMessage[]>(CHAT_MESSAGES_FIXTURE);
  const [nextId, setNextId] = useState(1);
  const sendTimestampsRef = useRef<readonly number[]>([]);

  const initialFailure = timeline?.error && !timeline.deliveries.length && !timeline.messages && messages === CHAT_MESSAGES_FIXTURE;
  const visibleMessages = feedView === 'populated' && !timeline?.loading && !initialFailure
    ? (timeline?.messages ?? messages)
    : CHAT_EMPTY_FIXTURE;
  const entries = makeChatEntries(timeline?.deliveries ?? [], visibleMessages);
  const messageIds = new Set(entries.flatMap((entry) => entry.kind === 'message' ? [entry.message.id] : []));
  const messageCount = messageIds.size;
  const listRef = useRef<HTMLOListElement>(null);
  const followsLatest = useRef(true);
  const [newMessages, setNewMessages] = useState(0);
  const [hasNewDelivery, setHasNewDelivery] = useState(false);
  const lastEntry = entries.filter((entry) => entry.kind === 'delivery').at(-1);
  const latestDeliverySeq = lastEntry?.seq;
  const lastVisible = useRef({ messageIds, latestDeliverySeq });

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) {
      if (followsLatest.current) {
        list.scrollTop = list.scrollHeight;
      } else {
        const gained = [...messageIds].filter((id) => !lastVisible.current.messageIds.has(id)).length;
        if (gained > 0) setNewMessages((count) => count + gained);
        if (latestDeliverySeq !== lastVisible.current.latestDeliverySeq) setHasNewDelivery(true);
      }
    }
    lastVisible.current = { messageIds, latestDeliverySeq };
  }, [messageIds, latestDeliverySeq]);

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

  const wasSignedIn = useRef(isSignedIn);
  useEffect(() => {
    if (wasSignedIn.current && !isSignedIn) {
      setFeedback(null);
      (onDraftChange ?? setLocalDraft)('');
    }
    wasSignedIn.current = isSignedIn;
  }, [isSignedIn, onDraftChange]);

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

    const lastDelivery = lastEntry?.kind === 'delivery' ? lastEntry.ball : undefined;
    const newMessage: ChatMessage = {
      id: `demo-msg-${timeline?.messages ? timeline.messages.length + 1 : nextId}`,
      author,
      text,
      overLabel: lastDelivery?.overLabel?.replace(/ (WD|NB)$/i, '') ?? '-',
      deliverySeq: lastDelivery?.seq ?? (timeline ? 0 : undefined),
      isCurrentFan: true,
    };
    if (timeline?.onAccept) {
      timeline.onAccept(newMessage);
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
              <h3 className="ledger__title">THE STANDS.</h3>
            </div>
            <span className="ledger__meta" data-live={timeline?.connected && !timeline.loading && !timeline.error} aria-live="polite">
              {timeline?.loading ? 'Loading' : timeline?.error ? 'Unavailable' : timeline?.connected ? '● Live' : timeline?.reconnecting ? 'Reconnecting…' : 'Disconnected'}
            </span>
          </div>
          {timeline?.connected === false && !timeline.loading && !timeline.error && entries.length === 0 && (
            <p className="chat-empty">Waiting for a connection…</p>
          )}
          {timeline?.loading && <div className="chat-loading" role="status">Loading chat…</div>}
          {timeline?.error && (
            <div className="chat-error" role="alert">Unable to load chat. <button type="button" onClick={timeline.retry}>Retry</button></div>
          )}
          {!timeline?.loading && !timeline?.error && timeline?.connected !== false && messageCount === 0 && (
            <p className="chat-empty" data-testid="chat-empty">No chat messages yet</p>
          )}
          {entries.length > 0 && (
            <ol
              ref={listRef}
              className="chat-list chat-list--timeline"
              aria-label="Chat and deliveries"
              tabIndex={0}
              data-testid="chat-list"
              onScroll={trackScroll}
            >
              {entries.map((entry, index) => {
                if (entry.kind === 'delivery') {
                  if (entries[index - 1]?.kind === 'delivery') return null;
                  const run = [];
                  for (let i = index; i < entries.length; i++) {
                    const next = entries[i];
                    if (next?.kind !== 'delivery') break;
                    const label = deliveryLabel(next.ball);
                    run.push(
                      <span key={next.seq} className="chat-delivery" data-delivery-seq={next.seq}>
                        <span className="chat-delivery__over tabular-nums">{next.ball.overLabel?.replace(/ (WD|NB)$/i, '') ?? '-'}</span>
                        <strong data-major={/FOUR|SIX|WICKET/.test(label)}>· {label}</strong>
                      </span>,
                    );
                  }
                  return (
                    <li key={'ball-' + entry.seq} className="chat-deliveries">
                      <span className="sr-only">Deliveries: </span>
                      {run}
                    </li>
                  );
                }
                const message = entry.message;
                const isSelf = isSignedIn && message.isCurrentFan === true;
                return (
                  <li
                    key={message.id}
                    className={`chat-message${isSelf ? ' chat-message--self' : ''}`}
                    data-message-id={message.id}
                  >
                    <span className="chat-message__over tabular-nums">{message.overLabel || '-'}</span>
                    <span className="chat-message__author" style={{ color: authorColor(message.author) }}>
                      {isSelf ? 'You' : message.author}
                    </span>
                    <p className="chat-message__text">{message.text}</p>
                  </li>
                );
              })}
            </ol>
          )}
          {(newMessages > 0 || hasNewDelivery) && (
            <button type="button" className="btn btn--secondary chat-back-to-live" onClick={returnToLive}>
              {newMessages > 0 ? '↓ ' + newMessages + (newMessages === 1 ? ' new message' : ' new messages') : 'Back to live'}
            </button>
          )}
        </section>

        <div className="chat-side">
          <section
            className="chat-action-card"
            aria-label="Chat composer"
            data-testid={isSignedIn ? undefined : 'chat-guest-prompt'}
          >
            <ChatComposer
              onRequestAuth={isSignedIn ? undefined : onRequestAuth}
              draft={draft ?? localDraft}
              setDraft={onDraftChange ?? setLocalDraft}
              fanName={fanName}
              nextOutcome={nextOutcome}
              feedback={isSignedIn ? feedback : null}
              hideSendNotices={hideSendNotices}
              onFeedbackChange={setFeedback}
              onTryAcceptMessage={handleTryAcceptMessage}
            />
          </section>
        </div>
      </div>
    </section>
  );
}
