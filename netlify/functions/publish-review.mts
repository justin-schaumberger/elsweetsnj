import type { FormSubmittedEvent } from '@netlify/functions';
import { getDb } from '../../db/index.js';
import { reviews } from '../../db/schema.js';
import { parseReview } from '../../lib/reviews.js';

export default {
  async formSubmitted(event: FormSubmittedEvent) {
    const review = parseReview(event.data);
    if (!review) return;

    await getDb().insert(reviews).values(review).onConflictDoNothing();
  },
};
