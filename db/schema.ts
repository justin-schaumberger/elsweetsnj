import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, varchar } from 'drizzle-orm/pg-core';

export const reviews = pgTable('reviews', {
  id: text('id').primaryKey(),
  name: varchar('name', { length: 80 }).notNull(),
  flavor: varchar('flavor', { length: 80 }).notNull(),
  rating: integer('rating').notNull(),
  text: varchar('text', { length: 2000 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('reviews_rating_range', sql`${table.rating} BETWEEN 1 AND 5`),
  index('reviews_created_at_idx').on(table.createdAt),
]);
