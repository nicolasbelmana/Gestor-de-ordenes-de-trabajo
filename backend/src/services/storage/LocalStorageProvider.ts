import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { RetrievedFile, StorageProvider, StoredFile } from "./StorageProvider.js";

export class LocalStorageProvider implements StorageProvider {
  constructor(
    private readonly root: string,
    private readonly publicBaseUrl: string
  ) {}

  async store(file: { buffer: Buffer; mimeType: string; originalName: string }): Promise<StoredFile> {
    await mkdir(this.root, { recursive: true });
    const extension = this.extensionFor(file.mimeType);
    const relativePath = `${randomUUID()}${extension}`;
    await writeFile(path.join(this.root, relativePath), file.buffer);
    return {
      url: `${this.publicBaseUrl}/${relativePath}`,
      relativePath
    };
  }

  async retrieve(relativePath: string): Promise<RetrievedFile | null> {
    if (!relativePath || path.basename(relativePath) !== relativePath) return null;

    const root = path.resolve(this.root);
    const filePath = path.resolve(root, relativePath);
    if (!filePath.startsWith(`${root}${path.sep}`)) return null;

    const mimeType = this.mimeTypeFor(relativePath);
    if (!mimeType) return null;

    try {
      return { buffer: await readFile(filePath), mimeType };
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  async delete(relativePath: string): Promise<void> {
    await unlink(path.join(this.root, relativePath)).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    });
  }

  private extensionFor(mimeType: string): string {
    if (mimeType === "image/png") return ".png";
    if (mimeType === "image/webp") return ".webp";
    return ".jpg";
  }

  private mimeTypeFor(relativePath: string): string | null {
    const extension = path.extname(relativePath).toLowerCase();
    if (extension === ".jpg" || extension === ".jpeg") return "image/jpeg";
    if (extension === ".png") return "image/png";
    if (extension === ".webp") return "image/webp";
    return null;
  }
}
