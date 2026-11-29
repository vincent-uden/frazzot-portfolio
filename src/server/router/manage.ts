import { TRPCError } from "@trpc/server";
import { z } from "zod";
import path from "path";
import * as fs from "fs";
import * as https from "https";
import { asc, desc, eq, gt, gte, sql } from "drizzle-orm";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { authenticate } from "./admin";
import { createRouter } from "./context";
import { db } from "../../db/drizzle";
import { galleryImages } from "../../db/schema";

import { S3_BUCKET_NAME, s3 } from "../s3";

const sharp = require("sharp");

function getSessionToken(
  rawHeaders: string[] | null | undefined
): string | null {
  if (rawHeaders == null) {
    return null;
  }
  for (const header of rawHeaders) {
    if (header.startsWith("session_token")) {
      const [_, token] = header.split("=");
      return token ?? null;
    }
  }
  return null;
}

export const manageRouter = createRouter()
  .middleware(async ({ ctx, next }) => {
    const token = getSessionToken(ctx.req?.rawHeaders);
    if (token != null && typeof token === "string") {
      const decoded = authenticate(token);
      if (
        decoded.authLevel == null ||
        decoded.authLevel > 0 ||
        decoded.expires < new Date()
      ) {
        throw new TRPCError({ code: "UNAUTHORIZED" });
      }
      return next();
    }
    throw new TRPCError({ code: "UNAUTHORIZED" });
  })
  .mutation("updateOne", {
    input: z.object({
      id: z.string(),
      name: z.string().optional(),
      path: z.string().optional(),
      w: z.number().optional(),
      h: z.number().optional(),
      thmb_w: z.number().optional(),
      thmb_h: z.number().optional(),
      categoryId: z.string().nullish().optional(),
      displayIndex: z.number().optional(),
    }),
    resolve: async ({ input }) => {
      const data: Record<string, any> = {};
      if (input.name != null) {
        data.name = input.name;
      }
      if (input.path != null) {
        data.path = input.path;
      }
      if (input.w != null) {
        data.w = input.w;
      }
      if (input.h != null) {
        data.h = input.h;
      }
      if (input.thmb_w != null) {
        data.thmb_w = input.thmb_w;
      }
      if (input.thmb_h != null) {
        data.thmb_h = input.thmb_h;
      }
      if (input.categoryId != null) {
        data.categoryId = input.categoryId;
      }
      if (input.displayIndex != null) {
        data.displayIndex = input.displayIndex;
      }

      return await db
        .update(galleryImages)
        .set(data)
        .where(eq(galleryImages.id, input.id));
    },
  })
  .mutation("deleteAll", {
    async resolve() {
      return await db.delete(galleryImages);
    },
  })
  .mutation("deleteById", {
    input: z.object({
      id: z.string(),
    }),
    async resolve({ input }) {
      return await db
        .delete(galleryImages)
        .where(eq(galleryImages.id, input.id));
    },
  })
  .mutation("s3InsertOne", {
    input: z.object({
      name: z.string(),
      type: z.string(),
    }),
    async resolve({ input }) {
      // R2 has no POST uploads, so this is a presigned PUT. Content-Type is
      // not signed, but the client sends it to set the object metadata.
      const contentType = input.type || "application/octet-stream";
      const url = await getSignedUrl(
        s3,
        new PutObjectCommand({
          Bucket: S3_BUCKET_NAME,
          Key: input.name,
          ContentType: contentType,
        }),
        { expiresIn: 900 }
      );
      return { url, contentType };
    },
  })
  .mutation("s3GenThumbnails", {
    input: z.object({
      src: z.string(),
      name: z.string(),
      categoryId: z.string().nullish(),
      replace: z.boolean().optional(),
    }),
    async resolve({ input }) {
      const command = new GetObjectCommand({
        Bucket: S3_BUCKET_NAME,
        Key: input.src,
      });
      const url = await getSignedUrl(s3, command, { expiresIn: 900 });

      const baseName = path.basename(input.src);
      const tmpPath = `/tmp/${baseName}`;
      const fileStream = fs.createWriteStream(tmpPath);

      await convertThumbnails(
        url,
        fileStream,
        baseName,
        tmpPath,
        input.name,
        input.categoryId!!,
        input.replace ?? false
      );
    },
  })
  .mutation("moveImageDisplayOrder", {
    input: z.object({
      id: z.string().uuid(),
      newI: z.number().int(),
    }),
    async resolve({ input }) {
      await db.transaction(async (tx) => {
        const img = await tx
          .select()
          .from(galleryImages)
          .where(eq(galleryImages.id, input.id));
        if (img.length > 0) {
          await tx
            .update(galleryImages)
            .set({ displayIndex: sql`${galleryImages.displayIndex} - 1` })
            .where(gt(galleryImages.displayIndex, img[0]!!.displayIndex));
          await tx
            .update(galleryImages)
            .set({ displayIndex: sql`${galleryImages.displayIndex} + 1` })
            .where(gte(galleryImages.displayIndex, input.newI));
          await tx
            .update(galleryImages)
            .set({ displayIndex: input.newI })
            .where(eq(galleryImages.id, img[0]!!.id));
        }
      });
    },
  });

