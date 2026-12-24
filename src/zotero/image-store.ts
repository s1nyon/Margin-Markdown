import {
  ImageStoreError,
  type ImageService,
  type ImageStorageStats,
} from "../core/contracts";
import { validImageKey } from "../core/drafts";

const TAG = "zmm-image-store";
const TITLE = "[Margin Markdown 图片库]";
const MAX_BYTES = 32 * 1024 * 1024;
const DEFAULT_MAX_WIDTH = 1600;
const JPEG_QUALITY = 0.86;
const PNG_TO_JPEG_MIN_BYTES = 160 * 1024;
const HASH_ATTR_PREFIX = "zmm-sha256:";
const ATT_REF_PATTERN = /zmm-att:\/\/([A-Z2-9]{8})/g;
const ACCEPTED_INPUT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/bmp",
]);

// Keep version-specific host calls here. The front end never receives filesystem paths.
function host() { return Zotero as any; }

function missing(): never {
  throw new ImageStoreError("missing", "图片或归档笔记尚未同步，或已被移除");
}

function ensureStoredType(type: string): void {
  if (type !== "image/png" && type !== "image/jpeg") {
    throw new ImageStoreError("unsupported", "仅支持 PNG、JPEG、WebP、GIF 和 BMP 图片");
  }
}

function ensureInputType(type: string): void {
  if (!ACCEPTED_INPUT_TYPES.has(type)) {
    throw new ImageStoreError("unsupported", "仅支持 PNG、JPEG、WebP、GIF 和 BMP 图片");
  }
}

function checkSignature(type: string, bytes: Uint8Array): void {
  if (bytes.length > MAX_BYTES) {
    throw new ImageStoreError("unsupported", "图片超过 32 MiB 上限");
  }
  if (type === "image/png") {
    const prefix = [137, 80, 78, 71, 13, 10, 26, 10];
    if (!prefix.every((n, i) => bytes[i] === n)) {
      throw new ImageStoreError("unsupported", "PNG 图片格式校验失败");
    }
    return;
  }
  if (type === "image/jpeg") {
    if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) {
      throw new ImageStoreError("unsupported", "JPEG 图片格式校验失败");
    }
    return;
  }
  if (type === "image/webp") {
    const riff = [82, 73, 70, 70];
    const webp = [87, 69, 66, 80];
    if (!riff.every((n, i) => bytes[i] === n) || !webp.every((n, i) => bytes[i + 8] === n)) {
      throw new ImageStoreError("unsupported", "WebP 图片格式校验失败");
    }
    return;
  }
  if (type === "image/gif") {
    const gif = [71, 73, 70, 56];
    if (!gif.every((n, i) => bytes[i] === n)) {
      throw new ImageStoreError("unsupported", "GIF 图片格式校验失败");
    }
    return;
  }
  if (type === "image/bmp") {
    if (bytes[0] !== 66 || bytes[1] !== 77) {
      throw new ImageStoreError("unsupported", "BMP 图片格式校验失败");
    }
  }
}

function detectImageType(bytes: Uint8Array): string | undefined {
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n)) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) {
    return "image/jpeg";
  }
  if (bytes.length >= 12
    && [82, 73, 70, 70].every((n, i) => bytes[i] === n)
    && [87, 69, 66, 80].every((n, i) => bytes[i + 8] === n)) {
    return "image/webp";
  }
  if (bytes.length >= 4 && [71, 73, 70, 56].every((n, i) => bytes[i] === n)) {
    return "image/gif";
  }
  if (bytes.length >= 2 && bytes[0] === 66 && bytes[1] === 77) {
    return "image/bmp";
  }
  return undefined;
}

