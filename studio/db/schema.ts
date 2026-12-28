import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
export const defaults=sqliteTable('studio_defaults',{
  owner:text('owner').primaryKey(),
  preferences:text('preferences').notNull()
});
export const jobs=sqliteTable('release_jobs',{
 id:text('id').primaryKey(),owner:text('owner').notNull(),payload:text('payload').notNull(),
 state:text('state').notNull(),updated:text('updated').notNull(),video:text('video')
});
