import { afterEach, describe, expect, it, vi } from "vitest";
import { DraftManager, CommentConflict } from "../src/core/drafts";
import { AnnotationStore } from "../src/zotero/annotation-store";
import { exampleAnnotation } from "./fixtures/reader";

const annotation = { ...exampleAnnotation, comment: "a" };
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("shared annotation drafts", () => {
  it("shares one debounced write and rejects an obsolete editor revision", async () => {
    vi.useFakeTimers();
    const write = vi.fn(async () => {});
    const manager = new DraftManager(write);
    const a = manager.open(annotation);
    const b = manager.open(annotation);
    const listener = vi.fn();
    b.subscribe(listener);
    expect(a.edit("b", 0)).toBe(true);
    expect(b.edit("c", 0)).toBe(false);
    expect(listener.mock.calls.at(-1)?.[0].text).toBe("b");
    b.edit("d", 1);
    b.release();
    await vi.advanceTimersByTimeAsync(699);
    expect(write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(write).toHaveBeenCalledExactlyOnceWith(21, "d", "a");
    expect(a.snapshot().status).toBe("clean");
    expect(b.edit("late", 2)).toBe(false);
  });

  it("serializes edits during a pending save and waits for the last input", async () => {
    let finish!: () => void;
    const write = vi.fn().mockImplementationOnce(() => new Promise<void>(r => { finish = r; }));
    const draft = new DraftManager(write).open(annotation);
    draft.edit("b", 0);
    const result = draft.flush();
    await Promise.resolve();
    expect(draft.cancel()).toBe(false);
    draft.edit("c", 1);
    expect(draft.flush()).toBe(result);
    finish();
    expect(await result).toBe(true);
    expect(write.mock.calls).toEqual([[21, "b", "a"], [21, "c", "b"]]);
  });

  it("does not drop an external update arriving during a write", async () => {
    const manager = new DraftManager(async () => {
      manager.refresh(21, "b", false);
      manager.refresh(21, "remote", false);
    });
    const draft = manager.open(annotation);
    draft.edit("b", 0);
    expect(await draft.flush()).toBe(false);
    expect(draft.snapshot()).toMatchObject({ status: "conflict", external: "remote", text: "b" });
  });

  it("preserves failed drafts across remount and retries a failed Zotero transaction", async () => {
    const item = { isAnnotation: () => true, annotationComment: "a",
      saveTx: vi.fn().mockRejectedValueOnce(new Error("disk")).mockResolvedValueOnce(true) };
    vi.stubGlobal("Zotero", { Items: { get: () => item } });
    const { drafts } = new AnnotationStore();
    const draft = drafts.open(annotation);
    draft.edit("b", 0);
    expect(await draft.flush()).toBe(false);
    expect(item.annotationComment).toBe("a");
    draft.release();
    const next = drafts.open(annotation);
    expect(next.snapshot()).toMatchObject({ text: "b", status: "error" });
    expect(await next.flush()).toBe(true);
    expect(item.saveTx).toHaveBeenCalledTimes(2);
  });

  it("requires an explicit choice and checks for a second conflict on retry", async () => {
    const write = vi.fn().mockRejectedValueOnce(new CommentConflict("external 2"));
    const manager = new DraftManager(write);
    const draft = manager.open(annotation);
    draft.edit("b", 0);
    manager.refresh(21, "external 1", false);
    expect(await draft.flush()).toBe(false);
    expect(write).not.toHaveBeenCalled();
    draft.resolveConflict("local");
    expect(await draft.flush()).toBe(false);
    expect(write).toHaveBeenCalledWith(21, "b", "external 1");
    expect(draft.snapshot()).toMatchObject({ status: "conflict", external: "external 2" });
    draft.resolveConflict("external");
    expect(draft.snapshot()).toMatchObject({ status: "clean", text: "external 2" });
  });

  it("never replaces a stale selection or writes after cancel", async () => {
    const write = vi.fn();
    const draft = new DraftManager(write).open(annotation);
    expect(draft.insertImage("ABCD2345", 0, 1, 0)).toBe(true);
    expect(draft.snapshot().text).toBe("![image](zmm-att://ABCD2345)");
    draft.cancel();
    expect(draft.insertImage("ABCD2345", 0, 1, 1)).toBe(false);
    expect(draft.insertImage("bad)", 0, 1, 2)).toBe(false);
    draft.release();
    expect(write).not.toHaveBeenCalled();
  });

  it("prevents read-only and stale writes at the storage boundary", async () => {
    const item = { isAnnotation: () => true, isEditable: () => true,
      annotationComment: "other", saveTx: vi.fn() };
    vi.stubGlobal("Zotero", { Items: { get: () => item } });
    const store = new AnnotationStore();
    await expect(store.saveComment(21, "b", "a")).rejects.toThrow(CommentConflict);
    item.isEditable = () => false;
    await expect(store.saveComment(21, "b")).rejects.toThrow("只读");
    expect(item.saveTx).not.toHaveBeenCalled();
    expect(store.drafts.open({ ...annotation, readOnly: true }).edit("b", 0)).toBe(false);
  });
});