async function sha256Hex16(bytes: Uint8Array): Promise<string> {
  const subtle = host().getMainWindow?.()?.crypto?.subtle ?? globalThis.crypto?.subtle;
  if (subtle) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await subtle.digest("SHA-256", copy);
    return Array.from(new Uint8Array(digest).slice(0, 8))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Deterministic FNV-1a 64-bit fallback if WebCrypto is unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0xcbf29ce4;
  for (let i = 0; i < bytes.length; i++) {
    h1 = Math.imul(h1 ^ bytes[i]!, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ bytes[i]!, 0x01000193) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

function getPDF(id: number) {
  const pdf = host().Items.get(id);
  if (!pdf?.isPDFAttachment?.() || pdf.deleted || !validImageKey(pdf.key)) missing();
  return pdf;
}

function titleFor(pdf: any): string {
  return pdf.parentID ? TITLE : TITLE + " " + pdf.key;
}

function matchesArchive(note: any, pdf: any): boolean {
  return !!note?.isNote?.() && !note.deleted && note.libraryID === pdf.libraryID
    && (note.parentID || null) === (pdf.parentID || null)
    && note.hasTag(TAG) && note.getNoteTitle() === titleFor(pdf);
}

function findExistingKeyByHash(noteHtml: string, hash: string): string | undefined {
  const expectedAlt = `${HASH_ATTR_PREFIX}${hash}`;
  const imgTags = noteHtml.match(/<img\b[^>]*>/gi) ?? [];
  for (const tag of imgTags) {
    if (!tag.includes(expectedAlt)) continue;
    const keyMatch = tag.match(/data-attachment-key=["']([A-Z2-9]{8})["']/i);
    if (keyMatch?.[1]) return keyMatch[1];
  }
  return undefined;
}

function extractArchiveKeys(noteHtml: string): string[] {
  const keys = new Set<string>();
  const matches = noteHtml.matchAll(/data-attachment-key=["']([A-Z2-9]{8})["']/gi);
  for (const match of matches) {
    if (match[1]) keys.add(match[1]);
  }
  return [...keys];
}

function appendImageToNoteHtml(original: string, key: string, hash: string): string {
  const snippet = `<p><img data-attachment-key="${key}" alt="${HASH_ATTR_PREFIX}${hash}"></p>`;
  if (/<\/div>\s*$/i.test(original)) {
    return original.replace(/<\/div>\s*$/i, `${snippet}</div>`);
  }
  return `${original}${snippet}`;
}

function removeKeyFromNoteHtml(original: string, key: string): string {
  const pPattern = new RegExp(
    `<p>\\s*<img\\b[^>]*data-attachment-key=["']${key}["'][^>]*>\\s*</p>`,
    "gi",
  );
  let next = original.replace(pPattern, "");
  if (next === original) {
    const imgPattern = new RegExp(
      `<img\\b[^>]*data-attachment-key=["']${key}["'][^>]*>`,
      "gi",
    );
    next = original.replace(imgPattern, "");
  }
  return next;
}

async function archiveFor(pdf: any) {
  const z = host();
  let candidates: number[];
  if (pdf.parentID) {
    const parent = await z.Items.getAsync(pdf.parentID);
    if (!parent || parent.deleted || parent.libraryID !== pdf.libraryID) missing();
    candidates = parent.getNotes();
  } else {
    const search = new z.Search();
    search.libraryID = pdf.libraryID;
    search.addCondition("itemType", "is", "note");
    search.addCondition("tag", "is", TAG);
    candidates = await search.search();
  }
  for (const id of candidates) {
    const note = await z.Items.getAsync(id);
    if (matchesArchive(note, pdf)) return note;
  }
  const note = new z.Item("note");
  note.libraryID = pdf.libraryID;
  if (pdf.parentID) note.parentID = pdf.parentID;
  note.addTag(TAG);
  note.setNote('<div data-schema-version="9"><p>' + titleFor(pdf) + '</p></div>');
  await note.saveTx();
  return note;
}

async function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: "image/png" | "image/jpeg",
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((result) => resolve(result), type, quality);
    } catch {
      resolve(null);
    }
  });
}

function hasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  try {
    const data = ctx.getImageData(0, 0, width, height).data;
    // Sample every pixel (or stride for very large images) to detect alpha < 255
    const step = data.length > 4_000_000 ? 16 : 4;
    for (let i = 3; i < data.length; i += step) {
      if (data[i]! < 255) return true;
    }
    return false;
  } catch {
    return true;
  }
}

async function normalizeAndCompressImage(
  blob: Blob,
  maxWidth: number,
): Promise<{ blob: Blob; bytes: Uint8Array }> {
  if (blob.size > MAX_BYTES) {
    throw new ImageStoreError("unsupported", "图片超过 32 MiB 上限");
  }
  const rawBytes = new Uint8Array(await blob.arrayBuffer());
  const mimeType = blob.type || detectImageType(rawBytes) || "";
  ensureInputType(mimeType);
  checkSignature(mimeType, rawBytes);

  const needsTranscode = mimeType !== "image/png" && mimeType !== "image/jpeg";
  const win = host().getMainWindow?.() as (Window & {
    createImageBitmap?: typeof createImageBitmap;
    document?: Document;
    Blob?: typeof Blob;
  }) | undefined;
  const toHostBlob = (bytes: Uint8Array, type: string, fallback: Blob): Blob => {
    if (typeof win?.Blob === "function") {
      try {
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        return new win.Blob([copy], { type });
      } catch {
        // Fall through
      }
    }
    return fallback;
  };
  const doc = win?.document;

  if (!doc || typeof win?.createImageBitmap !== "function") {
    if (needsTranscode) {
      throw new ImageStoreError("unsupported", "当前运行环境无法转换此图片格式，请使用 PNG 或 JPEG");
    }
    return { blob: toHostBlob(rawBytes, mimeType, blob), bytes: rawBytes };
  }

  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await win.createImageBitmap(toHostBlob(rawBytes, mimeType, blob));
  } catch {
    // Graceful passthrough for already-valid PNG/JPEG when decoder is unavailable (e.g. mocks)
    if (needsTranscode) {
      throw new ImageStoreError("unsupported", "图片解码失败，请使用 PNG 或 JPEG");
    }
    return { blob: toHostBlob(rawBytes, mimeType, blob), bytes: rawBytes };
  }

  try {
    const srcW = bitmap.width;
    const srcH = bitmap.height;
    if (!(srcW > 0) || !(srcH > 0)) {
      if (needsTranscode) throw new ImageStoreError("unsupported", "无效图片尺寸");
      return { blob: toHostBlob(rawBytes, mimeType, blob), bytes: rawBytes };
    }

    const resized = maxWidth > 0 && srcW > maxWidth;
    const targetW = resized ? maxWidth : srcW;
    const targetH = resized ? Math.max(1, Math.round((srcH * maxWidth) / srcW)) : srcH;

    // Small native PNG/JPEG that doesn't need resize or transcode can pass through untouched
    if (!needsTranscode && !resized && blob.size <= PNG_TO_JPEG_MIN_BYTES) {
      return { blob: toHostBlob(rawBytes, mimeType, blob), bytes: rawBytes };
    }

    const canvas = doc.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      if (needsTranscode) throw new ImageStoreError("unsupported", "无法创建画布转换图片");
      return { blob: toHostBlob(rawBytes, mimeType, blob), bytes: rawBytes };
    }

    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    const opaque = mimeType === "image/jpeg" || !hasTransparency(ctx, targetW, targetH);

    let candidate: Blob | null = null;
    if (opaque) {
      const jpegBlob = await canvasToBlob(canvas, "image/jpeg", JPEG_QUALITY);
      if (jpegBlob && (needsTranscode || resized || jpegBlob.size < blob.size * 0.92)) {
        candidate = jpegBlob;
      }
    }
    if (!candidate && (needsTranscode || resized)) {
      candidate = await canvasToBlob(canvas, "image/png");
    }

    if (candidate && candidate.size > 0 && candidate.size <= MAX_BYTES) {
      // If original was already valid PNG/JPEG, not resized, and smaller than candidate, keep original
      if (!needsTranscode && !resized && blob.size <= candidate.size) {
        return { blob: toHostBlob(rawBytes, mimeType, blob), bytes: rawBytes };
      }
      const nextBytes = new Uint8Array(await candidate.arrayBuffer());
      checkSignature(candidate.type, nextBytes);
      return { blob: toHostBlob(nextBytes, candidate.type, candidate), bytes: nextBytes };
    }

    if (needsTranscode) {
      throw new ImageStoreError("unsupported", "图片转换失败，请使用 PNG 或 JPEG");
    }
    return { blob: toHostBlob(rawBytes, mimeType, blob), bytes: rawBytes };
  } finally {
    bitmap.close?.();
  }
}

