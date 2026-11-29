import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import "dotenv/config";
import { type ImageCategory, galleryImages, imageCategories } from "./schema";
import { eq } from "drizzle-orm";

if (!process.env.TURSO_DATABASE_URL) {
  throw new Error("TURSO_DATABASE_URL is not set");
}

const client = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});
const db = drizzle(client, { logger: true });

async function generateNewDisplayOrder(category: ImageCategory) {
  console.log("Updating: ", category.name);
  const out = await db
    .select()
    .from(galleryImages)
    .where(eq(galleryImages.categoryId, category.id))
    .orderBy(galleryImages.displayIndex);

  await db.transaction(async (tx) => {
    for (let i = 0; i < out.length; i++) {
      const image = out[i];
      if (image != null) {
        await tx
          .update(galleryImages)
          .set({ displayIndex: i })
          .where(eq(galleryImages.id, image.id));
      }
    }
  });

  return out;
}

async function main(): Promise<void> {
  const categories = await db.select().from(imageCategories);
  console.log(categories);

  for (const category of categories) {
    await generateNewDisplayOrder(category);
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    client.close();
  });
