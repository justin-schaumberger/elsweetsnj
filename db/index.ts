import { drizzle } from 'drizzle-orm/netlify-db';
import * as schema from './schema.js';

// Initialize on first use, when the platform's database connection is available.
function createDb() {
  return drizzle({ schema });
}

let client: ReturnType<typeof createDb> | undefined;

export function getDb() {
  return client ??= createDb();
}
