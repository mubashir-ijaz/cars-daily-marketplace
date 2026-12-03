import type { FeedbackType } from './feedback';

/** Button labels (shared by the cards and the "Your feedback" table). */
export const FEEDBACK: Record<FeedbackType, { label: string; done: string; tone: 'good' | 'bad' }> = {
  good: { label: 'Good', done: 'Marked good', tone: 'good' },
  wrong_mmr: { label: 'Wrong MMR', done: 'Marked wrong MMR', tone: 'bad' },
  dealer: { label: 'Dealer', done: 'Marked dealer', tone: 'bad' },
  bad_seller: { label: 'Bad seller', done: 'Marked bad seller', tone: 'bad' },
};