export class ZoteroImageStore implements ImageService {
  private writes = new Map<string, Promise<unknown>>();
  private reads = new Map<string, Promise<Blob>>();
  private maxWidth = DEFAULT_MAX_WIDTH;

  setMaxWidth(maxWidth: number): void {
    if (!Number.isFinite(maxWidth)) {
      this.maxWidth = DEFAULT_MAX_WIDTH;
      return;
    }
    this.maxWidth = maxWidth <= 0 ? 0 : Math.min(3840, Math.max(640, Math.round(maxWidth)));
  }

  async importImage(annotationID: number, blob: Blob): Promise<{ key: string }> {
    try {
      const normalized = await normalizeAndCompressImage(blob, this.maxWidth);
      const hash = await sha256Hex16(normalized.bytes);
      const annotation = host().Items.get(annotationID);
      if (!annotation?.isAnnotation?.() || annotation.deleted) missing();
      const pdf = getPDF(annotation.parentID);
      if (pdf.libraryID !== annotation.libraryID) missing();
      const scope = pdf.libraryID + ":" + (pdf.parentID || pdf.key);
      const previous = this.writes.get(scope);
      const job = (async () => {
        if (previous) await previous.catch(() => undefined);
        const library = host().Libraries.get(pdf.libraryID);
        if (annotation.deleted || pdf.deleted || !annotation.isEditable() ||
          !library?.editable || !library.filesEditable) {
          throw new ImageStoreError("readonly", "此批注或文库没有图片写入权限");
        }
        const note = await archiveFor(pdf);
        if (!note.isEditable()) throw new ImageStoreError("readonly", "归档笔记为只读");

        // Content-hash deduplication within this archive note
        const currentHtml = String(note.getNote() ?? "");
        const existingKey = findExistingKeyByHash(currentHtml, hash);
        if (existingKey) {
          const existingImg = await host().Items.getByLibraryAndKeyAsync(pdf.libraryID, existingKey);
          if (
            existingImg?.isEmbeddedImageAttachment?.()
            && !existingImg.deleted
            && existingImg.parentID === note.id
          ) {
            return { key: existingKey };
          }
        }

        const image = await host().Attachments.importEmbeddedImage({
          blob: normalized.blob,
          parentItemID: note.id,
        });
        if (!validImageKey(image?.key) || image.parentID !== note.id || !matchesArchive(note, pdf)) {
          missing();
        }
        // Re-read after import so concurrent note content is preserved.
        const original = String(note.getNote() ?? "");
        const next = appendImageToNoteHtml(original, image.key, hash);
        if (next === original) throw new ImageStoreError("storage", "归档笔记已改变，请重试");
        note.setNote(next);
        try {
          await note.saveTx();
        } catch (error) {
          if (note.getNote() === next) note.setNote(original);
          // Never erase a native attachment on an ambiguous transaction failure.
          throw error;
        }
        return { key: image.key as string };
      })();
      this.writes.set(scope, job);
      try { return await job; }
      finally { if (this.writes.get(scope) === job) this.writes.delete(scope); }
    } catch (cause) {
      if (cause instanceof ImageStoreError) throw cause;
      throw new ImageStoreError("storage", "图片导入失败，请检查文库权限和存储空间", { cause });
    }
  }

