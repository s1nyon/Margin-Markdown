import { afterEach, describe, expect, it, vi } from "vitest";
import { ZoteroImageStore } from "../src/zotero/image-store";

const pngBytes1 = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1]);
const pngBytes2 = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 2]);
const jpegBytes = new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70]);
const webpBytes = new Uint8Array([82, 73, 70, 70, 16, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 32]);
const png1 = new Blob([pngBytes1], { type: "image/png" });
const png2 = new Blob([pngBytes2], { type: "image/png" });
const webp = new Blob([webpBytes], { type: "image/webp" });

afterEach(() => vi.unstubAllGlobals());

function setup(parentID: number | null = 3, withCanvas = false) {
  const notes: Note[] = [];
  const images: any[] = [];
  const items = new Map<number, any>();
  const annotations: any[] = [];
  const pdf = {
    id: 2,
    key: "ABCD2345",
    libraryID: 8,
    parentID,
    isPDFAttachment: () => true,
    getAnnotations: () => annotations,
  };
  const annotation = {
    id: 1,
    libraryID: 8,
    parentID: 2,
    annotationComment: "",
    isAnnotation: () => true,
    isEditable: () => true,
  };
  annotations.push(annotation);
  const library = { libraryID: 8, editable: true, filesEditable: true };
  items.set(1, annotation);
  items.set(2, pdf);
  items.set(3, {
    libraryID: 8,
    getNotes: () => notes.filter((n) => n.parentID === 3).map((n) => n.id),
    getAttachments: () => [2],
  });

  class Note {
    id = 10 + notes.length;
    libraryID = 0;
    parentID?: number;
    tag = "";
    html = "";
    deleted = false;
    isEditable() { return true; }
    isNote() { return true; }
    addTag(tag: string) { this.tag = tag; }
    hasTag(tag: string) { return this.tag === tag; }
    getNote() { return this.html; }
    setNote(html: string) { this.html = html; }
    getNoteTitle() { return this.html.match(/<p>([^<]*)/)?.[1]; }
    async saveTx() {
      if (items.has(this.id)) return;
      notes.push(this);
      items.set(this.id, this);
    }
  }

  const downloadFile = vi.fn(async (image: any) => { image.path = "/mock/file.png"; });
  const enabled = vi.fn(() => true);
  const read = vi.fn(async () => pngBytes1);
  const stat = vi.fn(async () => ({ size: 4096 }));
  const trashTx = vi.fn(async (ids: number[]) => {
    for (const id of ids) {
      const target = images.find((img) => img.id === id);
      if (target) target.deleted = true;
    }
  });

  const importEmbeddedImage = vi.fn(async ({ blob, parentItemID }) => {
    const image = {
      id: 100 + images.length,
      libraryID: 8,
      parentID: parentItemID,
      key: "ZZZZZZZ" + (images.length + 2),
      deleted: false,
      attachmentContentType: blob.type || "image/png",
      isEmbeddedImageAttachment: () => true,
      path: "/mock/file.png",
      async getFilePathAsync() { return this.path; },
    };
    images.push(image);
    return image;
  });

  const fakeCanvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      drawImage: vi.fn(),
      getImageData: () => ({ data: new Uint8ClampedArray([255, 255, 255, 255]) }),
    }),
    toBlob: (cb: (b: Blob | null) => void, type?: string) => {
      cb(new Blob([type === "image/jpeg" ? jpegBytes : pngBytes1], { type: type ?? "image/png" }));
    },
  };

  const mainWindow: any = {
    IOUtils: { read, stat },
    Blob,
  };
  if (withCanvas) {
    mainWindow.createImageBitmap = vi.fn(async () => ({
      width: 3200,
      height: 1800,
      close: vi.fn(),
    }));
    mainWindow.document = {
      createElement: () => fakeCanvas,
    };
  }

  vi.stubGlobal("Zotero", {
    Item: Note,
    Libraries: { get: () => library, getAll: () => [library] },
    Items: {
      get: (id: number) => items.get(id),
      getAsync: async (id: number) => items.get(id),
      getByLibraryAndKeyAsync: async (_lib: number, key: string) =>
        key === pdf.key ? pdf : images.find((i) => i.key === key),
      trashTx,
    },
    Search: class {
      addCondition() {}
      async search() { return notes.map((n) => n.id); }
    },
    Attachments: { importEmbeddedImage },
    Sync: { Storage: { Local: { getEnabledForLibrary: enabled } }, Runner: { downloadFile } },
    getMainWindow: () => mainWindow,
  });

  return {
    store: new ZoteroImageStore(),
    pdf,
    annotation,
    notes,
    images,
    library,
    downloadFile,
    read,
    enabled,
    importEmbeddedImage,
    trashTx,
    fakeCanvas,
  };
}

