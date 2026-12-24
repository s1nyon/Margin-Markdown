import type { MarginAnnotation } from "./types";

export interface RenderOptions {
  markdown: boolean;
  latex: boolean;
  breaks?: boolean;
  allowRemoteImages?: boolean;
}

export interface TaskRef {
  /** UTF-16 index of the space or x inside the brackets in the original source. */
  readonly offset: number;
  readonly checked: boolean;
}

export interface Preview {
  readonly html: string;
  /** In DOM order, one per .zmm-image-slot and .zmm-task-slot respectively. */
  readonly images: readonly { key: string; alt: string }[];
  readonly tasks: readonly TaskRef[];
}

export interface DraftSnapshot {
  readonly text: string;
  readonly saved: string;
  readonly revision: number;
  readonly status: "clean" | "dirty" | "saving" | "error" | "conflict" | "readonly";
  readonly message?: string;
  readonly external?: string;
}

export interface Draft {
  snapshot(): DraftSnapshot;
  /** Sends the current state immediately. Returns an unsubscribe function. */
  subscribe(listener: (state: DraftSnapshot) => void): () => void;
  /** False means stale revision or read-only. Re-read the snapshot before retrying. */
  edit(text: string, revision: number): boolean;
  toggleTask(task: TaskRef, revision: number): boolean;
  insertImage(key: string, from: number, to: number, revision: number): boolean;
  flush(): Promise<boolean>;
  cancel(): boolean;
  resolveConflict(choice: "local" | "external"): boolean;
  /** Release this view, keeping failed or conflicting drafts available for recovery. */
  release(): void;
}

export interface DraftService {
  open(annotation: MarginAnnotation): Draft;
  flushAll(): Promise<boolean>;
}

export type ImageErrorCode =
  | "readonly" | "unsupported" | "missing" | "sync-disabled" | "download" | "storage";

export class ImageStoreError extends Error {
  constructor(readonly code: ImageErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ImageStoreError";
  }
}

export interface ImageStorageStats {
  readonly archiveNotes: number;
  readonly totalImages: number;
  readonly localFiles: number;
  readonly totalBytes: number;
  readonly unreferencedImages: number;
}

export interface ImageService {
  /** The local annotation item ID, not the PDF ID. */
  importImage(annotationID: number, blob: Blob): Promise<{ key: string }>;
  /** Resolve in the library of this PDF. The view owns any object URL it creates. */
  resolve(attachmentID: number, key: string): Promise<Blob>;
  setMaxWidth?(maxWidth: number): void;
  getStats?(): Promise<ImageStorageStats>;
  cleanupUnreferencedImages?(): Promise<{ removed: number; freedBytes: number }>;
}

export interface ReaderBackend {
  list(attachmentID: number): MarginAnnotation[];
  readonly drafts: DraftService;
  readonly images: ImageService;
}
