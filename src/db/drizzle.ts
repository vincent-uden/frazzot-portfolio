import { createClient, type Client } from "@libsql/client";
import { type LibSQLDatabase, drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

declare global {
  var turso_client: Client | undefined;
  var turso_db: LibSQLDatabase<typeof schema> | undefined;
}

if (!process.env.TURSO_DATABASE_URL) {
  throw new Error("TURSO_DATABASE_URL is not set");
}

// Reuse the client across hot reloads in development instead of opening a new
// connection for every module reload.
export const client =
  global.turso_client ??
  createClient({
    url: process.env.TURSO_DATABASE_URL,
    authToken: process.env.TURSO_AUTH_TOKEN,
  });
global.turso_client = client;

export const db: LibSQLDatabase<typeof schema> =
  global.turso_db ?? drizzle(client, { schema });
global.turso_db = db;
