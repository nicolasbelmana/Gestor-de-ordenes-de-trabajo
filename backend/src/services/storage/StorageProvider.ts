export interface StoredFile {
  url: string;
  relativePath: string;
}

export interface RetrievedFile {
  buffer: Buffer;
  mimeType: string;
}

export interface StorageProvider {
  store(file: { buffer: Buffer; mimeType: string; originalName: string }): Promise<StoredFile>;
  retrieve(relativePath: string): Promise<RetrievedFile | null>;
  delete(relativePath: string): Promise<void>;
}
