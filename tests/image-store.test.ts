import { afterEach, describe, expect, it, vi } from "vitest";
import { ZoteroImageStore } from "../src/zotero/image-store";

const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0]);
const png = new Blob([bytes], { type: "image/png" });
afterEach(() => vi.unstubAllGlobals());

function setup(parentID: number | null = 3) {
  const notes: Note[] = [];
  const images: any[] = [];
  const items = new Map<number, any>();
  const pdf = { id: 2, key: "ABCD2345", libraryID: 8, parentID, isPDFAttachment: () => true };
  const annotation = { id: 1, libraryID: 8, parentID: 2, isAnnotation: () => true, isEditable: () => true };
  const library = { editable: true, filesEditable: true };
  items.set(1, annotation);
  items.set(2, pdf);
  items.set(3, { libraryID: 8, getNotes: () => notes.filter(n => n.parentID === 3).map(n => n.id) });
  class Note {
    id = 10 + notes.length;
    libraryID = 0;
    parentID?: number;
    tag = "";
    html = "";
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
  const read = vi.fn(async () => bytes);
  const importEmbeddedImage = vi.fn(async ({ parentItemID }) => {
    const image = { libraryID: 8, parentID: parentItemID, key: "ZZZZZZZ" + (images.length + 2),
      attachmentContentType: "image/png", isEmbeddedImageAttachment: () => true, path: "/mock/file.png",
      async getFilePathAsync() { return this.path; } };
    images.push(image);
    return image;
  });
  vi.stubGlobal("Zotero", {
    Item: Note, Libraries: { get: () => library },
    Items: { get: (id: number) => items.get(id), getAsync: async (id: number) => items.get(id),
      getByLibraryAndKeyAsync: async (_lib: number, key: string) => images.find(i => i.key === key) },
    Search: class {
      addCondition() {}
      async search() { return notes.map(n => n.id); }
    },
    Attachments: { importEmbeddedImage },
    Sync: { Storage: { Local: { getEnabledForLibrary: enabled } }, Runner: { downloadFile } },
    getMainWindow: () => ({ IOUtils: { read }, Blob }),
  });
  return { store: new ZoteroImageStore(), pdf, annotation, notes, images, library, downloadFile,
    read, enabled, importEmbeddedImage };
}

describe("Zotero image archives", () => {
  it.each([3, null])("serializes parallel imports and preserves both references with parent %s", async parent => {
    const { store, notes, downloadFile } = setup(parent);
    const [a, b] = await Promise.all([store.importImage(1, png), store.importImage(1, png)]);
    expect(notes).toHaveLength(1);
    expect(notes[0].parentID ?? null).toBe(parent);
    expect(notes[0].html).toContain('data-attachment-key="' + a.key + '"');
    expect(notes[0].html).toContain('data-attachment-key="' + b.key + '"');
    expect((await store.resolve(2, a.key)).type).toBe("image/png");
    expect(downloadFile).not.toHaveBeenCalled();
  });

  it("does not touch storage when permissions or the image signature are invalid", async () => {
    const { store, library, notes } = setup();
    library.filesEditable = false;
    await expect(store.importImage(1, png)).rejects.toMatchObject({ code: "readonly" });
    await expect(store.importImage(1, new Blob(["x"], { type: "image/png" })))
      .rejects.toMatchObject({ code: "unsupported" });
    expect(notes).toHaveLength(0);
  });

  it("rejects wrong libraries, archive tags and non-embedded files before reads", async () => {
    const { store, notes, images, read } = setup();
    const { key } = await store.importImage(1, png);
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
    const { key } = await store.importImage(1, png);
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
    const { key } = await store.importImage(1, png);
    const original = notes[0].html;
    vi.spyOn(notes[0], "saveTx").mockRejectedValueOnce(new Error("failed"));
    await expect(store.importImage(1, png)).rejects.toMatchObject({ code: "storage" });
    expect(notes[0].html).toBe(original);
    await store.importImage(1, png);
    expect(notes[0].html).toContain(key);
  });
});