  async resolve(attachmentID: number, key: string): Promise<Blob> {
    if (!validImageKey(key)) missing();
    const scope = attachmentID + ":" + key;
    const existing = this.reads.get(scope);
    if (existing) return existing;
    const job = this.read(attachmentID, key);
    this.reads.set(scope, job);
    try { return await job; }
    finally { this.reads.delete(scope); }
  }

  async getStats(): Promise<ImageStorageStats> {
    const entries = await this.scanArchives();
    let totalImages = 0;
    let localFiles = 0;
    let totalBytes = 0;
    let unreferencedImages = 0;
    for (const entry of entries) {
      for (const img of entry.images) {
        totalImages += 1;
        if (img.localBytes !== undefined) {
          localFiles += 1;
          totalBytes += img.localBytes;
        }
        if (!img.referenced) unreferencedImages += 1;
      }
    }
    return {
      archiveNotes: entries.length,
      totalImages,
      localFiles,
      totalBytes,
      unreferencedImages,
    };
  }

  async cleanupUnreferencedImages(): Promise<{ removed: number; freedBytes: number }> {
    const z = host();
    const entries = await this.scanArchives();
    let removed = 0;
    let freedBytes = 0;

    for (const entry of entries) {
      const library = z.Libraries?.get?.(entry.note.libraryID);
      if (!library?.editable || !library?.filesEditable || !entry.note.isEditable?.()) {
        continue;
      }
      const unreferenced = entry.images.filter((img) => !img.referenced);
      if (!unreferenced.length) continue;

      let html = String(entry.note.getNote() ?? "");
      const trashIDs: number[] = [];
      for (const img of unreferenced) {
        html = removeKeyFromNoteHtml(html, img.key);
        if (img.item?.id) trashIDs.push(img.item.id);
        removed += 1;
        freedBytes += img.localBytes ?? 0;
      }
      entry.note.setNote(html);
      await entry.note.saveTx();
      if (trashIDs.length) {
        if (typeof z.Items?.trashTx === "function") {
          await z.Items.trashTx(trashIDs);
        } else {
          for (const img of unreferenced) {
            if (img.item && !img.item.deleted) {
              img.item.deleted = true;
              await img.item.saveTx?.();
            }
          }
        }
      }
    }
    return { removed, freedBytes };
  }

