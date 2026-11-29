// Run with "npm run db:migrate" (drizzle-kit) or "npx tsx src/db/migrate.ts"
// (programmatic migrator). Applies the SQL files in ./drizzle to the database
// configured in .env.
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import "dotenv/config";

if (!process.env.TURSO_DATABASE_URL) {
  throw new Error("TURSO_DATABASE_URL is not set");
}

const client = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});
const db = drizzle(client);

async function main(): Promise<void> {
  await migrate(db, { migrationsFolder: "drizzle" });
  console.log("Migration complete");
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    client.close();
  });
