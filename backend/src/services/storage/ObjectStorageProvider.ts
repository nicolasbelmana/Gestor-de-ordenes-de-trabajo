import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import type { RetrievedFile, StorageProvider, StoredFile } from "./StorageProvider.js";

const imageTypes = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp"
} as const;

const imageTypesByExtension: Record<string, keyof typeof imageTypes> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp"
};

function isSupportedImageType(value: string): value is keyof typeof imageTypes {
  return Object.hasOwn(imageTypes, value);
}

export interface ObjectStorageConfiguration {
  endpoint: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
  region: string;
  publicFileBaseUrl: string;
}

export class ObjectStorageProvider implements StorageProvider {
  private readonly client: S3Client;

  constructor(private readonly configuration: ObjectStorageConfiguration) {
    this.client = new S3Client({
      endpoint: configuration.endpoint,
      region: configuration.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: configuration.accessKey,
        secretAccessKey: configuration.secretKey
      }
    });
  }

  async store(file: { buffer: Buffer; mimeType: string; originalName: string }): Promise<StoredFile> {
    if (!isSupportedImageType(file.mimeType)) {
      throw new Error("Unsupported image type for object storage");
    }
    const extension = imageTypes[file.mimeType];

    const relativePath = `${randomUUID()}${extension}`;
    await this.client.send(new PutObjectCommand({
      Bucket: this.configuration.bucket,
      Key: relativePath,
      Body: file.buffer,
      ContentType: file.mimeType
    }));

    return {
      url: `${this.configuration.publicFileBaseUrl}/${relativePath}`,
      relativePath
    };
  }

  async retrieve(relativePath: string): Promise<RetrievedFile | null> {
    if (!this.isSafeImageKey(relativePath)) return null;

    try {
      const response = await this.client.send(new GetObjectCommand({
        Bucket: this.configuration.bucket,
        Key: relativePath
      }));
      if (!response.Body) return null;
      const mimeType = imageTypesByExtension[path.extname(relativePath).toLowerCase()];
      if (!mimeType) return null;
      return {
        buffer: Buffer.from(await response.Body.transformToByteArray()),
        mimeType
      };
    } catch (error) {
      if (this.isNotFound(error)) return null;
      throw error;
    }
  }

  async delete(relativePath: string): Promise<void> {
    if (!this.isSafeImageKey(relativePath)) {
      throw new Error("Invalid object storage key");
    }
    await this.client.send(new DeleteObjectCommand({
      Bucket: this.configuration.bucket,
      Key: relativePath
    }));
  }

  private isSafeImageKey(relativePath: string): boolean {
    return Boolean(relativePath)
      && path.basename(relativePath) === relativePath
      && !relativePath.includes("\\")
      && relativePath.length <= 100
      && imageTypesByExtension[path.extname(relativePath).toLowerCase()] !== undefined;
  }

  private isNotFound(error: unknown): boolean {
    if (typeof error !== "object" || error === null) return false;
    if ("name" in error && (error.name === "NoSuchKey" || error.name === "NotFound")) {
      return true;
    }
    if (!("$metadata" in error) || typeof error.$metadata !== "object" || error.$metadata === null) {
      return false;
    }
    return "httpStatusCode" in error.$metadata && error.$metadata.httpStatusCode === 404;
  }
}
