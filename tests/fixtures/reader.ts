import { CommentConflict, DraftManager } from "../../src/core/drafts";
import type { ReaderBackend } from "../../src/core/contracts";
import type { MarginAnnotation } from "../../src/core/types";
import { ImageStoreError, type ImageService } from "../../src/core/contracts";

export const exampleAnnotation: MarginAnnotation = {
  itemID: 21, key: "ABCDEFGH", type: "highlight", readOnly: false,
  pageLabel: "3", color: "#ffd400", position: { pageIndex: 2, rects: [[20, 30, 80, 45]] },
  comment: "设$x=1$，则 $ x^2=1 $。\n\n- [ ] 复核推导\n- [x] 已阅读\n\n![截图](zmm-att://ABCD2345)",
};

export function mockImages(blob: Blob, delay = 0, fail = false): ImageService {
  const get = async () => {
    await new Promise(resolve => setTimeout(resolve, delay));
    if (fail) throw new ImageStoreError("download", "图片暂不可用，请重试");
  };
  return {
    async importImage() { await get(); return { key: "ABCD2345" }; },
    async resolve() { await get(); return blob; },
  };
}

/** In-memory backend for ReaderSession tests. No Zotero globals required. */
export function mockReaderBackend(
  annotations: MarginAnnotation[] = [{ ...exampleAnnotation }],
  images = mockImages(new Blob()),
) {
  const drafts = new DraftManager(async (id, text, expected) => {
    const item = annotations.find(a => a.itemID === id);
    if (!item || item.readOnly) throw new Error("批注不可写");
    if (item.comment !== expected) throw new CommentConflict(item.comment);
    item.comment = text;
  });
  return {
    drafts, images,
    list: (_attachmentID: number) => annotations.map(a => ({ ...a })),
  } satisfies ReaderBackend;
}