describe("Zotero image archives", () => {
  it.each([3, null])("serializes parallel distinct imports and preserves both references with parent %s", async (parent) => {
    const { store, notes, downloadFile } = setup(parent);
    const [a, b] = await Promise.all([store.importImage(1, png1), store.importImage(1, png2)]);
    expect(notes).toHaveLength(1);
    expect(notes[0].parentID ?? null).toBe(parent);
    expect(a.key).not.toBe(b.key);
    expect(notes[0].html).toContain('data-attachment-key="' + a.key + '"');
    expect(notes[0].html).toContain('data-attachment-key="' + b.key + '"');
    expect((await store.resolve(2, a.key)).type).toBe("image/png");
    expect(downloadFile).not.toHaveBeenCalled();
  });

  it("deduplicates identical images by SHA-256 hash inside the archive note", async () => {
    const { store, importEmbeddedImage } = setup();
    const first = await store.importImage(1, png1);
    const second = await store.importImage(1, png1);
    expect(second.key).toBe(first.key);
    expect(importEmbeddedImage).toHaveBeenCalledTimes(1);
  });

  it("transcodes WebP and downscales oversized images to configured maxWidth", async () => {
    const { store, importEmbeddedImage, fakeCanvas } = setup(3, true);
    store.setMaxWidth(1600);
    const res = await store.importImage(1, webp);
    expect(res.key).toBe("ZZZZZZZ2");
    expect(fakeCanvas.width).toBe(1600);
    expect(fakeCanvas.height).toBe(900);
    const importedBlob = importEmbeddedImage.mock.calls[0]?.[0]?.blob as Blob;
    expect(importedBlob.type).toBe("image/jpeg");
  });

  it("does not touch storage when permissions or the image signature are invalid", async () => {
    const { store, library, notes } = setup();
    library.filesEditable = false;
    await expect(store.importImage(1, png1)).rejects.toMatchObject({ code: "readonly" });
    await expect(store.importImage(1, new Blob(["x"], { type: "image/png" })))
      .rejects.toMatchObject({ code: "unsupported" });
    expect(notes).toHaveLength(0);
  });

  it("rejects wrong libraries, archive tags and non-embedded files before reads", async () => {
    const { store, notes, images, read } = setup();
    const { key } = await store.importImage(1, png1);
    images[0].libraryID = 9;
    await expect(store.resolve(2, key)).rejects.toMatchObject({ code: "missing" });
    images[0].libraryID = 8;
    images[0].isEmbeddedImageAttachment = () => false;
    await expect(store.resolve(2, key)).rejects.toMatchObject({ code: "missing" });
    images[0].isEmbeddedImageAttachment = () => true;
    notes[0].tag = "";
    await expect(store.resolve(2, key)).rejects.toMatchObject({ code: "missing" });
    expect(read).not.toHaveBeenCalled();
  });

  it("coalesces downloads, distinguishes disabled sync and retries after failure", async () => {
    const { store, images, enabled, downloadFile } = setup();
    const { key } = await store.importImage(1, png1);
    images[0].path = false;
    enabled.mockReturnValueOnce(false);
    await expect(store.resolve(2, key)).rejects.toMatchObject({ code: "sync-disabled" });
    downloadFile.mockRejectedValueOnce(new Error("offline"));
    await expect(store.resolve(2, key)).rejects.toMatchObject({ code: "download" });
    const [a, b] = await Promise.all([store.resolve(2, key), store.resolve(2, key)]);
    expect(a).toBe(b);
    expect(downloadFile).toHaveBeenCalledTimes(2);
  });

  it("never returns a key if the note cannot be saved and recovers on next import", async () => {
    const { store, notes } = setup();
    const { key } = await store.importImage(1, png1);
    const original = notes[0].html;
    vi.spyOn(notes[0], "saveTx").mockRejectedValueOnce(new Error("failed"));
    await expect(store.importImage(1, png2)).rejects.toMatchObject({ code: "storage" });
    expect(notes[0].html).toBe(original);
    await store.importImage(1, png2);
    expect(notes[0].html).toContain(key);
  });

  it("reports storage stats and safely trashes only unreferenced images on explicit cleanup", async () => {
    const { store, annotation, notes, trashTx } = setup();
    const used = await store.importImage(1, png1);
    const unused = await store.importImage(1, png2);
    annotation.annotationComment = `保留图片 ![a](zmm-att://${used.key})`;

    const before = await store.getStats();
    expect(before).toEqual({
      archiveNotes: 1,
      totalImages: 2,
      localFiles: 2,
      totalBytes: 8192,
      unreferencedImages: 1,
    });

    const cleaned = await store.cleanupUnreferencedImages();
    expect(cleaned).toEqual({ removed: 1, freedBytes: 4096 });
    expect(trashTx).toHaveBeenCalledTimes(1);
    expect(notes[0].html).toContain(used.key);
    expect(notes[0].html).not.toContain(unused.key);

    const after = await store.getStats();
    expect(after.totalImages).toBe(1);
    expect(after.unreferencedImages).toBe(0);
  });
});
