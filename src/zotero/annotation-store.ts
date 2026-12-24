import type { ReaderBackend } from "../core/contracts";
import { ZoteroImageStore } from "./image-store";
import { CommentConflict, DraftManager } from "../core/drafts";
import { isSupportedType, parsePosition } from "../core/annotation-model";
import type { MarginAnnotation } from "../core/types";

export class AnnotationStore implements ReaderBackend {
  readonly images = new ZoteroImageStore();
  readonly drafts = new DraftManager((id, value, expected) =>
    this.saveComment(id, value, expected));

  refreshDrafts(ids: readonly number[]): void {
    for (const id of ids) {
      if (!this.drafts.has(id)) continue;
      const item = (Zotero.Items as any).get(id);
      if (item?.isAnnotation?.()) {
        this.drafts.refresh(id, String(item.annotationComment ?? ""), !!item.deleted || item.isEditable?.() === false);
      } else {
        this.drafts.refresh(id, "", true);
      }
    }
  }

  list(attachmentID: number): MarginAnnotation[] {
    const attachment = (Zotero.Items as any).get(attachmentID);
    if (!attachment || typeof attachment.getAnnotations !== "function") return [];

    return attachment
      .getAnnotations(false)
      .map((item: any) => this.toMarginAnnotation(item))
      .filter((item: MarginAnnotation | undefined): item is MarginAnnotation => !!item);
  }

  async saveComment(itemID: number, value: string, expected?: string): Promise<void> {
    const item = (Zotero.Items as any).get(itemID);
    if (!item?.isAnnotation?.() || item.deleted) {
      throw new Error("批注已经不存在");
    }
    if (item.isEditable?.() === false) {
      throw new Error("此批注为只读，无法编辑");
    }

    const original = String(item.annotationComment ?? "");
    if (original === value) return;
    if (expected !== undefined && original !== expected) throw new CommentConflict(original);
    item.annotationComment = value;
    try {
      await item.saveTx();
    } catch (error) {
      // A rejected transaction must not leave a false "already saved" value on the cached item.
      if (item.annotationComment === value) item.annotationComment = original;
      throw error;
    }
  }

  private toMarginAnnotation(item: any): MarginAnnotation | undefined {
    if (!item?.isAnnotation?.() || !isSupportedType(item.annotationType)) {
      return undefined;
    }
    const position = parsePosition(item.annotationPosition);
    if (!position) return undefined;

    return {
      itemID: Number(item.id),
      key: String(item.key),
      type: item.annotationType,
      comment: String(item.annotationComment ?? ""),
      color: normalizeColor(item.annotationColor),
      pageLabel: String(item.annotationPageLabel ?? position.pageIndex + 1),
      position,
      readOnly: item.isEditable?.() === false,
    };
  }
}

function normalizeColor(value: unknown): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
    ? value
    : "#ffd400";
}