  private async scanArchives(): Promise<Array<{
    note: any;
    images: Array<{ key: string; item: any; localBytes?: number; referenced: boolean }>;
  }>> {
    const z = host();
    const libraries: any[] = typeof z.Libraries?.getAll === "function"
      ? z.Libraries.getAll()
      : z.Libraries?.userLibraryID !== undefined
        ? [{ libraryID: z.Libraries.userLibraryID }]
        : [];
    const win = z.getMainWindow?.();
    const results: Array<{
      note: any;
      images: Array<{ key: string; item: any; localBytes?: number; referenced: boolean }>;
    }> = [];

    for (const lib of libraries) {
      const libraryID = Number(lib?.libraryID ?? lib?.id);
      if (!Number.isInteger(libraryID)) continue;
      const search = new z.Search();
      search.libraryID = libraryID;
      search.addCondition("itemType", "is", "note");
      search.addCondition("tag", "is", TAG);
      const noteIDs: number[] = await search.search();
      if (!noteIDs.length) continue;

      for (const noteID of noteIDs) {
        const note = await z.Items.getAsync(noteID);
        if (!note?.isNote?.() || note.deleted || !note.hasTag?.(TAG)) continue;
        const title = String(note.getNoteTitle?.() ?? "");
        if (!title.startsWith(TITLE)) continue;

        const referencedKeys = await this.collectReferencedKeysForArchive(note, libraryID, title);
        const keys = extractArchiveKeys(String(note.getNote() ?? ""));
        const images: Array<{ key: string; item: any; localBytes?: number; referenced: boolean }> = [];
        for (const key of keys) {
          const item = await z.Items.getByLibraryAndKeyAsync(libraryID, key);
          if (!item?.isEmbeddedImageAttachment?.() || item.deleted || item.parentID !== note.id) {
            continue;
          }
          let localBytes: number | undefined;
          try {
            const path = await item.getFilePathAsync?.();
            if (path && win?.IOUtils?.stat) {
              const info = await win.IOUtils.stat(path);
              if (typeof info?.size === "number") localBytes = info.size;
            }
          } catch {
            // File not present locally
          }
          images.push({
            key,
            item,
            localBytes,
            referenced: referencedKeys.has(key),
          });
        }
        results.push({ note, images });
      }
    }
    return results;
  }

