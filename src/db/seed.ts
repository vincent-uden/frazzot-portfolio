/**
 * Seed the Turso database from CSV exports of the old Supabase database.
 *
 * Usage:
 *   npm run db:seed              # reads ./data, inserts rows
 *   npm run db:seed -- --reset   # deletes existing rows first
 *   npm run db:seed -- --dir ./path/to/csvs
 *
 * The directory must contain one CSV per table. File names are matched
 * case-insensitively while ignoring separators and the Supabase `_rows` suffix,
 * so `GalleryImage.csv`, `gallery_image.csv` and `GalleryImage_rows.csv` all map
 * to the `GalleryImage` table. Column names are matched case-insensitively as
 * well.
 *
 * Existing IDs are preserved because `GalleryImage.categoryId` refers to
 * `ImageCategory.id`. Rows with a missing required column abort the seed
 * instead of silently inserting bad data.
 */
import "dotenv/config";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "csv-parse/sync";
import { client, db } from "./drizzle";
import {
  adminPasswords,
  blogLikes,
  galleryImages,
  imageCategories,
  sessionTokens,
} from "./schema";

type Row = Record<string, string>;

const args = process.argv.slice(2);

function argValue(name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

const dir = resolve(argValue("--dir") ?? process.env.SEED_DIR ?? "data");
const reset = args.includes("--reset");
const BATCH_SIZE = 50;

if (!existsSync(dir)) {
  throw new Error(`Seed directory "${dir}" does not exist`);
}

function normalize(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const csvFiles = new Map<string, string>();
for (const file of readdirSync(dir)) {
  if (!file.toLowerCase().endsWith(".csv")) {
    continue;
  }
  csvFiles.set(normalize(file.slice(0, -4)), resolve(dir, file));
}

function findCsv(table: string): string | undefined {
  const tableKey = normalize(table);

  const exact = csvFiles.get(tableKey);
  if (exact) {
    return exact;
  }

  // Supabase exports are commonly named `GalleryImage_rows.csv`.
  for (const [fileKey, file] of csvFiles) {
    if (fileKey === `${tableKey}rows` || fileKey.startsWith(tableKey)) {
      return file;
    }
  }

  return undefined;
}

function readRows(table: string): Row[] {
  const file = findCsv(table);
  if (!file) {
    console.warn(`! ${table}: no CSV found in ${dir}, skipping`);
    return [];
  }

  const rows = parse(readFileSync(file), {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true,
  }) as Row[];

  console.log(`- ${table}: ${rows.length} row(s) from ${file}`);
  return rows;
}

function column(row: Row, name: string): string | undefined {
  if (name in row) {
    return row[name];
  }
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(row)) {
    if (key.toLowerCase() === wanted) {
      return value;
    }
  }
  return undefined;
}

function isNull(value: string | undefined): boolean {
  if (value == null) {
    return true;
  }
  const trimmed = value.trim();
  return trimmed === "" || trimmed.toLowerCase() === "null";
}

function requiredText(row: Row, name: string, table: string): string {
  const value = column(row, name);
  if (isNull(value)) {
    throw new Error(`${table}: missing required column "${name}"`);
  }
  return value!;
}

function nullableText(row: Row, name: string, _table: string): string | null {
  const value = column(row, name);
  return isNull(value) ? null : value!;
}

function requiredInteger(row: Row, name: string, table: string): number {
  const value = requiredText(row, name, table);
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`${table}.${name}: "${value}" is not a number`);
  }
  return Math.trunc(parsed);
}

function integerWithDefault(
  row: Row,
  name: string,
  table: string,
  fallback: number
): number {
  if (isNull(column(row, name))) {
    return fallback;
  }
  return requiredInteger(row, name, table);
}

function parseTimestamp(value: string, context: string): Date {
  // Supabase exports `timestamp` columns as "2023-07-25 18:00:00.123".
  const iso = /^\d{4}-\d{2}-\d{2} \d/.test(value)
    ? value.replace(" ", "T")
    : value;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`${context}: "${value}" is not a valid timestamp`);
  }
  return date;
}

