import { pgTable, text, integer, primaryKey } from "drizzle-orm/pg-core";
export const previews = pgTable(
  "previews",
  {
    session: text().notNull(),
    slot: integer().notNull(),
    tier: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.session, t.slot] })],
);
import { uniqueIndex } from "drizzle-orm/pg-core";
export const orders = pgTable(
  "orders",
  {
    asset: text().primaryKey(),
    tier: integer().notNull(),
    active: integer(),
    expiry: integer().notNull(),
    item: text().unique(),
    owner: text().notNull(),
    done: integer().default(0).notNull(),
    word: text(),
    signature: text(),
  },
  (t) => [uniqueIndex("order_active").on(t.active)],
);
