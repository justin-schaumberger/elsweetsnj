import { createHash } from 'node:crypto';

const flavors = new Set([
  'Brown Butter Chocolate Chip',
  'Cookies & Cream',
  'Kinder Bueno',
  'Brown Butter Biscoff Cookie Butter',
  'The Sampler Box',
]);

export function parseReview(data: Record<string, string>) {
  if (data['review-form'] !== 'reviews' || data['bot-field']) return null;

  const name = data.name?.trim();
  const text = data.review?.trim();
  const flavor = data.flavor;
  const rating = Number(data.rating);

  if (!name || name.length > 80 || !text || text.length > 2000 ||
      !flavors.has(flavor) || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return null;
  }

  // A retry of the same submission must not publish a duplicate review.
  // The hash also supports submissions made without JavaScript.
  const suppliedId = data['review-id'];
  const id = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(suppliedId ?? '')
    ? suppliedId
    : createHash('sha256').update(JSON.stringify({ name, flavor, rating, text })).digest('hex');

  return { id, name, flavor, rating, text };
}