function timestampWithDefault(row: Row, name: string, table: string): Date {
  const value = column(row, name);
  if (isNull(value)) {
    return new Date();
  }
  return parseTimestamp(value!, `${table}.${name}`);
}

async function insertBatches<T>(
  label: string,
  rows: T[],
  insert: (batch: T[]) => Promise<unknown>
): Promise<void> {
  if (rows.length === 0) {
    return;
  }
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    await insert(rows.slice(i, i + BATCH_SIZE));
    console.log(
      `  ${label}: ${Math.min(i + BATCH_SIZE, rows.length)}/${rows.length}`
    );
  }
}

const categoryRows = readRows("ImageCategory").map((row) => ({
  id: requiredText(row, "id", "ImageCategory"),
  name: requiredText(row, "name", "ImageCategory"),
}));

const galleryRows = readRows("GalleryImage").map((row) => ({
  id: requiredText(row, "id", "GalleryImage"),
  name: requiredText(row, "name", "GalleryImage"),
  path: requiredText(row, "path", "GalleryImage"),
  w: requiredInteger(row, "w", "GalleryImage"),
  h: requiredInteger(row, "h", "GalleryImage"),
  thmb_w: requiredInteger(row, "thmb_w", "GalleryImage"),
  thmb_h: requiredInteger(row, "thmb_h", "GalleryImage"),
  createdAt: timestampWithDefault(row, "createdAt", "GalleryImage"),
  categoryId: nullableText(row, "categoryId", "GalleryImage"),
  url: nullableText(row, "url", "GalleryImage"),
  urlExpires: timestampWithDefault(row, "urlExpires", "GalleryImage"),
  urlLg: nullableText(row, "urlLg", "GalleryImage"),
  urlLgExpires: timestampWithDefault(row, "urlLgExpires", "GalleryImage"),
  displayIndex: integerWithDefault(row, "displayIndex", "GalleryImage", 0),
}));

const adminPasswordRows = readRows("AdminPassword").map((row) => ({
  id: requiredText(row, "id", "AdminPassword"),
  name: requiredText(row, "name", "AdminPassword"),
  hash: requiredText(row, "hash", "AdminPassword"),
}));

const sessionTokenRows = readRows("SessionToken").map((row) => ({
  id: requiredText(row, "id", "SessionToken"),
  token: requiredText(row, "token", "SessionToken"),
  expires: timestampWithDefault(row, "expires", "SessionToken"),
}));

const blogLikeRows = readRows("BlogLikes").map((row) => ({
  id: requiredText(row, "id", "BlogLikes"),
  fingerprint: requiredText(row, "fingerprint", "BlogLikes"),
  blogPost: requiredText(row, "blogPost", "BlogLikes"),
  createdAt: timestampWithDefault(row, "createdAt", "BlogLikes"),
}));

async function main(): Promise<void> {
  if (reset) {
    console.log("Deleting existing rows...");
    // Delete children before parents so foreign keys stay satisfied.
    await db.delete(galleryImages);
    await db.delete(blogLikes);
    await db.delete(sessionTokens);
    await db.delete(adminPasswords);
    await db.delete(imageCategories);
  }

  await insertBatches("ImageCategory", categoryRows, (batch) =>
    db.insert(imageCategories).values(batch).onConflictDoNothing()
  );
  await insertBatches("GalleryImage", galleryRows, (batch) =>
    db.insert(galleryImages).values(batch).onConflictDoNothing()
  );
  await insertBatches("AdminPassword", adminPasswordRows, (batch) =>
    db.insert(adminPasswords).values(batch).onConflictDoNothing()
  );
  await insertBatches("SessionToken", sessionTokenRows, (batch) =>
    db.insert(sessionTokens).values(batch).onConflictDoNothing()
  );
  await insertBatches("BlogLikes", blogLikeRows, (batch) =>
    db.insert(blogLikes).values(batch).onConflictDoNothing()
  );

  console.log("Seed complete");
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    client.close();
  });
