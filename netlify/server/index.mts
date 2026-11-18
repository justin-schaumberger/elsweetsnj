import { desc } from 'drizzle-orm';
import { getDb } from '../../db/index.js';
import { reviews } from '../../db/schema.js';

export default async function (request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  if (new URL(request.url).pathname !== '/api/reviews') {
    return new Response('Not found', { status: 404, headers });
  }
  if (request.method !== 'GET') {
    return new Response('Method not allowed', {
      status: 405,
      headers: { ...headers, Allow: 'GET' },
    });
  }

  try {
    const latest = await getDb().select().from(reviews)
      .orderBy(desc(reviews.createdAt), desc(reviews.id)).limit(100);
    return Response.json({ reviews: latest }, { headers });
  } catch {
    return Response.json({ error: 'Reviews are temporarily unavailable. Please try again.' }, {
      status: 503,
      headers,
    });
  }
}

export const config = { path: '/api/reviews' };
