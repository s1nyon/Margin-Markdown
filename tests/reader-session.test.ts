import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImageStoreError, type ImageService } from "../src/core/contracts";
import { CommentConflict, DraftManager } from "../src/core/drafts";
import {
  MARGIN_ANNOTATION_TYPES,
  type MarginAnnotation,
} from "../src/core/types";
import { ReaderSession } from "../src/zotero/reader-session";
import { mockImages, mockReaderBackend } from "./fixtures/reader";

const TINY_PNG = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], {
  type: "image/png",
});

function createReaderHarness(
  annotations: MarginAnnotation[],
  options?: {
    images?: ImageService;
    initialScale?: number;
    pageHeight?: number;
    deferInit?: boolean;
    writeHook?: (id: number, text: string, expected: string) => Promise<void>;
  },
) {
  const pageHeight = options?.pageHeight ?? 220;
  const viewer = document.createElement("div");
  viewer.id = "viewer";
  viewer.className = "pdfViewer";
  const viewerContainer = document.createElement("div");
  viewerContainer.id = "viewerContainer";
  const page = document.createElement("div");
  page.className = "page";
  page.dataset.pageNumber = "1";

  let renderedPageWidth = 600;
  page.getBoundingClientRect = () => {
    const left = 300 - viewerContainer.scrollLeft;
    return {
      x: left,
      y: 20,
      left,
      top: 20,
      right: left + renderedPageWidth,
      bottom: 20 + pageHeight,
      width: renderedPageWidth,
      height: pageHeight,
      toJSON: () => ({}),
    };
  };
  viewer.getBoundingClientRect = () => {
    const left = -viewerContainer.scrollLeft;
    return {
      x: left,
      y: 0,
      left,
      top: 0,
      right: left + 1200,
      bottom: 1600,
      width: 1200,
      height: 1600,
      toJSON: () => ({}),
    };
  };
  viewerContainer.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 1200,
    bottom: 800,
    width: 1200,
    height: 800,
    toJSON: () => ({}),
  });
  viewer.append(page);
  viewerContainer.append(viewer);
  viewerContainer.scrollLeft = 140;
  document.body.append(viewerContainer);

  let viewportScaleX = 1;
  const viewport = {
    width: 600,
    height: pageHeight,
    convertToViewportPoint: (x: number, y: number): [number, number] => [
      x * viewportScaleX,
      pageHeight - y,
    ],
  };
  const layoutHandlers = new Map<string, () => void>();
  const eventBus = {
    on: vi.fn((eventName: string, callback: () => void) => {
      layoutHandlers.set(eventName, callback);
    }),
    off: vi.fn(),
  };
  const pdfViewer = {
    currentScale: options?.initialScale ?? 1,
    currentPageNumber: 1,
    pagesPromise: Promise.resolve(),
    getPageView: () => ({ div: page, viewport }),
  };
  Object.assign(window, {
    requestAnimationFrame: (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 16),
    cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    PDFViewerApplication: {
      initializedPromise: Promise.resolve(),
      eventBus,
      pdfViewer,
    },
  });

  const writeSpy = vi.fn(async (id: number, text: string, expected: string) => {
    if (options?.writeHook) {
      await options.writeHook(id, text, expected);
      return;
    }
    const item = annotations.find((a) => a.itemID === id);
    if (!item || item.readOnly) throw new Error("批注不可写");
    if (item.comment !== expected) throw new CommentConflict(item.comment);
    item.comment = text;
  });
  const drafts = new DraftManager(writeSpy);
  const images = options?.images ?? mockImages(TINY_PNG);
  const store = {
    drafts,
    images,
    list: vi.fn(() => annotations.map((a) => ({ ...a }))),
  };

  const annotationHost = document.createElement("div");
  annotationHost.id = "annotation-overlay";
  const annotationShadowRoot = annotationHost.attachShadow({ mode: "open" });
  const annotationRenderRoot = document.createElement("div");
  const nativeElements = new Map<string, Element>();
  for (const annotation of annotations) {
    const el = annotation.type === "note"
      ? document.createElementNS("http://www.w3.org/2000/svg", "svg")
      : document.createElement("div");
    el.setAttribute("data-annotation-id", annotation.key);
    annotationRenderRoot.append(el);
    nativeElements.set(annotation.key, el);
  }
  annotationShadowRoot.append(annotationRenderRoot);
  document.body.append(annotationHost);

  const nativeStateAnnotations = annotations.map((annotation) => ({
    id: annotation.key,
    type: annotation.type,
    position: annotation.position,
    color: annotation.color,
    readOnly: annotation.readOnly,
  }));
  const nativeNote = nativeStateAnnotations.find((a) => a.type === "note");
  const noteContext = {
    save: vi.fn(),
    transform: vi.fn(),
    restore: vi.fn(),
  };
  const rendererPrototype = {
    _drawNote: vi.fn(function (this: any, annotation: any) {
      this._drawNoteIcon(this._context, annotation.color);
    }),
  };
  const renderer: any = Object.assign(Object.create(rendererPrototype), {
    _context: noteContext,
    _scale: 1,
    _drawNoteIcon: vi.fn(),
    _invalidateSignature: vi.fn(),
    _p2v: (position: MarginAnnotation["position"]) => ({
      ...position,
      rects: position.rects?.map(([x1, y1, x2, y2]) => [
        x1,
        pageHeight - y2,
        x2,
        pageHeight - y1,
      ]),
    }),
  });
  const nativePage = {
    _pageIndex: 0,
    _pageRenderer: renderer,
    _detailRenderer: undefined,
    render: vi.fn(() => {
      if (nativeNote) renderer._drawNote(nativeNote);
    }),
  };
  const viewPrototype = {
    getSelectableAnnotations(this: any, position: MarginAnnotation["position"]) {
      const point = position.rects?.[0];
      if (!point || !nativeNote?.position.rects?.[0]) return [];
      const [left, bottom, right, top] = nativeNote.position.rects[0];
      return point[0] >= left && point[0] <= right
        && point[1] >= bottom && point[1] <= top
        ? [nativeNote]
        : [];
    },
    getSelectedAnnotationAction(_annotation: any, _position: any) {
      return { type: "moveAndDrag" };
    },
  };
  const primaryView: any = Object.assign(Object.create(viewPrototype), {
    initializedPromise: Promise.resolve(),
    _iframeWindow: window,
    _iframeDocument: document,
    _annotationRenderRootEl: annotationRenderRoot,
    _pages: [nativePage],
    getPageByIndex: (pageIndex: number) => pageIndex === 0 ? nativePage : undefined,
  });
  const nativeUpdateState = vi.fn(function (
    this: any,
    state: Record<string, unknown>,
  ) {
    this._state = { ...this._state, ...state };
  });
  const internalReader: any = {
    initializedPromise: new Promise(() => undefined),
    _state: {
      selectedAnnotationIDs: [],
      annotations: nativeStateAnnotations,
    },
    _updateState: nativeUpdateState,
    setSelectedAnnotations: vi.fn(),
    _primaryView: primaryView,
  };
  Object.assign(window, { _reader: internalReader });
  internalReader._annotationManager = {
    setFilter: vi.fn(async ({ hiddenIDs = [] }: { hiddenIDs?: string[] }) => {
      for (const annotation of nativeStateAnnotations) {
        if (hiddenIDs.includes(annotation.id)) {
          (annotation as any)._hidden = true;
        } else {
          delete (annotation as any)._hidden;
        }
      }
      internalReader._updateState({ annotations: [...nativeStateAnnotations] });
    }),
  };

  let releaseReaderInit!: () => void;
  const readerInit = options?.deferInit
    ? new Promise<void>((resolve) => { releaseReaderInit = resolve; })
    : Promise.resolve();
  const reader = {
    itemID: 5,
    _initPromise: readerInit,
    _internalReader: internalReader,
    _iframeWindow: window,
    navigate: vi.fn(),
  };

  const session = new ReaderSession(reader, store, vi.fn());
  return {
    session,
    store,
    drafts,
    writeSpy,
    reader,
    viewer,
    viewerContainer,
    page,
    viewport,
    pdfViewer,
    layoutHandlers,
    internalReader,
    nativeUpdateState,
    nativeElements,
    nativeNote,
    noteContext,
    rendererPrototype,
    viewPrototype,
    primaryView,
    releaseReaderInit: () => releaseReaderInit?.(),
    setRenderedPageWidth: (w: number) => { renderedPageWidth = w; },
    setViewportScaleX: (s: number) => { viewportScaleX = s; },
  };
}