async function convertThumbnails(
  url: string,
  fileStream: fs.WriteStream,
  baseName: string,
  tmpPath: string,
  inputName: string,
  categoryId: string,
  replace = false
) {
  return new Promise<void>((resolve, reject) => {
    https
      .get(url, async (res) => {
        try {
          if (res.statusCode !== 200) {
            throw new Error(
              `Could not download ${baseName} from storage: HTTP ${res.statusCode}`
            );
          }

          res.pipe(fileStream);

          await new Promise((fulfill) => fileStream.on("finish", fulfill));
          fileStream.close();

          const original = await sharp(tmpPath).metadata();
          const w = original.width as number;
          const h = original.height as number;

          // Validate before writing, so a bad file cannot clobber good objects.
          const existing = replace
            ? await resolveReplacement(baseName, w, h)
            : null;

          const { thmbW, thmbH } = await uploadThumbnails(tmpPath, baseName);

          if (existing == null) {
            const biggestDisplayIndex = (
              await db
                .select()
                .from(galleryImages)
                .orderBy(desc(galleryImages.displayIndex))
                .where(eq(galleryImages.categoryId, categoryId))
                .limit(1)
            )[0];

            await db.insert(galleryImages).values({
              name: inputName,
              path: baseName,
              w,
              h,
              thmb_w: thmbW,
              thmb_h: thmbH,
              categoryId: categoryId,
              displayIndex: (biggestDisplayIndex?.displayIndex ?? -1) + 1,
            });
          } else {
            // Update in place. name, categoryId and displayIndex are untouched.
            await db
              .update(galleryImages)
              .set({
                w,
                h,
                thmb_w: thmbW,
                thmb_h: thmbH,
                // Stale, so the gallery re-signs against the current bucket.
                url: null,
                urlLg: null,
                urlExpires: new Date(0),
                urlLgExpires: new Date(0),
              })
              .where(eq(galleryImages.id, existing.id));
          }

          cleanupTmp(baseName);

          resolve();
        } catch (err) {
          cleanupTmp(baseName);
          reject(err);
        }
      })
      .on("error", reject);
  });
}

async function resolveReplacement(baseName: string, w: number, h: number) {
  const existing = (
    await db
      .select()
      .from(galleryImages)
      .where(eq(galleryImages.path, baseName))
      .orderBy(asc(galleryImages.createdAt))
      .limit(1)
  )[0];

  if (existing == null) {
    throw new Error(
      `No existing image with path "${baseName}". Use "UPLOAD TO S3" to add it as a new image.`
    );
  }

  if (existing.w !== w || existing.h !== h) {
    const transposed = existing.w === h && existing.h === w;
    throw new Error(
      `Resolution mismatch for "${baseName}": the database expects ` +
        `${existing.w}x${existing.h}, but the uploaded file is ${w}x${h}. ` +
        "Nothing was written to storage or the database." +
        (transposed
          ? " The dimensions are transposed, which usually means the file has a different EXIF orientation than the original."
          : " Check that you are uploading the full-resolution original, not a resized copy.")
    );
  }

  return existing;
}

async function uploadThumbnails(tmpPath: string, baseName: string) {
  await sharp(tmpPath).resize(null, 240).toFile(`/tmp/1${baseName}`);
  await sharp(tmpPath).resize(null, 400).toFile(`/tmp/2${baseName}`);
  await sharp(tmpPath).resize(null, 1000).toFile(`/tmp/3${baseName}`);

  const targets: [string, string][] = [
    [`/tmp/1${baseName}`, `thumbnail/${baseName}`],
    [`/tmp/2${baseName}`, `thumbnail_md/${baseName}`],
    [`/tmp/3${baseName}`, `thumbnail_lg/${baseName}`],
  ];

  for (const [file, key] of targets) {
    await s3.send(
      new PutObjectCommand({
        Bucket: S3_BUCKET_NAME,
        Key: key,
        Body: fs.createReadStream(file),
      })
    );
  }

  const thmb = await sharp(`/tmp/1${baseName}`).metadata();

  return { thmbW: thmb.width as number, thmbH: thmb.height as number };
}

function cleanupTmp(baseName: string) {
  for (const file of [
    `/tmp/1${baseName}`,
    `/tmp/2${baseName}`,
    `/tmp/3${baseName}`,
    `/tmp/${baseName}`,
  ]) {
    fs.unlink(file, () => {});
  }
}
