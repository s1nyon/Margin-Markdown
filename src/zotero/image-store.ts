import { ImageStoreError, type ImageService } from "../core/contracts";
import { validImageKey } from "../core/drafts";

const TAG = "zmm-image-store";
const TITLE = "[Margin Markdown 图片库]";
const MAX_BYTES = 32 * 1024 * 1024;

// Keep version-specific host calls here. The front end never receives filesystem paths.
function host() { return Zotero as any; }

function missing(): never {
  throw new ImageStoreError("missing", "图片或归档笔记尚未同步，或已被移除");
}

function ensureType(type: string): void {
  if (type !== "image/png" && type !== "image/jpeg") {
    throw new ImageStoreError("unsupported", "目前支持 PNG 和 JPEG 图片");
  }
}

function checkSignature(type: string, bytes: Uint8Array): void {
  const prefix = type === "image/png" ? [137, 80, 78, 71, 13, 10, 26, 10] : [255, 216, 255];
  if (bytes.length > MAX_BYTES || !prefix.every((n, i) => bytes[i] === n)) {
    throw new ImageStoreError("unsupported", "图片格式不匹配或超过 32 MiB");
  }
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

export class ZoteroImageStore implements ImageService {
  private writes = new Map<string, Promise<unknown>>();
  private reads = new Map<string, Promise<Blob>>();

  async importImage(annotationID: number, blob: Blob): Promise<{ key: string }> {
    try {
      ensureType(blob.type);
      if (blob.size > MAX_BYTES) throw new ImageStoreError("unsupported", "图片超过 32 MiB");
      checkSignature(blob.type, new Uint8Array(await blob.slice(0, 8).arrayBuffer()));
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
        if (!/<\/div>\s*$/i.test(note.getNote())) {
          throw new ImageStoreError("storage", "无法识别归档笔记结构，已保留原文");
        }
        const image = await host().Attachments.importEmbeddedImage({ blob, parentItemID: note.id });
        if (!validImageKey(image?.key) || image.parentID !== note.id || !matchesArchive(note, pdf)) missing();
        // Re-read after import so concurrent note content is preserved.
        const original = note.getNote();
        const next = original.replace(/<\/div>\s*$/i,
          '<p><img data-attachment-key="' + image.key + '"></p></div>');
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
      ensureType(type);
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
