import { S3Client, S3ClientConfig } from "@aws-sdk/client-s3";

// R2 speaks the S3 API. S3_ENDPOINT is optional so an AWS bucket still works.
const s3Config: S3ClientConfig = {
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY!!,
    secretAccessKey: process.env.S3_SECRET_KEY!!,
  },
  region: process.env.S3_REGION || "auto",
  endpoint: process.env.S3_ENDPOINT ?? undefined,
};

export const s3 = new S3Client(s3Config);

export const S3_BUCKET_NAME = process.env.S3_BUCKET_NAME!!;

// 7 days, which is the max for both S3 and R2
export const MAX_URL_EXPIRES_IN = 604800;
