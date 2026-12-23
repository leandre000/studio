import type { ReviewAction } from '@studio/shared';
import { createContext, use } from 'react';
import { decide, decideAll, getQueue, getReview, type QueueItem } from '../../../../lib/review.ts';

/** Where the queue gets its work, and what a decision does. */
interface QueueSource {
  getQueue: typeof getQueue;
  getReview: typeof getReview;
  decide: typeof decide;
  decideAll: typeof decideAll;
  /** Set where staff practise on made-up work (FR-SLS-006). Says how good a decision was. */
  practice?: { hintFor: (item: QueueItem, action: ReviewAction) => string };
}

/** Without a provider, the real one. */
export const QueueSource = createContext<QueueSource>({ getQueue, getReview, decide, decideAll });
export const useQueueSource = (): QueueSource => use(QueueSource);
