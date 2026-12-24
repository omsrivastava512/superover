export interface ChatMessage {
  readonly id: string;
  readonly author: string;
  readonly text: string;
  readonly overLabel: string;
  readonly isCurrentFan?: boolean | undefined;
}

export type ChatFeedView = 'populated' | 'empty';

export type ChatSendOutcome = 'accept' | 'sending' | 'moderated' | 'rate-limited';

export const CHAT_MESSAGES_FIXTURE: readonly ChatMessage[] = [
  {
    id: 'fixture-msg-1',
    author: 'Aarav',
    text: 'Great tight start from the seamers in the first over!',
    overLabel: '0.2',
  },
  {
    id: 'fixture-msg-2',
    author: 'Meera',
    text: 'Shot! Timed that boundary straight down the ground.',
    overLabel: '0.4',
  },
  {
    id: 'fixture-msg-3',
    author: 'Rohan',
    text: 'Huge wicket right after the four—this contest is heating up.',
    overLabel: '0.5',
  },
  {
    id: 'fixture-msg-4',
    author: 'Ananya Demo',
    text: 'Keeping an eye on the extras count, two free hits already in play.',
    overLabel: '1.1',
    isCurrentFan: true,
  },
  {
    id: 'fixture-msg-5',
    author: 'Vikram',
    text: 'Wide down leg adds another run. Pressure building on the bowler.',
    overLabel: '1.2',
  },
  {
    id: 'fixture-msg-6',
    author: 'Kavya',
    text: 'Reckon the next over goes for 11+ if the batters keep rotating strike.',
    overLabel: '1.4',
  },
];

export const CHAT_EMPTY_FIXTURE: readonly ChatMessage[] = [];

export const CHAT_SCRIPTED_RESPONSES = {
  sending: 'Sending message…',
  moderated:
    'Message blocked by demo moderation (scripted HTTP 422 outcome). Please keep chat respectful.',
  'rate-limited':
    'Rate limit reached: demo 5 messages per 10 seconds (scripted HTTP 429 outcome). Wait before sending again.',
} as const;