  private async collectReferencedKeysForArchive(
    note: any,
    libraryID: number,
    title: string,
  ): Promise<Set<string>> {
    const z = host();
    const referenced = new Set<string>();
    const pdfs: any[] = [];

    if (note.parentID) {
      const parent = await z.Items.getAsync(note.parentID);
      const attIDs: number[] = parent?.getAttachments?.() ?? [];
      for (const attID of attIDs) {
        const att = await z.Items.getAsync(attID);
        if (att?.isPDFAttachment?.() && !att.deleted) pdfs.push(att);
      }
    } else {
      const keyMatch = title.match(/\s([A-Z2-9]{8})$/);
      if (keyMatch?.[1]) {
        const pdf = await z.Items.getByLibraryAndKeyAsync(libraryID, keyMatch[1]);
        if (pdf?.isPDFAttachment?.() && !pdf.deleted) pdfs.push(pdf);
      }
    }

    for (const pdf of pdfs) {
      const annotations: any[] = pdf.getAnnotations?.(false) ?? [];
      for (const ann of annotations) {
        const comment = String(ann?.annotationComment ?? "");
        ATT_REF_PATTERN.lastIndex = 0;
        for (const match of comment.matchAll(ATT_REF_PATTERN)) {
          if (match[1]) referenced.add(match[1]);
        }
      }
    }
    return referenced;
  }

  private async read(attachmentID: number, key: string): Promise<Blob> {
    try {
      const z = host();
      const pdf = getPDF(attachmentID);
      const image = await z.Items.getByLibraryAndKeyAsync(pdf.libraryID, key);
      if (!image?.isEmbeddedImageAttachment?.() || image.deleted || image.key !== key ||
        image.libraryID !== pdf.libraryID || !image.parentID) missing();
      const note = await z.Items.getAsync(image.parentID);
      if (!matchesArchive(note, pdf) ||
        !note.getNote().includes('data-attachment-key="' + key + '"')) missing();
      const type = image.attachmentContentType;
      ensureStoredType(type);
      let path = await image.getFilePathAsync();
      if (!path) {
        if (!z.Sync.Storage.Local.getEnabledForLibrary(pdf.libraryID)) {
          throw new ImageStoreError("sync-disabled", "本机缺少图片，文库未启用文件同步");
        }
        try {
          await z.Sync.Runner.downloadFile(image);
          path = await image.getFilePathAsync();
          if (!path) throw new Error("Missing downloaded image");
        } catch (cause) {
          throw new ImageStoreError("download", "图片下载失败，联网后可重试", { cause });
        }
      }
      const win = z.getMainWindow();
      const bytes = await win.IOUtils.read(path, { maxBytes: MAX_BYTES + 1 });
      checkSignature(type, bytes);
      return new win.Blob([bytes], { type });
    } catch (cause) {
      if (cause instanceof ImageStoreError) throw cause;
      throw new ImageStoreError("storage", "无法读取图片文件", { cause });
    }
  }
}