describe("ReaderSession", () => {
  beforeEach(() => {
    document.head.replaceChildren();
    document.body.replaceChildren();
    vi.stubGlobal("Zotero", {
      logError: vi.fn(),
      Utilities: {
        Internal: {
          copyTextToClipboard: vi.fn(),
        },
      },
      launchURL: vi.fn(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("renders Bézier leader cards, respects filters, and writes edited text via Drafts", async () => {
    const annotations: MarginAnnotation[] = [
      {
        itemID: 21,
        key: "COMMENT1",
        type: "highlight",
        comment: "[论文](https://example.org/paper)",
        color: "#ffd400",
        pageLabel: "1",
        position: { pageIndex: 0, rects: [[10, 180, 250, 200]] },
        readOnly: false,
      },
      {
        itemID: 22,
        key: "NOTE0001",
        type: "note",
        comment: "",
        color: "#2ea8e5",
        pageLabel: "1",
        position: { pageIndex: 0, rects: [[300, 98, 322, 120]] },
        readOnly: false,
      },
      {
        itemID: 23,
        key: "COMMENT2",
        type: "highlight",
        comment: "第二条左侧解释",
        color: "#ff6666",
        pageLabel: "1",
        position: { pageIndex: 0, rects: [[20, 100, 220, 120]] },
        readOnly: false,
      },
      {
        itemID: 24,
        key: "COMMENT3",
        type: "highlight",
        comment: "第三条左侧解释",
        color: "#5fb236",
        pageLabel: "1",
        position: { pageIndex: 0, rects: [[30, 20, 230, 40]] },
        readOnly: false,
      },
    ];
    const h = createReaderHarness(annotations, { initialScale: 0.75, deferInit: true });

    const starting = h.session.start(true);
    await expect(h.session.refresh(true)).resolves.toBeUndefined();
    expect(document.querySelector(".zmm-page-overlay")).toBeNull();
    h.releaseReaderInit();
    await starting;

    expect(document.querySelectorAll(".zmm-card")).toHaveLength(4);
    expect(document.querySelectorAll(".zmm-card-left")).toHaveLength(3);
    expect(document.querySelectorAll(".zmm-card-right")).toHaveLength(1);
    expect(document.querySelectorAll(".zmm-line")).toHaveLength(3);
    expect(document.querySelector(".zmm-card-header")).toBeNull();
    expect(document.querySelector(".zmm-save-button")).toBeNull();
    expect(document.querySelector(".zmm-page-overlay.zmm-low-zoom")).not.toBeNull();
    expect(document.getElementById("zmm-pdf-styles")?.textContent).toContain("padding-inline");
    expect(document.getElementById("zmm-pdf-styles")?.textContent).toContain(
      "left: calc(100% + 18px)",
    );
    expect(document.getElementById("zmm-katex-styles")?.textContent).toContain(
      "data:font/woff2;base64,",
    );

    // Compact note icons + Bézier leader line coordinates
    const originalDrawNote = h.rendererPrototype._drawNote;
    const originalSelectable = h.viewPrototype.getSelectableAnnotations;
    const originalSelectedAction = h.viewPrototype.getSelectedAnnotationAction;
    h.session.setCompactNoteIcons(true);
    expect(h.rendererPrototype._drawNote).not.toBe(originalDrawNote);
    expect(h.noteContext.transform).toHaveBeenLastCalledWith(
      14 / 24,
      0,
      0,
      14 / 24,
      305,
      105,
    );
    expect(
      h.primaryView.getSelectableAnnotations({
        pageIndex: 0,
        rects: [[312, 108, 312, 108]],
      }),
    ).toEqual([h.nativeNote]);
    expect(
      h.primaryView.getSelectableAnnotations({
        pageIndex: 0,
        rects: [[301, 119, 301, 119]],
      }),
    ).toEqual([]);
    const notePathD = document
      .querySelector('.zmm-line[data-annotation-key="NOTE0001"]')
      ?.getAttribute("d");
    expect(notePathD).toMatch(/^M 319,105 C /);
    expect(notePathD).toContain(" 618,");
    h.session.setCompactNoteIcons(false);
    expect(h.rendererPrototype._drawNote).toBe(originalDrawNote);
    expect(h.viewPrototype.getSelectableAnnotations).toBe(originalSelectable);
    expect(h.viewPrototype.getSelectedAnnotationAction).toBe(originalSelectedAction);

    // Visible types filter
    h.session.setVisibleTypes(new Set(["note"]));
    expect(document.querySelectorAll(".zmm-card")).toHaveLength(1);
    h.session.setVisibleTypes(new Set());
    expect(document.querySelector(".zmm-page-overlay")).toBeNull();
    expect(h.viewer.classList.contains("zmm-viewer")).toBe(false);
    h.session.setVisibleTypes(new Set(MARGIN_ANNOTATION_TYPES));
    expect(document.querySelectorAll(".zmm-card")).toHaveLength(4);

    // Zoom & overlay persistence
    const originalOverlay = document.querySelector(".zmm-page-overlay")!;
    const originalCard = document.querySelector('.zmm-card[data-annotation-key="COMMENT1"]')!;
    vi.useFakeTimers();
    h.page.replaceChildren();
    h.setRenderedPageWidth(720);
    h.pdfViewer.currentScale = 1;
    h.layoutHandlers.get("scalechanging")!();
    await vi.advanceTimersByTimeAsync(20);
    expect(h.viewerContainer.scrollLeft).toBe(60);
    expect(document.querySelector(".zmm-page-overlay")).toBe(originalOverlay);
    expect(document.querySelector('.zmm-card[data-annotation-key="COMMENT1"]')).toBe(originalCard);
    expect(
      document
        .querySelector('.zmm-line[data-annotation-key="COMMENT1"]')
        ?.getAttribute("d"),
    ).toMatch(/^M 12,20 C /);

    // Native annotation visibility filter
    const secondCommentCard = document.querySelector<HTMLElement>(
      '.zmm-card[data-annotation-key="COMMENT2"]',
    )!;
    await h.internalReader._annotationManager.setFilter({ hiddenIDs: ["COMMENT2"] });
    await vi.advanceTimersByTimeAsync(120);
    expect(secondCommentCard.classList.contains("zmm-filtered")).toBe(true);
    await h.internalReader._annotationManager.setFilter({ hiddenIDs: [] });
    await vi.advanceTimersByTimeAsync(120);
    expect(secondCommentCard.classList.contains("zmm-filtered")).toBe(false);

    // Overflow column toggle
    const leftColumn = document.querySelector<HTMLElement>(".zmm-margin-column-left")!;
    const overflowToggle = leftColumn.querySelector<HTMLButtonElement>(".zmm-margin-toggle")!;
    expect(overflowToggle.textContent).toContain("还有 1 条");
    overflowToggle.click();
    expect(leftColumn.classList.contains("zmm-margin-expanded")).toBe(true);
    overflowToggle.click();
    expect(leftColumn.classList.contains("zmm-margin-expanded")).toBe(false);

    // Hover expansion + pin button + external link + inline edit
    const commentCard = document.querySelector<HTMLElement>(
      '.zmm-card[data-annotation-key="COMMENT1"]',
    )!;
    const preview = commentCard.querySelector<HTMLDivElement>(".zmm-card-preview")!;
    Object.defineProperties(preview, {
      clientHeight: { configurable: true, get: () => 97 },
      scrollHeight: { configurable: true, get: () => 140 },
    });
    h.session.setRenderingPreferences({
      markdown: true,
      latex: true,
      breaks: true,
      allowRemoteImages: false,
      cardWidth: 310,
      previewFontSize: 100,
      mathScale: 100,
      compactHeadings: true,
    });
    commentCard.dispatchEvent(new Event("pointerenter"));
    expect(commentCard.classList.contains("zmm-hovered")).toBe(true);
    expect(h.nativeElements.get("COMMENT1")?.classList.contains("zmm-native-hover")).toBe(true);
    await vi.advanceTimersByTimeAsync(180);
    expect(preview.classList.contains("zmm-preview-expanded")).toBe(true);
    commentCard.dispatchEvent(new Event("pointerleave"));
    await vi.advanceTimersByTimeAsync(300);
    expect(preview.classList.contains("zmm-preview-expanded")).toBe(false);

    const previewExpand = commentCard.querySelector<HTMLButtonElement>(".zmm-preview-expand")!;
    previewExpand.click();
    expect(previewExpand.getAttribute("aria-pressed")).toBe("true");
    previewExpand.click();
    expect(preview.classList.contains("zmm-preview-expanded")).toBe(false);

    const paperLink = preview.querySelector<HTMLAnchorElement>("a")!;
    paperLink.click();
    expect((Zotero as any).launchURL).toHaveBeenCalledWith("https://example.org/paper");
    expect(commentCard.classList.contains("zmm-editing")).toBe(false);

    preview.click();
    const editor = commentCard.querySelector<HTMLTextAreaElement>(".zmm-card-editor")!;
    expect(editor.classList.contains("zmm-editor-hidden")).toBe(false);
    const markdownSource = "## 修改后的解释\n\n留住空行与公式：\\[f(x)=x^2\\]";
    editor.value = markdownSource;
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    editor.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }),
    );
    await vi.runAllTimersAsync();
    expect(annotations[0].comment).toBe(markdownSource);
    expect(commentCard.classList.contains("zmm-editing")).toBe(false);

    // Autosave + Escape cancel on note card
    const notePreview = document.querySelector<HTMLDivElement>(
      '[data-annotation-key="NOTE0001"] .zmm-card-preview',
    )!;
    notePreview.click();
    const noteEditor = document.querySelector<HTMLTextAreaElement>(
      '[data-annotation-key="NOTE0001"] .zmm-card-editor',
    )!;
    const autosavedSource = "**自动保存**\n\n$h(n)$";
    noteEditor.value = autosavedSource;
    noteEditor.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(750);
    expect(annotations[1].comment).toBe(autosavedSource);
    expect(noteEditor.classList.contains("zmm-editor-hidden")).toBe(false);

    noteEditor.value = "未保存的草稿";
    noteEditor.dispatchEvent(new Event("input", { bubbles: true }));
    noteEditor.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(noteEditor.value).toBe(autosavedSource);
    expect(annotations[1].comment).toBe(autosavedSource);

    h.session.destroy();
    expect(document.querySelector(".zmm-page-overlay")).toBeNull();
    expect(h.internalReader._updateState).toBe(h.nativeUpdateState);
  });

  it("toggles repeated task checkboxes by offset without entering edit mode", async () => {
    const annotations: MarginAnnotation[] = [
      {
        itemID: 31,
        key: "TASK0001",
        type: "highlight",
        comment: "- [ ] 重复任务\n- [ ] 重复任务\n- [x] 已完成",
        color: "#ffd400",
        pageLabel: "1",
        position: { pageIndex: 0, rects: [[10, 160, 200, 180]] },
        readOnly: false,
      },
    ];
    const h = createReaderHarness(annotations, { pageHeight: 500 });
    await h.session.start(true);

    const card = document.querySelector<HTMLElement>('.zmm-card[data-annotation-key="TASK0001"]')!;
    const boxes = card.querySelectorAll<HTMLInputElement>(".zmm-task-checkbox");
    expect(boxes).toHaveLength(3);
    expect(boxes[0]!.checked).toBe(false);
    expect(boxes[1]!.checked).toBe(false);
    expect(boxes[2]!.checked).toBe(true);

    vi.useFakeTimers();
    boxes[1]!.checked = true;
    boxes[1]!.dispatchEvent(new Event("change", { bubbles: true }));
    expect(card.classList.contains("zmm-editing")).toBe(false);
    await vi.advanceTimersByTimeAsync(750);
    expect(annotations[0].comment).toBe("- [ ] 重复任务\n- [x] 重复任务\n- [x] 已完成");

    h.session.destroy();
  });

  it("hydrates images, retries failures, opens lightbox, and revokes object URLs on unmount", async () => {
    const createUrl = vi.fn(() => "blob:zmm-mock-image");
    const revokeUrl = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: createUrl,
      revokeObjectURL: revokeUrl,
    });

    let shouldFail = true;
    const images: ImageService = {
      async importImage() {
        return { key: "ABCD2345" };
      },
      async resolve() {
        if (shouldFail) throw new ImageStoreError("download", "网络异常，请重试");
        return TINY_PNG;
      },
    };
    const annotations: MarginAnnotation[] = [
      {
        itemID: 41,
        key: "IMG00001",
        type: "highlight",
        comment: "图示：\n![实验曲线](zmm-att://ABCD2345)",
        color: "#2ea8e5",
        pageLabel: "1",
        position: { pageIndex: 0, rects: [[10, 160, 200, 180]] },
        readOnly: false,
      },
    ];
    const h = createReaderHarness(annotations, { images, pageHeight: 500 });
    await h.session.start(true);
    await Promise.resolve();
    await Promise.resolve();

    const retryBtn = document.querySelector<HTMLButtonElement>(".zmm-image-retry")!;
    expect(retryBtn).not.toBeNull();
    expect(document.querySelector(".zmm-image-error-msg")?.textContent).toContain("网络异常");

    shouldFail = false;
    retryBtn.click();
    await Promise.resolve();
    await Promise.resolve();

    const img = document.querySelector<HTMLImageElement>(".zmm-preview-image")!;
    expect(img).not.toBeNull();
    expect(img.src).toBe("blob:zmm-mock-image");
    expect(createUrl).toHaveBeenCalledTimes(1);

    // Click image -> opens lightbox without entering edit mode
    img.click();
    const card = document.querySelector<HTMLElement>('.zmm-card[data-annotation-key="IMG00001"]')!;
    expect(card.classList.contains("zmm-editing")).toBe(false);
    const lightbox = document.querySelector<HTMLElement>(".zmm-lightbox")!;
    expect(lightbox.hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(lightbox.hidden).toBe(true);

    h.session.destroy();
    expect(revokeUrl).toHaveBeenCalledWith("blob:zmm-mock-image");
  });

  it("handles slow pasted image with stale revision recovery and preserves user typing", async () => {
    let resolveImport!: (value: { key: string }) => void;
    const images: ImageService = {
      importImage: () => new Promise((resolve) => { resolveImport = resolve; }),
      resolve: async () => TINY_PNG,
    };
    const annotations: MarginAnnotation[] = [
      {
        itemID: 51,
        key: "PASTE001",
        type: "highlight",
        comment: "初始笔记",
        color: "#5fb236",
        pageLabel: "1",
        position: { pageIndex: 0, rects: [[10, 160, 200, 180]] },
        readOnly: false,
      },
    ];
    const h = createReaderHarness(annotations, { images, pageHeight: 500 });
    await h.session.start(true);

    const card = document.querySelector<HTMLElement>('.zmm-card[data-annotation-key="PASTE001"]')!;
    card.querySelector<HTMLDivElement>(".zmm-card-preview")!.click();
    const editor = card.querySelector<HTMLTextAreaElement>(".zmm-card-editor")!;
    editor.setSelectionRange(4, 4);

    // Dispatch paste event containing an image
    const pasteEvent = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, "clipboardData", {
      value: {
        items: [{ kind: "file", type: "image/png", getAsFile: () => TINY_PNG }],
        files: [],
      },
    });
    editor.dispatchEvent(pasteEvent);
    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(card.querySelector(".zmm-card-banners")?.textContent).toContain("正在导入图片");

    // User keeps typing while image import is still pending (advances revision)
    editor.value = "初始笔记，继续补充文字";
    editor.setSelectionRange(editor.value.length, editor.value.length);
    editor.dispatchEvent(new Event("input", { bubbles: true }));

    // Import completes -> revision is stale, so user text MUST be kept and insert action offered
    resolveImport({ key: "WXYZ2345" });
    await Promise.resolve();
    await Promise.resolve();

    expect(editor.value).toBe("初始笔记，继续补充文字");
    const insertBtn = (Array.from(card.querySelectorAll(".zmm-banner-btn")) as unknown as HTMLButtonElement[])
      .find((b) => b.textContent === "插入到当前光标")!;
    expect(insertBtn).not.toBeNull();
    insertBtn.click();
    expect(editor.value).toBe("初始笔记，继续补充文字![image](zmm-att://WXYZ2345)");

    h.session.destroy();
  });

  it("shares one Draft between margin card and split-screen modal, preserving draft on modal Esc", async () => {
    const annotations: MarginAnnotation[] = [
      {
        itemID: 61,
        key: "SPLIT001",
        type: "highlight",
        comment: "原始文本",
        color: "#a28ae5",
        pageLabel: "1",
        position: { pageIndex: 0, rects: [[10, 160, 200, 180]] },
        readOnly: false,
      },
    ];
    const h = createReaderHarness(annotations, { pageHeight: 500 });
    await h.session.start(true);

    const card = document.querySelector<HTMLElement>('.zmm-card[data-annotation-key="SPLIT001"]')!;
    card.querySelector<HTMLButtonElement>(".zmm-split-trigger")!.click();

    const modal = document.querySelector<HTMLElement>(".zmm-split-modal")!;
    expect(modal).not.toBeNull();
    const modalEditor = modal.querySelector<HTMLTextAreaElement>(".zmm-split-textarea")!;
    expect(modalEditor.value).toBe("原始文本");

    modalEditor.value = "在分栏中编辑的内容 $x^2$";
    modalEditor.dispatchEvent(new Event("input", { bubbles: true }));

    // Escape closes split modal and preserves draft (does NOT cancel)
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".zmm-split-modal")).toBeNull();
    expect(card.querySelector<HTMLTextAreaElement>(".zmm-card-editor")!.value).toBe(
      "在分栏中编辑的内容 $x^2$",
    );
    expect(card.querySelector(".zmm-card-preview")?.textContent).toContain("在分栏中编辑的内容");

    h.session.destroy();
  });

  it("respects IME composition and resolves external modification conflicts & save errors", async () => {
    let failWrite = true;
    const annotations: MarginAnnotation[] = [
      {
        itemID: 71,
        key: "CONF0001",
        type: "highlight",
        comment: "初始版本",
        color: "#ff6666",
        pageLabel: "1",
        position: { pageIndex: 0, rects: [[10, 160, 200, 180]] },
        readOnly: false,
      },
    ];
    const h = createReaderHarness(annotations, {
      pageHeight: 500,
      writeHook: async (id, text, expected) => {
        if (failWrite) throw new Error("磁盘写入失败");
        const item = annotations.find((a) => a.itemID === id)!;
        if (item.comment !== expected) throw new CommentConflict(item.comment);
        item.comment = text;
      },
    });
    await h.session.start(true);

    const card = document.querySelector<HTMLElement>('.zmm-card[data-annotation-key="CONF0001"]')!;
    card.querySelector<HTMLDivElement>(".zmm-card-preview")!.click();
    const editor = card.querySelector<HTMLTextAreaElement>(".zmm-card-editor")!;

    // IME composition should NOT intercept Escape
    editor.dispatchEvent(new Event("compositionstart"));
    editor.value = "zhongwen";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(card.classList.contains("zmm-editing")).toBe(true);
    vi.useFakeTimers();
    editor.value = "中文本地修改";
    editor.dispatchEvent(new Event("compositionend"));

    // Flush fails -> persistent error banner with retry
    await vi.advanceTimersByTimeAsync(750);
    expect(card.querySelector(".zmm-banner-error")?.textContent).toContain("磁盘写入失败");

    // External modification triggers conflict UI
    annotations[0].comment = "外部版本";
    h.drafts.refresh(71, "外部版本", false);
    const conflictBanner = card.querySelector(".zmm-conflict-banner")!;
    expect(conflictBanner).not.toBeNull();
    expect(conflictBanner.textContent).toContain("初始版本");
    expect(conflictBanner.textContent).toContain("中文本地修改");
    expect(conflictBanner.textContent).toContain("外部版本");

    // Resolve choosing local, then retry write succeeds
    failWrite = false;
    const keepLocalBtn = (Array.from(conflictBanner.querySelectorAll("button")) as unknown as HTMLButtonElement[])
      .find((b) => b.textContent === "保留本地")!;
    keepLocalBtn.click();
    expect(card.querySelector(".zmm-conflict-banner")).toBeNull();
    await vi.advanceTimersByTimeAsync(750);
    expect(annotations[0].comment).toBe("中文本地修改");

    h.session.destroy();
  });

  it("refreshes preview when breaks or allowRemoteImages preferences change", async () => {
    const annotations: MarginAnnotation[] = [
      {
        itemID: 81,
        key: "PREF0001",
        type: "highlight",
        comment: "第一行\n第二行\n![外链](https://example.org/pic.png)",
        color: "#ffd400",
        pageLabel: "1",
        position: { pageIndex: 0, rects: [[10, 160, 200, 180]] },
        readOnly: false,
      },
    ];
    const backend = mockReaderBackend(annotations);
    const h = createReaderHarness(annotations, { pageHeight: 500 });
    expect(backend.list(1)).toHaveLength(1);
    await h.session.start(true);

    const preview = document.querySelector<HTMLDivElement>(
      '[data-annotation-key="PREF0001"] .zmm-card-preview',
    )!;
    expect(preview.innerHTML).toContain("<br");
    expect(preview.querySelector("img")).toBeNull();

    h.session.setRenderingPreferences({
      markdown: true,
      latex: true,
      breaks: false,
      allowRemoteImages: true,
      cardWidth: 300,
      previewFontSize: 100,
      mathScale: 100,
      compactHeadings: true,
    });
    expect(preview.innerHTML).not.toContain("<br");
    expect(preview.querySelector('img[src="https://example.org/pic.png"]')).not.toBeNull();

    h.session.destroy();
  });

  it("survives Gecko cross-compartment MutationObserver rejection and clones cross-compartment image Blobs", async () => {
    const originalMO = (window as any).MutationObserver;
    (window as any).MutationObserver = function () {
      throw new Error("Permission denied to access property \"apply\"");
    };
    const originalURL = window.URL;
    let firstUrlAttempt = true;
    const createObjectURL = vi.fn((blob: Blob) => {
      if (firstUrlAttempt) {
        firstUrlAttempt = false;
        throw new TypeError("URL.createObjectURL: Argument 1 does not implement interface Blob");
      }
      return `blob:cloned-${blob.type}`;
    });
    const revokeObjectURL = vi.fn();
    Object.defineProperty(window, "URL", {
      configurable: true,
      value: { createObjectURL, revokeObjectURL },
    });

    try {
      const annotations: MarginAnnotation[] = [
        {
          itemID: 91,
          key: "XRAY0001",
          type: "highlight",
          comment: "跨隔舱测试 ![图](zmm-att://ABCD2345)",
          color: "#ffd400",
          pageLabel: "1",
          position: { pageIndex: 0, rects: [[10, 160, 200, 180]] },
          readOnly: false,
        },
      ];
      const h = createReaderHarness(annotations, { pageHeight: 500 });
      await h.session.start(true);
      await new Promise((r) => setTimeout(r, 10));

      expect(document.querySelectorAll(".zmm-card")).toHaveLength(1);
      const img = document.querySelector<HTMLImageElement>(".zmm-preview-image")!;
      expect(img).not.toBeNull();
      expect(img.src).toBe("blob:cloned-image/png");
      expect(createObjectURL).toHaveBeenCalledTimes(2);
      h.session.destroy();
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:cloned-image/png");
    } finally {
      (window as any).MutationObserver = originalMO;
      Object.defineProperty(window, "URL", { configurable: true, value: originalURL });
    }
  });
});
