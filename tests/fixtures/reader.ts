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
