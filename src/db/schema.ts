import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/**
 * IDs are stored as UUID strings in a text column. SQLite/libSQL has no native
 * uuid type or `gen_random_uuid()`, so new rows get their UUID generated in
 * JavaScript when the id is omitted. IDs imported from the old database keep
 * their original values.
 */
const uuid = (name: string) =>
  text(name)
    .primaryKey()
    .$defaultFn(() => randomUUID());

/** SQLite has no timestamp type; store unix seconds and map to/from Date. */
const timestamp = (name: string) =>
  integer(name, { mode: "timestamp" })
    .default(sql`(unixepoch())`)
    .notNull();

export const galleryImages = sqliteTable("GalleryImage", {
  id: uuid("id"),
  name: text("name").notNull(),
  path: text("path").notNull(),
  w: integer("w").notNull(),
  h: integer("h").notNull(),
  thmb_w: integer("thmb_w").notNull(),
  thmb_h: integer("thmb_h").notNull(),
  createdAt: timestamp("createdAt"),
  categoryId: text("categoryId").references(() => imageCategories.id, {
    onDelete: "cascade",
    onUpdate: "cascade",
  }),
  url: text("url"),
  urlExpires: timestamp("urlExpires"),
  urlLg: text("urlLg"),
  urlLgExpires: timestamp("urlLgExpires"),
  displayIndex: integer("displayIndex").default(0).notNull(),
  cloudflareUrl: text("cloudflareUrl"),
});

export const adminPasswords = sqliteTable(
  "AdminPassword",
  {
    id: uuid("id"),
    name: text("name").notNull(),
    hash: text("hash").notNull(),
  },
  (table) => [uniqueIndex("AdminPassword_name_key").on(table.name)]
);

export const imageCategories = sqliteTable(
  "ImageCategory",
  {
    id: uuid("id"),
    name: text("name").notNull(),
  },
  (table) => [uniqueIndex("ImageCategory_name_key").on(table.name)]
);

export const sessionTokens = sqliteTable(
  "SessionToken",
  {
    id: uuid("id"),
    token: text("token").notNull(),
    expires: timestamp("expires"),
  },
  (table) => [uniqueIndex("SessionToken_token_key").on(table.token)]
);

export const blogLikes = sqliteTable("BlogLikes", {
  id: uuid("id"),
  fingerprint: text("fingerprint").notNull(),
  blogPost: text("blogPost").notNull(),
  createdAt: timestamp("createdAt"),
});

export type GalleryImage = typeof galleryImages.$inferSelect;
export type AdminPassword = typeof adminPasswords.$inferSelect;
export type ImageCategory = typeof imageCategories.$inferSelect;
export type SessionToken = typeof sessionTokens.$inferSelect;
export type BlogLike = typeof blogLikes.$inferSelect;
