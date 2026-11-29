import { S3Client, S3ClientConfig } from "@aws-sdk/client-s3";

/**
 * Shared object-storage client.
 *
 * Storage is Cloudflare R2, which speaks the S3 API, so the AWS SDK is used
 * unchanged. R2 only needs two extra bits of configuration:
 *
 *   - `endpoint`: https://<ACCOUNT_ID>.r2.cloudflarestorage.com
 *   - `region`: "auto" (R2 has no real regions)
 *
 * Leaving S3_ENDPOINT unset falls back to the AWS default endpoint, so this
 * file keeps working against a plain S3 bucket.
 *
 * Note: if @aws-sdk/client-s3 is ever upgraded past ~3.729, newer versions add
 * default request checksums (x-amz-checksum-crc32) that R2 rejects. Set
 * `requestChecksumCalculation: "WHEN_REQUIRED"` when upgrading.
 */
const endpoint = process.env.S3_ENDPOINT;

const s3Config: S3ClientConfig = {
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY!!,
    secretAccessKey: process.env.S3_SECRET_KEY!!,
  },
  region: process.env.S3_REGION || "auto",
  endpoint: endpoint ?? undefined,
};

export const s3 = new S3Client(s3Config);

export const S3_BUCKET_NAME = process.env.S3_BUCKET_NAME!!;

/**
 * Presigned URL lifetime for thumbnails. 7 days is the maximum accepted by
 * both S3 and R2 (604800 seconds).
 */
export const MAX_URL_EXPIRES_IN = 604800;
