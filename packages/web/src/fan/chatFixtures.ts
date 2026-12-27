export interface ChatMessage {
  readonly id: string;
  readonly author: string;
  readonly text: string;
  readonly overLabel: string;
  readonly deliverySeq?: number | undefined;
  readonly isCurrentFan?: boolean | undefined;
}

export type ChatFeedView = 'populated' | 'empty';

export type ChatSendOutcome = 'accept' | 'failed' | 'sending' | 'moderated' | 'rate-limited';

export const CHAT_RATE_LIMIT_MAX_MESSAGES = 5;
export const CHAT_RATE_LIMIT_WINDOW_MS = 10_000;

export interface ChatRateLimitResult {
  readonly allowed: boolean;
  readonly timestamps: readonly number[];
  readonly retryAfterMs: number;
  readonly remaining: number;
}

/**
 * Pure deterministic sliding-window rate limiter matching M5 (5 messages / 10s).
 * Takes injected nowMs so tests and future backend adapters share the exact contract.
 */
export function evaluateChatRateLimit(
  previousTimestamps: readonly number[],
  nowMs: number,
  maxMessages: number = CHAT_RATE_LIMIT_MAX_MESSAGES,
  windowMs: number = CHAT_RATE_LIMIT_WINDOW_MS,
): ChatRateLimitResult {
  const active = previousTimestamps.filter((ts) => nowMs - ts < windowMs);
  if (active.length >= maxMessages) {
    const oldest = active[0] ?? nowMs;
    const retryAfterMs = Math.max(0, windowMs - (nowMs - oldest));
    return {
      allowed: false,
      timestamps: active,
      retryAfterMs,
      remaining: 0,
    };
  }
  const nextTimestamps = [...active, nowMs];
  return {
    allowed: true,
    timestamps: nextTimestamps,
    retryAfterMs: 0,
    remaining: Math.max(0, maxMessages - nextTimestamps.length),
  };
}

export const CHAT_MESSAGES_FIXTURE: readonly ChatMessage[] = [
  {
    id: 'fixture-msg-1',
    deliverySeq: 2,
    author: 'Aarav',
    text: 'Great tight start from the seamers in the first over!',
    overLabel: '0.2',
  },
  {
    id: 'fixture-msg-2',
    deliverySeq: 5,
    author: 'Meera',
    text: 'Shot! Timed that boundary straight down the ground.',
    overLabel: '0.4',
  },
  {
    id: 'fixture-msg-3',
    deliverySeq: 7,
    author: 'Rohan',
    text: 'Huge wicket right after the four, this contest is heating up.',
    overLabel: '0.5',
  },
  {
    id: 'fixture-msg-4',
    deliverySeq: 11,
    author: 'Ananya',
    text: 'Keeping an eye on the extras count, two free hits already in play.',
    overLabel: '1.1',
    isCurrentFan: true,
  },
  {
    id: 'fixture-msg-5',
    deliverySeq: 12,
    author: 'Vikram',
    text: 'Wide down leg adds another run. Pressure building on the bowler.',
    overLabel: '1.2',
  },
  {
    id: 'fixture-msg-6',
    deliverySeq: 15,
    author: 'Kavya',
    text: 'Reckon the next over goes for 11+ if the batters keep rotating strike.',
    overLabel: '1.4',
  },
];

export const CHAT_EMPTY_FIXTURE: readonly ChatMessage[] = [];

export const CHAT_SCRIPTED_RESPONSES = {
  sending: 'Sending message…',
  moderated:
    'Message blocked by moderation. Please keep chat respectful.',
  'rate-limited':
    'Rate limit reached: 5 messages per 10 seconds. Wait before sending again.',
} as const;
