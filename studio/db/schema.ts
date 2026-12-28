import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
export const defaults=sqliteTable('studio_defaults',{
  owner:text('owner').primaryKey(),
  preferences:text('preferences').notNull()
});
