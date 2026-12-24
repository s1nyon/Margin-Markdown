import {
  annotationAnchor,
  compactNoteAnchor,
  shouldDisplayAnnotation,
} from "../core/annotation-model";
import type {
  Draft,
  DraftSnapshot,
  Preview,
  ReaderBackend,
} from "../core/contracts";
import {
  layoutCollapsibleMargin,
  type PositionedLayoutItem,
} from "../core/margin-layout";
import {
  MARGIN_ANNOTATION_TYPES,
  type MarginAnnotation,
  type MarginAnnotationType,
  type PageAnchor,
} from "../core/types";
import {
  renderPreview,
  type RenderingPreferences,
} from "../rendering/renderer";
import { KATEX_CSS } from "../rendering/katex-styles.generated";
import {
  copyPlainText,
  createIcon,
  createObjectUrlForDoc,
  detectDocumentTheme,
  extractClipboardImages,
  findImageReferences,
  formatImageError,
  handleWritingAssistKeydown,
  insertBlockFormula,
  queryElements,
  removeImageReferenceAt,
  renderPreviewCodeEnhancements,
  revokeObjectUrlForDoc,
  wrapMarkdownSelection,
} from "./editor-utils";
import { ImageLightbox } from "./image-lightbox";
import {
  type PdfPageHandle,
  ZoteroReaderAdapter,
} from "./reader-adapter";
import { SplitEditorModal } from "./split-editor-modal";
import { PDF_STYLES } from "./styles";

const SVG_NS = "http://www.w3.org/2000/svg";
const STYLE_ID = "zmm-pdf-styles";
const KATEX_STYLE_ID = "zmm-katex-styles";
const DEFAULT_CARD_WIDTH = 300;
const CARD_GAP_FROM_PAGE = 18;
const EXTRA_VIEWER_GUTTER = 16;
const COLLAPSE_SCALE_THRESHOLD = 0.8;
const LAYOUT_PADDING = 8;
const CARD_GAP = 8;
const SUMMARY_HEIGHT = 34;
const EXPANDED_TOP_PADDING = 48;
const FILTER_UI_SETTLE_MS = 80;
const HOVER_EXPAND_DELAY_MS = 180;
const HOVER_COLLAPSE_DELAY_MS = 300;
const INLINE_EDITOR_MAX_HEIGHT = 340;
const DEFAULT_RENDERING_PREFERENCES: RenderingPreferences = {
  markdown: true,
  breaks: true,
  allowRemoteImages: false,
  latex: true,
  cardWidth: DEFAULT_CARD_WIDTH,
  previewFontSize: 100,
  mathScale: 100,
  compactHeadings: true,
};

type MarginSide = PageAnchor["side"];

interface CardRuntime {
  annotation: MarginAnnotation;
  anchor: PageAnchor;
  draft: Draft;
  unsubscribe: () => void;
  draftState: DraftSnapshot;
  displayedRevision: number;
  initializing: boolean;
  mounted: boolean;
  card: HTMLElement;
  actions: HTMLElement;
  editActionBtn: HTMLButtonElement;
  splitActionBtn: HTMLButtonElement;
  copyActionBtn: HTMLButtonElement;
  expandButton: HTMLButtonElement;
  inlineToolbar: HTMLElement;
  inlinePreviewToggle: HTMLButtonElement;
  inlinePreviewMode: boolean;
  banners: HTMLElement;
  preview: HTMLDivElement;
  editorWrap: HTMLElement;
  editor: HTMLTextAreaElement;
  thumbStrip: HTMLElement;
  fileInput: HTMLInputElement;
  footer: HTMLElement;
  state: HTMLElement;
  previewExpanded: boolean;
  pointerInside: boolean;
  hoverExpanded: boolean;
  pinnedExpanded: boolean;
  focusWithin: boolean;
  selectionWithin: boolean;
  pointerSelecting: boolean;
  truncated: boolean;
  previewMeasurementDirty: boolean;
  composing: boolean;
  suppressBlurClose: boolean;
  staleEditNotice: boolean;
  pendingInsertKey?: string;
  imageNotice?: { text: string; error?: boolean };
  imageOpSeq: number;
  renderGeneration: number;
  thumbGeneration: number;
  objectURLs: string[];
  thumbObjectURLs: string[];
  lastRenderedText?: string;
  lastRenderedStatus?: DraftSnapshot["status"];
  measuredHeight?: number;
  heightMode?: string;
  statusTimer?: ReturnType<typeof setTimeout>;
  expandTimer?: ReturnType<typeof setTimeout>;
  collapseTimer?: ReturnType<typeof setTimeout>;
}

interface MountedPage {
  handle: PdfPageHandle;
  overlay: HTMLElement;
  lines: SVGSVGElement;
  cards: HTMLElement;
  columns: Record<MarginSide, MarginColumnRuntime>;
  runtimes: CardRuntime[];
  positions: Map<string, PositionedLayoutItem>;
}

interface MarginColumnRuntime {
  side: MarginSide;
  root: HTMLElement;
  scrollport: HTMLElement;
  content: HTMLElement;
  toggle: HTMLButtonElement;
}

export class ReaderSession {
  private readonly adapter: ZoteroReaderAdapter;
  private readonly lightbox = new ImageLightbox();
  private readonly splitModal = new SplitEditorModal();
  private readonly forcedKeys = new Set<string>();
  private readonly mountedPages = new Map<number, MountedPage>();
  private readonly expandedMargins = new Set<string>();
  private readonly pinnedPreviewKeys = new Set<string>();
  private readonly pendingImageRelayoutPages = new Set<number>();
  private visibleTypes = new Set<MarginAnnotationType>(MARGIN_ANNOTATION_TYPES);
  private annotations: MarginAnnotation[] = [];
  private nativeVisibleIDs?: ReadonlySet<string>;
  private activeKey?: string;
  private hoveredKey?: string;
  private compactNoteIcons = false;
  private renderingPreferences: RenderingPreferences = {
    ...DEFAULT_RENDERING_PREFERENCES,
  };
  private enabled = true;
  private started = false;
  private adapterReady = false;
  private destroyed = false;
  private initializePromise?: Promise<void>;
  private pendingRefresh = false;
  private cancelRenderFrame?: () => void;
  private cancelVisibilityFrame?: () => void;
  private cancelImageRelayoutFrame?: () => void;
  private visibilityTimer?: ReturnType<typeof setTimeout>;
  private pendingVisibilityPages: MountedPage[] = [];
  private renderFramesRemaining = 0;
  private centerFramesRemaining = 0;
  private overlayRoot?: HTMLElement;
  private interactionDocument?: Document;
  private themeObserver?: MutationObserver;
  private themeMediaQuery?: MediaQueryList;
  private readonly onThemeChange = () => this.syncDocumentTheme();
  private readonly onDocumentPointerUp = () => this.finishPointerSelection();
  private readonly onDocumentSelectionChange = () => this.updateSelectionStates();
  private readonly onFontsLoaded = () => {
    for (const runtime of this.cardRuntimes()) runtime.previewMeasurementDirty = true;
    this.remeasurePreviews();
  };

  constructor(
    readonly reader: any,
    private readonly store: ReaderBackend,
    private readonly onStateChange: () => void,
  ) {
    this.adapter = new ZoteroReaderAdapter(reader);
  }

  get attachmentID(): number {
    return Number(this.reader?.itemID);
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  async start(enabled: boolean): Promise<void> {
    if (this.destroyed) return;
    this.enabled = enabled;
    this.initializePromise ??= this.initialize();
    await this.initializePromise;
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (enabled && this.adapterReady) {
      this.render();
    } else {
      this.removeUi();
    }
    this.onStateChange();
  }

  setVisibleTypes(types: ReadonlySet<MarginAnnotationType>): void {
    if (
      this.visibleTypes.size === types.size
      && [...types].every((type) => this.visibleTypes.has(type))
    ) {
      return;
    }
    this.visibleTypes = new Set(types);
    if (!this.enabled || !this.adapterReady) return;
    if (this.hasBlockingEditor()) {
      this.pendingRefresh = true;
      return;
    }
    this.render();
  }

  setCompactNoteIcons(enabled: boolean): void {
    if (this.compactNoteIcons === enabled) return;
    this.compactNoteIcons = enabled;
    if (this.adapterReady) {
      this.syncCompactNoteIcons();
      if (this.enabled) this.render();
    }
  }

  setRenderingPreferences(preferences: RenderingPreferences): void {
    const normalized: RenderingPreferences = {
      ...DEFAULT_RENDERING_PREFERENCES,
      ...preferences,
      breaks: preferences.breaks !== false,
      allowRemoteImages: preferences.allowRemoteImages === true,
    };
    const prev = this.renderingPreferences;
    if (
      prev.markdown === normalized.markdown
      && prev.latex === normalized.latex
      && prev.breaks === normalized.breaks
      && prev.allowRemoteImages === normalized.allowRemoteImages
      && prev.cardWidth === normalized.cardWidth
      && prev.previewFontSize === normalized.previewFontSize
      && prev.mathScale === normalized.mathScale
      && prev.compactHeadings === normalized.compactHeadings
    ) return;

    const contentRenderChanged =
      prev.markdown !== normalized.markdown
      || prev.latex !== normalized.latex
      || prev.breaks !== normalized.breaks
      || prev.allowRemoteImages !== normalized.allowRemoteImages;

    this.renderingPreferences = normalized;
    this.applyCardGeometry();
    this.splitModal.updatePreferences(normalized);

    for (const runtime of this.cardRuntimes()) {
      if (contentRenderChanged) {
        this.updatePreview(runtime);
      } else {
        runtime.previewMeasurementDirty = true;
        runtime.card.classList.toggle(
          "zmm-compact-headings",
          normalized.compactHeadings,
        );
        this.applyRenderingPreferences(runtime);
        this.measurePreviewOverflow(runtime);
        this.syncPreviewDOM(runtime);
      }
      runtime.measuredHeight = undefined;
    }
    for (const mounted of this.mountedPages.values()) this.layoutPage(mounted);
  }

  async reveal(keys: readonly string[]): Promise<void> {
    keys.forEach((key) => this.forcedKeys.add(String(key)));
    if (!this.enabled) this.setEnabled(true);
    await this.refresh(true);
    const first = keys[0] && String(keys[0]);
    if (!first) return;

    this.setActive(first);
    setTimeout(() => {
      const runtime = this.cardRuntimes().find(
        (candidate) => candidate.annotation.key === first,
      );
      if (runtime) this.openEditor(runtime, true);
    }, 0);
  }

  async refresh(force = false): Promise<void> {
    if (this.destroyed || !Number.isInteger(this.attachmentID)) return;
    if (!force && this.hasBlockingEditor()) {
      this.pendingRefresh = true;
      return;
    }

    this.pendingRefresh = false;
    this.annotations = this.store.list(this.attachmentID);
    const annotationKeys = new Set(this.annotations.map((annotation) => annotation.key));
    for (const key of this.pinnedPreviewKeys) {
      if (!annotationKeys.has(key)) this.pinnedPreviewKeys.delete(key);
    }
    if (this.adapterReady) this.syncCompactNoteIcons();
    if (this.enabled && this.adapterReady) this.render();
  }

  destroy(): void {
    this.destroyed = true;
    this.adapterReady = false;
    this.cancelRenderFrame?.();
    this.cancelRenderFrame = undefined;
    this.cancelVisibilityFrame?.();
    this.cancelVisibilityFrame = undefined;
    this.cancelImageRelayoutFrame?.();
    this.cancelImageRelayoutFrame = undefined;
    this.pendingImageRelayoutPages.clear();
    if (this.visibilityTimer) clearTimeout(this.visibilityTimer);
    this.visibilityTimer = undefined;
    this.pendingVisibilityPages = [];
    this.renderFramesRemaining = 0;
    this.centerFramesRemaining = 0;
    this.splitModal.destroy();
    this.lightbox.destroy();
    this.removeUi();
    this.adapter.destroy();
  }

  private scheduleRender(frames = 4): void {
    if (this.destroyed || !this.enabled || !this.adapterReady) return;
    this.renderFramesRemaining = Math.max(this.renderFramesRemaining, frames);
    if (this.cancelRenderFrame) return;
    this.cancelRenderFrame = this.adapter.scheduleAnimationFrame(() => {
      this.cancelRenderFrame = undefined;
      if (this.hasBlockingEditor()) {
        this.pendingRefresh = true;
        this.renderFramesRemaining = 0;
        return;
      }
      this.render();
      if (this.centerFramesRemaining) {
        this.adapter.centerCurrentPageHorizontally();
        this.centerFramesRemaining = Math.max(0, this.centerFramesRemaining - 1);
      }
      this.renderFramesRemaining = Math.max(0, this.renderFramesRemaining - 1);
      if (this.renderFramesRemaining) this.scheduleRender(0);
    });
  }

  private scheduleImageRelayout(pageIndex: number): void {
    if (this.destroyed || !this.enabled || !this.adapterReady) return;
    this.pendingImageRelayoutPages.add(pageIndex);
    if (this.cancelImageRelayoutFrame) return;
    this.cancelImageRelayoutFrame = this.adapter.scheduleAnimationFrame(() => {
      this.cancelImageRelayoutFrame = undefined;
      const pages = [...this.pendingImageRelayoutPages];
      this.pendingImageRelayoutPages.clear();
      for (const index of pages) {
        const mounted = this.mountedPages.get(index);
        if (!mounted) continue;
        for (const runtime of mounted.runtimes) {
          runtime.previewMeasurementDirty = true;
          runtime.measuredHeight = undefined;
        }
        this.layoutPage(mounted);
      }
    });
  }

  private render(): void {
    if (!this.started || !this.adapterReady || this.destroyed || !this.enabled) return;
    const doc = this.adapter.document();
    const viewer = this.adapter.viewerElement();
    this.ensureStyles(doc);

    const displayable = this.annotations.filter(
      (annotation) =>
        this.visibleTypes.has(annotation.type)
        && shouldDisplayAnnotation(annotation, this.forcedKeys),
    );
    const hasDisplayableAnnotations = displayable.length > 0;
    viewer.classList.toggle("zmm-viewer", hasDisplayableAnnotations);
    if (hasDisplayableAnnotations) {
      this.ensureOverlayRoot(doc, viewer);
    } else {
      for (const pageIndex of [...this.mountedPages.keys()]) {
        this.unmountPage(pageIndex);
      }
      this.overlayRoot?.remove();
      this.overlayRoot = undefined;
      return;
    }
    const pageIndexes = new Set(
      displayable.map((annotation) => annotation.position.pageIndex),
    );

    for (const pageIndex of [...this.mountedPages.keys()]) {
      if (!pageIndexes.has(pageIndex)) this.unmountPage(pageIndex);
    }

    let waitingForPage = false;
    for (const pageIndex of pageIndexes) {
      const handle = this.adapter.page(pageIndex);
      if (!handle) {
        const mounted = this.mountedPages.get(pageIndex);
        if (mounted && !mounted.handle.element.isConnected) {
          this.unmountPage(pageIndex);
        }
        if (pageIndex < this.adapter.pageCount()) waitingForPage = true;
        continue;
      }
      const pageAnnotations = displayable.filter(
        (annotation) => annotation.position.pageIndex === pageIndex,
      );
      this.renderPage(handle, pageAnnotations);
    }
    this.syncActiveCards();
    if (waitingForPage) this.scheduleRender(1);
  }

  private async initialize(): Promise<void> {
    await this.adapter.ready();
    if (this.destroyed) return;

    this.adapterReady = true;
    this.started = true;
    this.nativeVisibleIDs = this.adapter.visibleAnnotationIDs();
    this.adapter.onLayoutChange((reason) => {
      if (reason === "scalechanging") {
        this.centerFramesRemaining = Math.max(this.centerFramesRemaining, 4);
      }
      this.scheduleRender();
    });
    this.adapter.onAnnotationVisibilityChange(() => {
      this.scheduleVisibilityUpdate();
    });
    this.adapter.onNativeSelectionChange((ids) => {
      if (ids.length === 1) this.setActive(ids[0]);
    });
    await this.refresh(true);
    this.onStateChange();
  }

  private renderPage(
    handle: PdfPageHandle,
    annotations: MarginAnnotation[],
  ): void {
    const existing = this.mountedPages.get(handle.pageIndex);
    if (
      existing?.handle.element === handle.element &&
      this.updateMountedPage(existing, handle, annotations)
    ) {
      return;
    }

    this.unmountPage(handle.pageIndex);
    const doc = handle.element.ownerDocument;
    this.bindInteractionDocument(doc);
    const overlay = doc.createElement("div");
    const lines = doc.createElementNS(SVG_NS, "svg") as SVGSVGElement;
    const cards = doc.createElement("div");
    const columns = {
      left: this.createMarginColumn(doc, "left"),
      right: this.createMarginColumn(doc, "right"),
    };
    overlay.className = "zmm-page-overlay";
    overlay.classList.toggle("zmm-low-zoom", handle.scale < COLLAPSE_SCALE_THRESHOLD);
    lines.classList.add("zmm-line-layer");
    cards.className = "zmm-card-layer";
    cards.append(columns.left.root, columns.right.root);
    overlay.append(lines, cards);
    handle.element.classList.add("zmm-page");
    this.overlayRoot?.append(overlay);

    const mounted: MountedPage = {
      handle,
      overlay,
      lines,
      cards,
      columns,
      runtimes: [],
      positions: new Map(),
    };
    this.mountedPages.set(handle.pageIndex, mounted);
    for (const column of [columns.left, columns.right]) {
      column.toggle.addEventListener("click", () => {
        this.toggleMargin(mounted, column.side);
      });
      column.scrollport.addEventListener("scroll", () => {
        this.redrawLeaderLines(mounted);
      });
    }

    for (const annotation of annotations) {
      const anchor = this.annotationAnchorForHandle(annotation, handle);
      if (!anchor) continue;
      const runtime = this.createCard(doc, annotation, anchor, handle.pageIndex);
      runtime.card.classList.toggle(
        "zmm-filtered",
        !this.isNativeAnnotationVisible(annotation.key),
      );
      mounted.runtimes.push(runtime);
      columns[anchor.side].content.append(runtime.card);
      this.resizeEditor(runtime.editor);
    }
    this.layoutPage(mounted);
  }

  private updateMountedPage(
    mounted: MountedPage,
    handle: PdfPageHandle,
    annotations: MarginAnnotation[],
  ): boolean {
    const prepared = annotations
      .map((annotation) => ({
        annotation,
        anchor: this.annotationAnchorForHandle(annotation, handle),
      }))
      .filter(
        (entry): entry is { annotation: MarginAnnotation; anchor: PageAnchor } =>
          Boolean(entry.anchor),
      );
    if (prepared.length !== mounted.runtimes.length) return false;
    const byKey = new Map(
      prepared.map((entry) => [entry.annotation.key, entry] as const),
    );
    if (
      mounted.runtimes.some(
        (runtime) => !byKey.has(runtime.annotation.key),
      )
    ) {
      return false;
    }

    mounted.handle = handle;
    mounted.overlay.classList.toggle(
      "zmm-low-zoom",
      handle.scale < COLLAPSE_SCALE_THRESHOLD,
    );
    for (const runtime of mounted.runtimes) {
      const entry = byKey.get(runtime.annotation.key)!;
      const annotationChanged = runtime.annotation !== entry.annotation;
      const previousSide = runtime.anchor.side;
      runtime.annotation = entry.annotation;
      runtime.anchor = entry.anchor;
      if (previousSide !== entry.anchor.side) {
        runtime.card.classList.toggle("zmm-card-left", entry.anchor.side === "left");
        runtime.card.classList.toggle("zmm-card-right", entry.anchor.side === "right");
        mounted.columns[entry.anchor.side].content.append(runtime.card);
      }

      if (annotationChanged) {
        runtime.card.style.setProperty("--zmm-color", entry.annotation.color);
        runtime.editor.placeholder =
          entry.annotation.type === "note"
            ? "点击输入独立评论…"
            : "点击输入划线解释…";
        const annotationLabel = typeLabel(entry.annotation.type);
        const pageLabel = entry.annotation.pageLabel || handle.pageIndex + 1;
        const readOnly = runtime.draftState.status === "readonly" || entry.annotation.readOnly;
        runtime.preview.setAttribute(
          "aria-label",
          `${readOnly ? "查看" : "编辑"}${annotationLabel}，第 ${pageLabel} 页`,
        );
        runtime.editor.setAttribute(
          "aria-label",
          `${annotationLabel}，第 ${pageLabel} 页`,
        );
      }
      // Never overwrite current draft text with entry.annotation.comment here.
      // DraftManager is the single source of truth via runtime.draft.subscribe.
    }
    this.layoutPage(mounted);
    return true;
  }

  private createMarginColumn(
    doc: Document,
    side: MarginSide,
  ): MarginColumnRuntime {
    const root = doc.createElement("section");
    const scrollport = doc.createElement("div");
    const content = doc.createElement("div");
    const toggle = doc.createElement("button");
    root.className = `zmm-margin-column zmm-margin-column-${side}`;
    scrollport.className = "zmm-margin-scrollport";
    content.className = "zmm-margin-content";
    toggle.type = "button";
    toggle.className = "zmm-margin-toggle";
    toggle.hidden = true;
    scrollport.append(content);
    root.append(scrollport, toggle);
    return { side, root, scrollport, content, toggle };
  }

  private toggleMargin(mounted: MountedPage, side: MarginSide): void {
    const key = this.marginStateKey(mounted.handle.pageIndex, side);
    const column = mounted.columns[side];
    if (this.expandedMargins.has(key)) {
      this.expandedMargins.delete(key);
      const activeEditor = mounted.runtimes.find(
        (runtime) =>
          runtime.anchor.side === side &&
          runtime.editor.ownerDocument.activeElement === runtime.editor,
      );
      activeEditor?.editor.blur();
      column.scrollport.scrollTop = 0;
    } else {
      this.expandedMargins.add(key);
    }
    this.layoutPage(mounted);
  }

  private marginStateKey(pageIndex: number, side: MarginSide): string {
    return `${pageIndex}:${side}`;
  }

  private createCard(
    doc: Document,
    annotation: MarginAnnotation,
    anchor: PageAnchor,
    pageIndex: number,
  ): CardRuntime {
    const draft = this.store.drafts.open(annotation);
    const initialSnap = draft.snapshot();

    const card = doc.createElement("article");
    const accent = doc.createElement("span");
    const actions = doc.createElement("div");
    const editActionBtn = doc.createElement("button");
    const splitActionBtn = doc.createElement("button");
    const expandButton = doc.createElement("button");
    const copyActionBtn = doc.createElement("button");
    const inlineToolbar = doc.createElement("div");
    const banners = doc.createElement("div");
    const preview = doc.createElement("div");
    const editorWrap = doc.createElement("div");
    const editor = doc.createElement("textarea");
    const thumbStrip = doc.createElement("div");
    const fileInput = doc.createElement("input");
    const footer = doc.createElement("footer");
    const state = doc.createElement("span");

    card.className = `zmm-card zmm-card-${anchor.side}`;
    card.dataset.annotationKey = annotation.key;
    card.style.setProperty("--zmm-color", annotation.color);

    accent.className = "zmm-card-accent";
    accent.setAttribute("aria-hidden", "true");

    // Hover floating action pill
    actions.className = "zmm-card-actions";
    actions.setAttribute("role", "toolbar");
    actions.setAttribute("aria-label", "批注操作");

    editActionBtn.type = "button";
    editActionBtn.className = "zmm-action-btn";
    editActionBtn.title = "编辑批注";
    editActionBtn.setAttribute("aria-label", "编辑批注");
    editActionBtn.append(createIcon(doc, "edit", 13));
    editActionBtn.hidden = initialSnap.status === "readonly";

    splitActionBtn.type = "button";
    splitActionBtn.className = "zmm-action-btn zmm-split-trigger";
    splitActionBtn.title = "放大分栏编辑";
    splitActionBtn.setAttribute("aria-label", "放大分栏编辑");
    splitActionBtn.append(createIcon(doc, "expand", 13));

    expandButton.type = "button";
    expandButton.className = "zmm-action-btn zmm-preview-expand";
    expandButton.title = "固定展开";
    expandButton.setAttribute("aria-label", "固定展开");
    expandButton.append(createIcon(doc, "pin", 13));
    expandButton.hidden = true;

    copyActionBtn.type = "button";
    copyActionBtn.className = "zmm-action-btn";
    copyActionBtn.title = "复制 Markdown";
    copyActionBtn.setAttribute("aria-label", "复制 Markdown");
    copyActionBtn.append(createIcon(doc, "copy", 13));

    actions.append(editActionBtn, splitActionBtn, expandButton, copyActionBtn);

    // Inline editing toolbar
    inlineToolbar.className = "zmm-inline-toolbar zmm-editor-hidden";
    const formatLeft = doc.createElement("div");
    formatLeft.className = "zmm-inline-toolbar-group";
    const formatRight = doc.createElement("div");
    formatRight.className = "zmm-inline-toolbar-group";

    const makeInlineTool = (
      icon: Parameters<typeof createIcon>[1],
      title: string,
      onClick: () => void,
      extraClass = "",
    ): HTMLButtonElement => {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = `zmm-tool-btn ${extraClass}`.trim();
      btn.title = title;
      btn.setAttribute("aria-label", title);
      btn.append(createIcon(doc, icon, 13));
      btn.addEventListener("mousedown", (event) => event.preventDefault());
      btn.addEventListener("pointerdown", (event) => event.stopPropagation());
      btn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      });
      return btn;
    };

    const inlinePreviewToggle = makeInlineTool("eye", "预览切换", () => {
      this.toggleInlinePreview(runtime);
    }, "zmm-inline-preview-toggle");

    const annotationLabel = typeLabel(annotation.type);
    const pageLabel = annotation.pageLabel || pageIndex + 1;

    banners.className = "zmm-card-banners";
    banners.hidden = true;

    preview.className = "zmm-card-preview zmm-prose";
    preview.setAttribute("role", "group");
    preview.tabIndex = 0;
    preview.setAttribute(
      "aria-label",
      `${initialSnap.status === "readonly" ? "查看" : "编辑"}${annotationLabel}，第 ${pageLabel} 页`,
    );

    editorWrap.className = "zmm-editor-wrap zmm-editor-hidden";
    editor.className = "zmm-card-editor zmm-editor-hidden";
    editor.readOnly = initialSnap.status === "readonly";
    editor.placeholder = annotation.type === "note" ? "点击输入独立评论…" : "点击输入划线解释…";
    editor.spellcheck = false;
    editor.dir = "auto";
    editor.setAttribute("aria-multiline", "true");
    editor.setAttribute("aria-readonly", String(initialSnap.status === "readonly"));
    editor.setAttribute("aria-label", `${annotationLabel}，第 ${pageLabel} 页`);
    editor.value = initialSnap.text;

    thumbStrip.className = "zmm-thumb-strip";
    thumbStrip.hidden = true;

    fileInput.type = "file";
    fileInput.accept = "image/png,image/jpeg,image/webp,image/gif,image/bmp";
    fileInput.hidden = true;

    editorWrap.append(editor, thumbStrip, fileInput);

    footer.className = "zmm-card-footer";
    state.className = "zmm-save-state";
    state.textContent = initialSnap.status === "readonly" ? "只读" : "";
    footer.append(state);

    card.append(accent, actions, inlineToolbar, banners, preview, editorWrap, footer);

    const runtime: CardRuntime = {
      annotation,
      anchor,
      draft,
      unsubscribe: () => undefined,
      draftState: initialSnap,
      displayedRevision: initialSnap.revision,
      initializing: true,
      mounted: true,
      card,
      actions,
      editActionBtn,
      splitActionBtn,
      copyActionBtn,
      expandButton,
      inlineToolbar,
      inlinePreviewToggle,
      inlinePreviewMode: false,
      banners,
      preview,
      editorWrap,
      editor,
      thumbStrip,
      fileInput,
      footer,
      state,
      previewExpanded: false,
      pointerInside: false,
      hoverExpanded: false,
      pinnedExpanded: this.pinnedPreviewKeys.has(annotation.key),
      focusWithin: false,
      selectionWithin: false,
      pointerSelecting: false,
      truncated: false,
      previewMeasurementDirty: true,
      composing: false,
      suppressBlurClose: false,
      staleEditNotice: false,
      imageOpSeq: 0,
      renderGeneration: 0,
      thumbGeneration: 0,
      objectURLs: [],
      thumbObjectURLs: [],
    };

    // Populate inline toolbar actions (now runtime is initialized)
    formatLeft.append(
      makeInlineTool("bold", "加粗 (Ctrl/Cmd+B)", () => this.applyInlineFormat(runtime, "**")),
      makeInlineTool("italic", "斜体 (Ctrl/Cmd+I)", () => this.applyInlineFormat(runtime, "*")),
      makeInlineTool("code", "行内代码", () => this.applyInlineFormat(runtime, "`")),
      makeInlineTool("mathInline", "行内公式 $…$", () => this.applyInlineFormat(runtime, "$")),
      makeInlineTool("mathBlock", "块级公式 $$…$$", () => this.applyInlineBlockMath(runtime)),
      makeInlineTool("image", "插入图片 (PNG / JPEG)", () => this.triggerFilePicker(runtime)),
    );
    formatRight.append(
      inlinePreviewToggle,
      makeInlineTool("expand", "放大分栏编辑", () => this.openSplitEditor(runtime)),
      makeInlineTool("check", "保存并完成 (Ctrl/Cmd+Enter)", () => {
        void this.finishInlineEdit(runtime, pageIndex);
      }, "zmm-tool-btn-primary"),
    );
    inlineToolbar.append(formatLeft, formatRight);

    // Subscribe to unified draft (fires immediately with initial state)
    runtime.unsubscribe = draft.subscribe((nextState) => {
      this.onDraftState(runtime, nextState, pageIndex);
    });
    runtime.initializing = false;
    card.classList.toggle("zmm-hovered", this.hoveredKey === annotation.key);

    // Card-level interactions
    card.addEventListener("pointerenter", () => {
      this.setHovered(runtime.annotation.key);
      this.enterPreview(runtime);
    });
    card.addEventListener("pointerleave", () => {
      this.setHovered();
      this.leavePreview(runtime);
    });
    card.addEventListener("focusin", () => this.focusPreview(runtime));
    card.addEventListener("focusout", () => {
      setTimeout(() => this.refreshFocusState(runtime), 0);
    });
    card.addEventListener("pointerdown", (event) => {
      if ((event.target as Element).closest(
        "a, button, input, textarea, .zmm-card-preview, .zmm-card-actions, .zmm-inline-toolbar, .zmm-card-banners, .zmm-thumb-strip",
      )) return;
      this.setActive(runtime.annotation.key);
      this.adapter.selectAnnotation(runtime.annotation.key);
    });

    // Action pill handlers
    for (const btn of [editActionBtn, splitActionBtn, expandButton, copyActionBtn]) {
      btn.addEventListener("pointerdown", (event) => event.stopPropagation());
    }
    editActionBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (runtime.draftState.status !== "readonly") this.openEditor(runtime);
    });
    splitActionBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.openSplitEditor(runtime);
    });
    expandButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      runtime.pinnedExpanded = !runtime.pinnedExpanded;
      if (runtime.pinnedExpanded) this.pinnedPreviewKeys.add(runtime.annotation.key);
      else this.pinnedPreviewKeys.delete(runtime.annotation.key);
      this.changePreviewState(runtime);
    });
    copyActionBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void copyPlainText(runtime.draftState.text, doc).then((ok) => {
        if (!ok || !copyActionBtn.isConnected) return;
        copyActionBtn.replaceChildren(createIcon(doc, "check", 13));
        copyActionBtn.classList.add("zmm-copied");
        setTimeout(() => {
          if (!copyActionBtn.isConnected) return;
          copyActionBtn.replaceChildren(createIcon(doc, "copy", 13));
          copyActionBtn.classList.remove("zmm-copied");
        }, 1400);
      });
    });

    // Preview interactions (do not accidentally enter edit mode on interactive targets or text selection)
    preview.addEventListener("click", (event) => {
      const target = event.target as Element;
      const link = target.closest<HTMLAnchorElement>("a[href]");
      if (link && preview.contains(link)) {
        event.preventDefault();
        event.stopPropagation();
        this.openExternalLink(link.href);
        return;
      }
      if (target.closest(
        "button, input, label, pre, img, .zmm-code-block, .zmm-image-figure, .zmm-task-checkbox, .zmm-image-retry",
      )) {
        return;
      }
      if (this.hasSelectionWithin(runtime)) return;
      if (runtime.inlinePreviewMode) {
        this.toggleInlinePreview(runtime);
        return;
      }
      if (runtime.draftState.status !== "readonly") this.openEditor(runtime);
    });
    preview.addEventListener("pointerdown", (event) => {
      if ((event.target as Element).closest("a, button, input, img, .zmm-code-copy")) return;
      runtime.pointerSelecting = true;
      this.changePreviewState(runtime);
    });
    preview.addEventListener("keydown", (event) => {
      if (event.target !== preview || !["Enter", " "].includes(event.key)) return;
      event.preventDefault();
      if (runtime.draftState.status !== "readonly") this.openEditor(runtime);
    });

    // File input handler
    fileInput.addEventListener("change", () => {
      runtime.suppressBlurClose = false;
      const file = fileInput.files?.[0];
      fileInput.value = "";
      if (file) void this.handleCardImageImport(runtime, file);
      if (runtime.card.classList.contains("zmm-editing")) {
        runtime.editor.focus();
      }
    });

    // Editor events
    editor.addEventListener("focus", () => {
      this.setActive(runtime.annotation.key);
    });
    for (const eventName of [
      "pointerdown",
      "mousedown",
      "click",
      "dblclick",
      "contextmenu",
      "copy",
      "cut",
    ]) {
      editor.addEventListener(eventName, (event) => event.stopPropagation());
    }
    editor.addEventListener("compositionstart", () => {
      runtime.composing = true;
    });
    editor.addEventListener("compositionend", () => {
      runtime.composing = false;
      this.pushInlineInput(runtime, pageIndex);
    });
    editor.addEventListener("paste", (event) => {
      event.stopPropagation();
      if (runtime.draftState.status === "readonly") return;
      const images = extractClipboardImages(event.clipboardData);
      if (images.length > 0) {
        event.preventDefault();
        void this.handleCardImageImports(runtime, images);
      }
    });

    // Drag & drop images onto card / editor
    card.addEventListener("dragover", (event) => {
      if (runtime.draftState.status === "readonly") return;
      if (event.dataTransfer?.types?.includes("Files")) {
        event.preventDefault();
        event.stopPropagation();
        card.classList.add("zmm-drop-active");
      }
    });
    card.addEventListener("dragleave", (event) => {
      if (event.relatedTarget && card.contains(event.relatedTarget as Node)) return;
      card.classList.remove("zmm-drop-active");
    });
    card.addEventListener("drop", (event) => {
      card.classList.remove("zmm-drop-active");
      if (runtime.draftState.status === "readonly") return;
      const images = extractClipboardImages(event.dataTransfer);
      if (images.length > 0) {
        event.preventDefault();
        event.stopPropagation();
        if (!runtime.card.classList.contains("zmm-editing")) {
          this.openEditor(runtime);
        }
        void this.handleCardImageImports(runtime, images);
      }
    });

    editor.addEventListener("input", () => {
      if (runtime.draftState.status === "readonly") return;
      this.resizeEditor(editor);
      runtime.measuredHeight = undefined;
      if (runtime.composing) {
        const mounted = this.mountedPages.get(pageIndex);
        if (mounted) this.layoutPage(mounted);
        return;
      }
      this.pushInlineInput(runtime, pageIndex);
    });

    editor.addEventListener("keydown", (event) => {
      if (event.isComposing || runtime.composing) return;
      const modifier = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey;
      const key = event.key.toLowerCase();
      const formatMarker = key === "b"
        ? "**"
        : key === "i"
          ? "*"
          : undefined;
      if (modifier && ["a", "c", "x", "v", "z", "y"].includes(key)) {
        event.stopPropagation();
      } else if (modifier && formatMarker) {
        event.preventDefault();
        event.stopPropagation();
        this.applyInlineFormat(runtime, formatMarker);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.cancelInlineEdit(runtime, pageIndex);
      } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        event.stopPropagation();
        void this.finishInlineEdit(runtime, pageIndex);
      } else if (handleWritingAssistKeydown(editor, event)) {
        this.resizeEditor(editor);
        this.pushInlineInput(runtime, pageIndex);
      }
    });

    editor.addEventListener("blur", (event) => {
      if (runtime.suppressBlurClose || runtime.inlinePreviewMode) return;
      const related = event.relatedTarget as Node | null;
      if (related && runtime.card.contains(related)) return;
      if (this.splitModal.isOpenFor(runtime.annotation.key)) return;
      if (runtime.draftState.status === "dirty") {
        void runtime.draft.flush();
      }
      this.closeEditor(runtime, pageIndex);
      this.refreshFocusState(runtime);
      this.flushPendingRefresh();
    });

    return runtime;
  }

  private onDraftState(
    runtime: CardRuntime,
    state: DraftSnapshot,
    pageIndex: number,
  ): void {
    const prevStatus = runtime.lastRenderedStatus;
    const prevText = runtime.lastRenderedText;
    runtime.draftState = state;
    runtime.lastRenderedStatus = state.status;

    const readOnly = state.status === "readonly";
    runtime.editor.readOnly = readOnly;
    runtime.editor.setAttribute("aria-readonly", String(readOnly));
    runtime.editActionBtn.hidden = readOnly;

    if (!runtime.composing) {
      if (runtime.editor.value !== state.text && !runtime.staleEditNotice) {
        runtime.editor.value = state.text;
        this.resizeEditor(runtime.editor);
      }
      if (runtime.editor.value === state.text) {
        runtime.displayedRevision = state.revision;
        runtime.staleEditNotice = false;
      }
    }

    if (state.status === "clean" && state.text.trim()) {
      this.forcedKeys.delete(runtime.annotation.key);
    }

    // Update status badge
    if (runtime.statusTimer) clearTimeout(runtime.statusTimer);
    runtime.statusTimer = undefined;
    runtime.state.dataset.error = state.status === "error" || state.status === "conflict" ? "true" : "false";
    runtime.state.dataset.status = state.status;

    switch (state.status) {
      case "clean":
        if (prevStatus === "saving") {
          runtime.state.textContent = "已保存";
          runtime.statusTimer = setTimeout(() => {
            runtime.statusTimer = undefined;
            if (runtime.mounted && runtime.draftState.status === "clean") {
              runtime.state.textContent = "";
              runtime.measuredHeight = undefined;
              this.relayoutRuntime(runtime);
            }
          }, 1200);
        } else if (runtime.state.textContent !== "已取消") {
          runtime.state.textContent = "";
        }
        break;
      case "dirty":
        runtime.state.textContent = "未保存";
        break;
      case "saving":
        runtime.state.textContent = "正在保存…";
        break;
      case "error":
        runtime.state.textContent = state.message || "保存失败";
        break;
      case "conflict":
        runtime.state.textContent = "存在外部修改冲突";
        break;
      case "readonly":
        runtime.state.textContent = "只读";
        break;
    }

    this.renderCardBanners(runtime);

    const textChanged = prevText !== state.text;
    const readOnlyChanged = (prevStatus === "readonly") !== readOnly;
    if (textChanged || readOnlyChanged) {
      runtime.lastRenderedText = state.text;
      this.updatePreview(runtime);
      if (runtime.card.classList.contains("zmm-editing")) {
        this.refreshCardThumbnails(runtime, state.text);
      }
    }

    if (runtime.initializing) return;

    runtime.measuredHeight = undefined;
    const mounted = this.mountedPages.get(pageIndex);
    if (mounted) this.layoutPage(mounted);

    if (prevStatus === "saving" && state.status !== "saving") {
      this.flushPendingRefresh();
    }
  }

  private renderCardBanners(runtime: CardRuntime): void {
    const doc = runtime.card.ownerDocument;
    const state = runtime.draftState;
    runtime.banners.replaceChildren();

    if (runtime.staleEditNotice) {
      const bar = doc.createElement("div");
      bar.className = "zmm-banner zmm-banner-warn";
      const msg = doc.createElement("span");
      msg.textContent = "内容已变更，已保留输入";
      const retry = doc.createElement("button");
      retry.type = "button";
      retry.className = "zmm-banner-btn zmm-banner-btn-primary";
      retry.textContent = "重试";
      retry.addEventListener("mousedown", (event) => event.preventDefault());
      retry.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const latest = runtime.draft.snapshot();
        runtime.displayedRevision = latest.revision;
        runtime.staleEditNotice = false;
        this.pushInlineInput(runtime, runtime.annotation.position.pageIndex);
      });
      bar.append(msg, retry);
      runtime.banners.append(bar);
    }

    if (state.status === "conflict") {
      const box = doc.createElement("div");
      box.className = "zmm-conflict-banner";

      const head = doc.createElement("div");
      head.className = "zmm-conflict-head";
      head.append(createIcon(doc, "warning", 13));
      const title = doc.createElement("strong");
      title.textContent = state.message || "批注已在其他位置修改";
      head.append(title);

      const details = doc.createElement("div");
      details.className = "zmm-conflict-compact";
      for (const [label, content] of [
        ["原版本", state.saved],
        ["本地", state.text],
        ["外部", state.external ?? ""],
      ] as const) {
        const row = doc.createElement("div");
        row.className = "zmm-conflict-row";
        const tag = doc.createElement("span");
        tag.className = "zmm-conflict-label";
        tag.textContent = label;
        const snippet = doc.createElement("span");
        snippet.className = "zmm-conflict-text";
        snippet.textContent = content || "（空）";
        row.append(tag, snippet);
        details.append(row);
      }

      const btns = doc.createElement("div");
      btns.className = "zmm-conflict-actions";
      const keepLocal = doc.createElement("button");
      keepLocal.type = "button";
      keepLocal.className = "zmm-banner-btn zmm-banner-btn-primary";
      keepLocal.textContent = "保留本地";
      keepLocal.addEventListener("mousedown", (event) => event.preventDefault());
      keepLocal.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        runtime.draft.resolveConflict("local");
      });

      const useExternal = doc.createElement("button");
      useExternal.type = "button";
      useExternal.className = "zmm-banner-btn";
      useExternal.textContent = "采用外部";
      useExternal.addEventListener("mousedown", (event) => event.preventDefault());
      useExternal.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        runtime.draft.resolveConflict("external");
      });

      btns.append(keepLocal, useExternal);
      box.append(head, details, btns);
      runtime.banners.append(box);
    } else if (state.status === "error") {
      const bar = doc.createElement("div");
      bar.className = "zmm-banner zmm-banner-error";
      const msg = doc.createElement("span");
      msg.textContent = state.message || "保存失败";
      const actionsWrap = doc.createElement("span");
      actionsWrap.className = "zmm-banner-actions";
      const retry = doc.createElement("button");
      retry.type = "button";
      retry.className = "zmm-banner-btn zmm-banner-btn-primary";
      retry.textContent = "重试";
      retry.addEventListener("mousedown", (event) => event.preventDefault());
      retry.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        void runtime.draft.flush();
      });
      const copyBtn = doc.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "zmm-banner-btn";
      copyBtn.textContent = "复制";
      copyBtn.addEventListener("mousedown", (event) => event.preventDefault());
      copyBtn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        void copyPlainText(state.text, doc);
      });
      actionsWrap.append(retry, copyBtn);
      bar.append(msg, actionsWrap);
      runtime.banners.append(bar);
    }

    if (runtime.pendingInsertKey) {
      const key = runtime.pendingInsertKey;
      const bar = doc.createElement("div");
      bar.className = "zmm-banner zmm-banner-info";
      const msg = doc.createElement("span");
      msg.textContent = "图片已导入，文本已变动";
      const insertBtn = doc.createElement("button");
      insertBtn.type = "button";
      insertBtn.className = "zmm-banner-btn zmm-banner-btn-primary";
      insertBtn.textContent = "插入到当前光标";
      insertBtn.addEventListener("mousedown", (event) => event.preventDefault());
      insertBtn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const snap = runtime.draft.snapshot();
        const from = runtime.editor.selectionStart ?? snap.text.length;
        const to = runtime.editor.selectionEnd ?? from;
        if (runtime.draft.insertImage(key, from, to, snap.revision)) {
          runtime.pendingInsertKey = undefined;
          this.renderCardBanners(runtime);
          runtime.measuredHeight = undefined;
          this.relayoutRuntime(runtime);
        }
      });
      const dismissBtn = doc.createElement("button");
      dismissBtn.type = "button";
      dismissBtn.className = "zmm-banner-btn";
      dismissBtn.textContent = "忽略";
      dismissBtn.addEventListener("mousedown", (event) => event.preventDefault());
      dismissBtn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        runtime.pendingInsertKey = undefined;
        this.renderCardBanners(runtime);
        runtime.measuredHeight = undefined;
        this.relayoutRuntime(runtime);
      });
      bar.append(msg, insertBtn, dismissBtn);
      runtime.banners.append(bar);
    }

    if (runtime.imageNotice) {
      const bar = doc.createElement("div");
      bar.className = `zmm-banner ${runtime.imageNotice.error ? "zmm-banner-error" : "zmm-banner-info"}`;
      const msg = doc.createElement("span");
      msg.textContent = runtime.imageNotice.text;
      bar.append(msg);
      if (runtime.imageNotice.error) {
        const closeBtn = doc.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "zmm-banner-btn";
        closeBtn.textContent = "关闭";
        closeBtn.addEventListener("mousedown", (event) => event.preventDefault());
        closeBtn.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          runtime.imageNotice = undefined;
          this.renderCardBanners(runtime);
          runtime.measuredHeight = undefined;
          this.relayoutRuntime(runtime);
        });
        bar.append(closeBtn);
      }
      runtime.banners.append(bar);
    }

    runtime.banners.hidden = runtime.banners.childElementCount === 0;
  }

  private pushInlineInput(runtime: CardRuntime, pageIndex: number): void {
    const ok = runtime.draft.edit(runtime.editor.value, runtime.displayedRevision);
    if (!ok) {
      runtime.staleEditNotice = true;
      this.renderCardBanners(runtime);
    } else if (runtime.staleEditNotice) {
      runtime.staleEditNotice = false;
      this.renderCardBanners(runtime);
    }
    const mounted = this.mountedPages.get(pageIndex);
    if (mounted) this.layoutPage(mounted);
  }

  private applyInlineFormat(runtime: CardRuntime, marker: string): void {
    if (runtime.draftState.status === "readonly") return;
    if (runtime.inlinePreviewMode) this.toggleInlinePreview(runtime);
    wrapMarkdownSelection(runtime.editor, marker);
    this.resizeEditor(runtime.editor);
    this.pushInlineInput(runtime, runtime.annotation.position.pageIndex);
    runtime.editor.focus();
  }

  private applyInlineBlockMath(runtime: CardRuntime): void {
    if (runtime.draftState.status === "readonly") return;
    if (runtime.inlinePreviewMode) this.toggleInlinePreview(runtime);
    insertBlockFormula(runtime.editor);
    this.resizeEditor(runtime.editor);
    this.pushInlineInput(runtime, runtime.annotation.position.pageIndex);
    runtime.editor.focus();
  }

  private triggerFilePicker(runtime: CardRuntime): void {
    if (runtime.draftState.status === "readonly") return;
    runtime.suppressBlurClose = true;
    runtime.fileInput.click();
    const view = runtime.card.ownerDocument.defaultView;
    const reset = () => {
      view?.removeEventListener("focus", reset);
      setTimeout(() => { runtime.suppressBlurClose = false; }, 120);
    };
    view?.addEventListener("focus", reset);
  }

  private toggleInlinePreview(runtime: CardRuntime): void {
    if (!runtime.card.classList.contains("zmm-editing")) return;
    runtime.inlinePreviewMode = !runtime.inlinePreviewMode;
    runtime.inlinePreviewToggle.classList.toggle("zmm-active", runtime.inlinePreviewMode);
    runtime.inlinePreviewToggle.setAttribute("aria-pressed", String(runtime.inlinePreviewMode));
    runtime.editorWrap.classList.toggle("zmm-editor-hidden", runtime.inlinePreviewMode);
    runtime.editor.classList.toggle("zmm-editor-hidden", runtime.inlinePreviewMode);
    runtime.preview.classList.toggle("zmm-preview-hidden", !runtime.inlinePreviewMode);
    if (runtime.inlinePreviewMode) {
      this.updatePreview(runtime);
    } else {
      this.resizeEditor(runtime.editor);
      runtime.editor.focus();
    }
    runtime.measuredHeight = undefined;
    this.relayoutRuntime(runtime);
  }

  private async handleCardImageImports(runtime: CardRuntime, blobs: readonly Blob[]): Promise<void> {
    for (const blob of blobs) {
      if (this.destroyed || !runtime.mounted) return;
      await this.handleCardImageImport(runtime, blob);
    }
  }

  private async handleCardImageImport(runtime: CardRuntime, blob: Blob): Promise<void> {
    if (runtime.draftState.status === "readonly") return;
    const draft = runtime.draft;
    const revision = runtime.displayedRevision;
    const from = runtime.editor.selectionStart ?? runtime.editor.value.length;
    const to = runtime.editor.selectionEnd ?? from;
    const opId = ++runtime.imageOpSeq;

    runtime.imageNotice = { text: "正在导入图片…" };
    this.renderCardBanners(runtime);
    runtime.measuredHeight = undefined;
    this.relayoutRuntime(runtime);

    try {
      const { key } = await this.store.images.importImage(runtime.annotation.itemID, blob);
      if (this.destroyed || !runtime.mounted || runtime.imageOpSeq !== opId) return;
      runtime.imageNotice = undefined;
      const inserted = draft.insertImage(key, from, to, revision);
      if (!inserted) {
        runtime.pendingInsertKey = key;
      }
      this.renderCardBanners(runtime);
      runtime.measuredHeight = undefined;
      this.relayoutRuntime(runtime);
    } catch (error) {
      if (this.destroyed || !runtime.mounted || runtime.imageOpSeq !== opId) return;
      runtime.imageNotice = { text: formatImageError(error), error: true };
      this.renderCardBanners(runtime);
      runtime.measuredHeight = undefined;
      this.relayoutRuntime(runtime);
    }
  }

  private async finishInlineEdit(runtime: CardRuntime, pageIndex: number): Promise<void> {
    const saved = await runtime.draft.flush();
    if (!saved || !runtime.mounted) return;
    runtime.suppressBlurClose = true;
    this.closeEditor(runtime, pageIndex);
    runtime.editor.blur();
    runtime.suppressBlurClose = false;
    this.refreshFocusState(runtime);
    this.flushPendingRefresh();
  }

  private cancelInlineEdit(runtime: CardRuntime, pageIndex: number): void {
    const cancelled = runtime.draft.cancel();
    if (!cancelled) {
      runtime.state.textContent = runtime.draftState.status === "saving"
        ? "正在保存，暂无法取消"
        : runtime.draftState.status === "conflict"
          ? "请先解决外部冲突"
          : runtime.state.textContent;
      return;
    }
    runtime.staleEditNotice = false;
    runtime.pendingInsertKey = undefined;
    runtime.imageNotice = undefined;
    runtime.imageOpSeq++;
    this.renderCardBanners(runtime);
    runtime.state.dataset.error = "false";
    runtime.state.textContent = "已取消";
    if (runtime.statusTimer) clearTimeout(runtime.statusTimer);
    runtime.statusTimer = setTimeout(() => {
      runtime.statusTimer = undefined;
      if (runtime.mounted && runtime.draftState.status === "clean") {
        runtime.state.textContent = "";
        runtime.measuredHeight = undefined;
        this.relayoutRuntime(runtime);
      }
    }, 1200);
    runtime.suppressBlurClose = true;
    this.closeEditor(runtime, pageIndex);
    runtime.editor.blur();
    runtime.suppressBlurClose = false;
    this.refreshFocusState(runtime);
    this.flushPendingRefresh();
  }

  private openSplitEditor(runtime: CardRuntime): void {
    const doc = runtime.card.ownerDocument;
    const wasInlineEditing = runtime.card.classList.contains("zmm-editing");
    const selection = {
      start: runtime.editor.selectionStart ?? runtime.editor.value.length,
      end: runtime.editor.selectionEnd ?? runtime.editor.value.length,
    };
    const scrollTop = runtime.editor.scrollTop;

    if (wasInlineEditing) {
      runtime.suppressBlurClose = true;
      this.closeEditor(runtime, runtime.annotation.position.pageIndex);
      runtime.editor.blur();
      runtime.suppressBlurClose = false;
    }

    this.setActive(runtime.annotation.key);
    this.splitModal.open({
      doc,
      annotation: runtime.annotation,
      draft: runtime.draft,
      preferences: this.renderingPreferences,
      resolveImage: (key) => this.store.images.resolve(this.attachmentID, key),
      importImage: (annotationID, blob) => this.store.images.importImage(annotationID, blob),
      onOpenLightbox: (src, alt) => this.lightbox.open(doc, src, alt),
      onOpenExternalLink: (url) => this.openExternalLink(url),
      initialSelection: selection,
      initialScrollTop: scrollTop,
      onClose: (nextSelection) => {
        if (!runtime.mounted) return;
        const len = runtime.editor.value.length;
        const start = Math.max(0, Math.min(len, nextSelection.start));
        const end = Math.max(start, Math.min(len, nextSelection.end));
        runtime.editor.setSelectionRange(start, end);
        runtime.measuredHeight = undefined;
        this.relayoutRuntime(runtime);
        this.flushPendingRefresh();
      },
    });
  }

  private layoutPage(mounted: MountedPage): void {
    this.positionOverlay(mounted);
    const { width, height } = this.pageDimensions(mounted.handle);
    const previousPositions = new Map(
      [...mounted.positions].map(([id, position]) => [id, position.y] as const),
    );
    mounted.positions.clear();

    for (const side of ["left", "right"] as const) {
      const column = mounted.columns[side];
      const sideRuntimes = mounted.runtimes.filter(
        (runtime) =>
          runtime.anchor.side === side &&
          !runtime.card.classList.contains("zmm-filtered"),
      );
      const stateKey = this.marginStateKey(mounted.handle.pageIndex, side);
      const editing = sideRuntimes.some((runtime) =>
        runtime.card.classList.contains("zmm-editing"),
      );
      const requestedExpanded = this.expandedMargins.has(stateKey);
      for (const runtime of sideRuntimes) {
        this.measurePreviewOverflow(runtime);
        this.syncPreviewDOM(runtime);
      }
      const activePreview = sideRuntimes.find(
        (runtime) => runtime.previewExpanded && runtime.annotation.key === this.hoveredKey,
      ) ?? sideRuntimes.find((runtime) => runtime.previewExpanded && runtime.focusWithin)
        ?? sideRuntimes.find((runtime) => runtime.previewExpanded && runtime.pinnedExpanded)
        ?? sideRuntimes.find((runtime) => runtime.previewExpanded);
      const stableAnchor = activePreview && previousPositions.has(activePreview.annotation.key)
        ? {
            id: activePreview.annotation.key,
            top: previousPositions.get(activePreview.annotation.key)!,
            previousPositions,
          }
        : undefined;
      const runtimeByID = new Map(
        sideRuntimes.map((runtime) => [runtime.annotation.key, runtime] as const),
      );
      const result = layoutCollapsibleMargin(
        sideRuntimes.map((runtime) => ({
          id: runtime.annotation.key,
          anchorY: runtime.anchor.y,
          height: this.measureRuntimeHeight(runtime, mounted),
        })),
        {
          pageHeight: height,
          padding: LAYOUT_PADDING,
          gap: CARD_GAP,
          summaryHeight: SUMMARY_HEIGHT,
          expandedTopPadding: EXPANDED_TOP_PADDING,
          expanded: requestedExpanded || editing,
          stableAnchor,
        },
      );
      const transientPreviewExpansion = Boolean(activePreview) && !requestedExpanded && !editing;
      const expanded = result.overflow && (requestedExpanded || editing || Boolean(activePreview));
      if (!result.overflow) this.expandedMargins.delete(stateKey);
      if (!expanded) column.scrollport.scrollTop = 0;

      column.root.classList.toggle("zmm-margin-expanded", expanded);
      column.root.classList.toggle("zmm-margin-overflow", result.overflow);
      column.toggle.hidden = !result.overflow || transientPreviewExpansion;
      column.toggle.setAttribute("aria-expanded", String(expanded));
      const toggleText = expanded
        ? "收起评论"
        : `还有 ${result.hiddenIDs.length} 条 · 展开`;
      if (column.toggle.textContent !== toggleText) {
        column.toggle.textContent = toggleText;
      }
      const toggleTop = `${expanded ? LAYOUT_PADDING : result.summaryY ?? 0}px`;
      if (column.toggle.style.top !== toggleTop) column.toggle.style.top = toggleTop;
      const contentHeight = `${result.contentHeight}px`;
      if (column.content.style.height !== contentHeight) {
        column.content.style.height = contentHeight;
      }

      const visibleIDs = new Set(result.positions.map((position) => position.id));
      for (const runtime of sideRuntimes) {
        runtime.card.classList.toggle(
          "zmm-overflow-hidden",
          !visibleIDs.has(runtime.annotation.key),
        );
      }
      for (const position of result.positions) {
        mounted.positions.set(position.id, position);
        const runtime = runtimeByID.get(position.id);
        if (runtime) {
          const top = `${position.y}px`;
          if (runtime.card.style.top !== top) runtime.card.style.top = top;
        }
      }
    }

    const marginExtent = this.marginExtent;
    mounted.lines.style.left = `-${marginExtent}px`;
    mounted.lines.setAttribute("width", String(width + marginExtent * 2));
    mounted.lines.setAttribute("height", String(Math.max(1, height)));
    mounted.lines.setAttribute(
      "viewBox",
      `${-marginExtent} 0 ${width + marginExtent * 2} ${Math.max(1, height)}`,
    );
    this.redrawLeaderLines(mounted);
  }

  private redrawLeaderLines(mounted: MountedPage): void {
    const { width, height } = this.pageDimensions(mounted.handle);
    mounted.lines.replaceChildren();
    for (const runtime of mounted.runtimes) {
      const position = mounted.positions.get(runtime.annotation.key);
      if (!position) continue;
      const column = mounted.columns[runtime.anchor.side];
      const expanded = column.root.classList.contains("zmm-margin-expanded");
      const cardY = position.y - (expanded ? column.scrollport.scrollTop : 0);
      const lineEndY = cardY + Math.min(24, position.height / 2);
      if (expanded && (lineEndY < 0 || lineEndY > height)) continue;
      this.drawLeaderLine(mounted.lines, runtime, cardY, position.height, width);
    }
  }

  private scheduleVisibilityUpdate(): void {
    if (this.destroyed || !this.enabled || !this.adapterReady) return;
    if (this.visibilityTimer) clearTimeout(this.visibilityTimer);
    this.cancelVisibilityFrame?.();
    this.cancelVisibilityFrame = undefined;
    this.pendingVisibilityPages = [];
    this.visibilityTimer = setTimeout(() => {
      this.visibilityTimer = undefined;
      if (this.destroyed || !this.enabled || !this.adapterReady) return;
      this.nativeVisibleIDs = this.adapter.visibleAnnotationIDs();
      const currentPageIndex = this.adapter.currentPageIndex();
      this.pendingVisibilityPages = [...this.mountedPages.values()].sort(
        (left, right) =>
          Math.abs(left.handle.pageIndex - currentPageIndex) -
          Math.abs(right.handle.pageIndex - currentPageIndex),
      );
      this.processNextVisibilityPage(true);
    }, FILTER_UI_SETTLE_MS);
  }

  private processNextVisibilityPage(prioritizeCurrentPage = false): void {
    if (this.cancelVisibilityFrame || !this.pendingVisibilityPages.length) return;
    const schedule = prioritizeCurrentPage
      ? this.adapter.scheduleAnimationFrame.bind(this.adapter)
      : this.adapter.scheduleIdleCallback.bind(this.adapter);
    this.cancelVisibilityFrame = schedule(() => {
      this.cancelVisibilityFrame = undefined;
      const mounted = this.pendingVisibilityPages.shift();
      if (
        mounted &&
        this.mountedPages.get(mounted.handle.pageIndex) === mounted
      ) {
        this.applyNativeVisibility(mounted);
      }
      if (this.pendingVisibilityPages.length) this.processNextVisibilityPage(false);
    });
  }

  private applyNativeVisibility(mounted: MountedPage): void {
    let changed = false;
    for (const runtime of mounted.runtimes) {
      const filtered = !this.isNativeAnnotationVisible(runtime.annotation.key);
      if (runtime.card.classList.contains("zmm-filtered") === filtered) continue;
      runtime.card.classList.toggle("zmm-filtered", filtered);
      changed = true;
    }
    if (changed) this.layoutPage(mounted);
  }

  private isNativeAnnotationVisible(key: string): boolean {
    return this.nativeVisibleIDs === undefined || this.nativeVisibleIDs.has(key);
  }

  private drawLeaderLine(
    svg: SVGSVGElement,
    runtime: CardRuntime,
    cardY: number,
    cardHeight: number,
    pageWidth: number,
  ): void {
    const doc = svg.ownerDocument;
    const path = doc.createElementNS(SVG_NS, "path");
    const dot = doc.createElementNS(SVG_NS, "circle");
    const startX = runtime.anchor.x;
    const startY = runtime.anchor.y;
    const endY = cardY + Math.min(24, cardHeight / 2);
    const isLeft = runtime.anchor.side === "left";
    const endX = isLeft ? -CARD_GAP_FROM_PAGE : pageWidth + CARD_GAP_FROM_PAGE;
    const dx = endX - startX;
    const ctrlOffset = Math.max(18, Math.min(72, Math.abs(dx) * 0.48));
    const c1x = isLeft ? startX - ctrlOffset : startX + ctrlOffset;
    const c2x = isLeft ? endX + ctrlOffset * 0.65 : endX - ctrlOffset * 0.65;

    path.classList.add("zmm-line");
    path.dataset.annotationKey = runtime.annotation.key;
    path.classList.toggle("zmm-hovered", this.hoveredKey === runtime.annotation.key);
    path.setAttribute(
      "d",
      `M ${roundCoord(startX)},${roundCoord(startY)} C ${roundCoord(c1x)},${roundCoord(startY)} ${roundCoord(c2x)},${roundCoord(endY)} ${roundCoord(endX)},${roundCoord(endY)}`,
    );
    path.setAttribute("stroke", runtime.annotation.color);

    dot.classList.add("zmm-line-dot");
    dot.dataset.annotationKey = runtime.annotation.key;
    dot.classList.toggle("zmm-hovered", this.hoveredKey === runtime.annotation.key);
    dot.setAttribute("cx", String(roundCoord(startX)));
    dot.setAttribute("cy", String(roundCoord(startY)));
    dot.setAttribute("r", "2.5");
    dot.setAttribute("fill", runtime.annotation.color);
    svg.append(path, dot);
  }

  private openEditor(runtime: CardRuntime, selectAll = false): void {
    if (runtime.draftState.status === "readonly") return;
    runtime.inlinePreviewMode = false;
    runtime.inlinePreviewToggle.classList.remove("zmm-active");
    runtime.inlinePreviewToggle.setAttribute("aria-pressed", "false");
    runtime.card.classList.add("zmm-editing");
    runtime.inlineToolbar.classList.remove("zmm-editor-hidden");
    runtime.preview.classList.add("zmm-preview-hidden");
    runtime.editorWrap.classList.remove("zmm-editor-hidden");
    runtime.editor.classList.remove("zmm-editor-hidden");
    this.resizeEditor(runtime.editor);
    this.refreshCardThumbnails(runtime, runtime.draftState.text);
    const mounted = this.mountedPages.get(runtime.annotation.position.pageIndex);
    if (mounted) this.layoutPage(mounted);
    runtime.editor.focus();
    if (selectAll) runtime.editor.select();
  }

  private closeEditor(runtime: CardRuntime, pageIndex: number): void {
    runtime.inlinePreviewMode = false;
    runtime.inlinePreviewToggle.classList.remove("zmm-active");
    runtime.inlinePreviewToggle.setAttribute("aria-pressed", "false");
    runtime.card.classList.remove("zmm-editing");
    runtime.inlineToolbar.classList.add("zmm-editor-hidden");
    runtime.editorWrap.classList.add("zmm-editor-hidden");
    runtime.editor.classList.add("zmm-editor-hidden");
    runtime.preview.classList.remove("zmm-preview-hidden");
    this.measurePreviewOverflow(runtime);
    this.syncPreviewDOM(runtime);
    const mounted = this.mountedPages.get(pageIndex);
    if (mounted) this.layoutPage(mounted);
  }

  private updatePreview(runtime: CardRuntime): void {
    const doc = runtime.preview.ownerDocument;
    const state = runtime.draftState;
    const value = state.text;
    const generation = ++runtime.renderGeneration;
    this.revokeRuntimeUrls(doc, runtime.objectURLs);
    runtime.previewMeasurementDirty = true;

    if (value) {
      try {
        const rendered: Preview = renderPreview(value, doc, this.renderingPreferences);
        runtime.preview.innerHTML = rendered.html;
        renderPreviewCodeEnhancements(runtime.preview, doc);
        this.hydrateTasks(runtime, rendered, state.revision);
        this.hydrateImages(runtime, rendered, generation);
      } catch (error) {
        runtime.preview.textContent = value;
        (Zotero as any).logError?.(error);
      }
    } else {
      runtime.preview.textContent = runtime.editor.placeholder;
    }

    runtime.preview.classList.toggle("zmm-empty-preview", !value);
    runtime.preview.classList.toggle("zmm-preview-expanded", runtime.previewExpanded);
    runtime.card.classList.toggle(
      "zmm-compact-headings",
      this.renderingPreferences.compactHeadings,
    );
    this.applyRenderingPreferences(runtime);
    this.measurePreviewOverflow(runtime);
    this.syncPreviewDOM(runtime);
  }

  private hydrateTasks(
    runtime: CardRuntime,
    rendered: Preview,
    revision: number,
  ): void {
    const doc = runtime.preview.ownerDocument;
    const slots = queryElements(runtime.preview, ".zmm-task-slot");
    const readOnly = runtime.draftState.status === "readonly";
    slots.forEach((slot, index) => {
      const task = rendered.tasks[index];
      if (!task) return;
      const checkbox = doc.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "zmm-task-checkbox";
      checkbox.checked = task.checked;
      checkbox.disabled = readOnly;
      checkbox.setAttribute("aria-label", task.checked ? "已完成任务" : "未完成任务");
      const li = slot.closest("li");
      li?.classList.add("zmm-task-item");
      li?.classList.toggle("zmm-task-checked", task.checked);
      checkbox.addEventListener("pointerdown", (event) => event.stopPropagation());
      checkbox.addEventListener("click", (event) => event.stopPropagation());
      checkbox.addEventListener("change", (event) => {
        event.stopPropagation();
        const ok = runtime.draft.toggleTask(task, revision);
        if (!ok && runtime.mounted) {
          this.updatePreview(runtime);
        }
      });
      slot.replaceWith(checkbox);
    });
  }

  private hydrateImages(
    runtime: CardRuntime,
    rendered: Preview,
    generation: number,
  ): void {
    const doc = runtime.preview.ownerDocument;
    const pageIndex = runtime.annotation.position.pageIndex;

    // Enhance remote images (when allowRemoteImages is enabled)
    for (const remoteImg of queryElements<HTMLImageElement>(runtime.preview, "img[src]")) {
      remoteImg.classList.add("zmm-preview-image");
      const onSettled = () => {
        if (!runtime.mounted || runtime.renderGeneration !== generation) return;
        this.scheduleImageRelayout(pageIndex);
      };
      remoteImg.addEventListener("load", onSettled);
      remoteImg.addEventListener("error", onSettled);
      remoteImg.addEventListener("pointerdown", (event) => event.stopPropagation());
      remoteImg.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.lightbox.open(doc, remoteImg.src, remoteImg.alt);
      });
    }

    // Hydrate zmm-att image slots in DOM order
    const slots = queryElements(runtime.preview, ".zmm-image-slot");
    slots.forEach((slot, index) => {
      const meta = rendered.images[index];
      if (!meta) return;

      const figure = doc.createElement("figure");
      figure.className = "zmm-image-figure zmm-image-loading";
      figure.dataset.imageKey = meta.key;

      const skeleton = doc.createElement("div");
      skeleton.className = "zmm-image-skeleton";
      skeleton.textContent = `加载图片：${meta.alt || "图片"}…`;
      figure.append(skeleton);
      slot.replaceWith(figure);

      const load = async () => {
        figure.className = "zmm-image-figure zmm-image-loading";
        figure.replaceChildren(skeleton);
        try {
          const blob = await this.store.images.resolve(this.attachmentID, meta.key);
          if (this.destroyed || !runtime.mounted || runtime.renderGeneration !== generation) {
            return;
          }
          const url = await createObjectUrlForDoc(doc, blob);
          if (this.destroyed || !runtime.mounted || runtime.renderGeneration !== generation) {
            revokeObjectUrlForDoc(doc, url);
            return;
          }
          runtime.objectURLs.push(url);
          const img = doc.createElement("img");
          img.className = "zmm-preview-image";
          img.src = url;
          img.alt = meta.alt || "图片";
          const onSettled = () => {
            if (this.destroyed || !runtime.mounted || runtime.renderGeneration !== generation) return;
            this.scheduleImageRelayout(pageIndex);
          };
          img.addEventListener("load", onSettled);
          img.addEventListener("error", onSettled);
          img.addEventListener("pointerdown", (event) => event.stopPropagation());
          img.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.lightbox.open(doc, url, img.alt);
          });
          figure.className = "zmm-image-figure";
          figure.replaceChildren(img);
          if (meta.alt && meta.alt !== "image" && meta.alt !== "图片") {
            const caption = doc.createElement("figcaption");
            caption.className = "zmm-image-caption";
            caption.textContent = meta.alt;
            figure.append(caption);
          }
          this.scheduleImageRelayout(pageIndex);
        } catch (error) {
          if (this.destroyed || !runtime.mounted || runtime.renderGeneration !== generation) {
            return;
          }
          figure.className = "zmm-image-figure zmm-image-error";
          const msg = doc.createElement("span");
          msg.className = "zmm-image-error-msg";
          msg.textContent = formatImageError(error);
          const retryBtn = doc.createElement("button");
          retryBtn.type = "button";
          retryBtn.className = "zmm-image-retry";
          retryBtn.append(createIcon(doc, "retry", 12));
          const retryLabel = doc.createElement("span");
          retryLabel.textContent = "重试";
          retryBtn.append(retryLabel);
          retryBtn.addEventListener("pointerdown", (event) => event.stopPropagation());
          retryBtn.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            void load();
          });
          figure.replaceChildren(msg, retryBtn);
          this.scheduleImageRelayout(pageIndex);
        }
      };

      void load();
    });
  }

  private refreshCardThumbnails(runtime: CardRuntime, source: string): void {
    const doc = runtime.card.ownerDocument;
    const refs = findImageReferences(source);
    const generation = ++runtime.thumbGeneration;
    this.revokeRuntimeUrls(doc, runtime.thumbObjectURLs);
    runtime.thumbStrip.replaceChildren();

    if (!refs.length) {
      runtime.thumbStrip.hidden = true;
      return;
    }
    runtime.thumbStrip.hidden = false;

    refs.forEach((ref, index) => {
      const chip = doc.createElement("div");
      chip.className = "zmm-thumb-item";

      const previewBtn = doc.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "zmm-thumb-preview";
      previewBtn.title = ref.alt || ref.key;
      const placeholder = doc.createElement("span");
      placeholder.className = "zmm-thumb-placeholder";
      placeholder.append(createIcon(doc, "image", 12));
      previewBtn.append(placeholder);
      previewBtn.addEventListener("mousedown", (event) => event.preventDefault());
      previewBtn.addEventListener("pointerdown", (event) => event.stopPropagation());

      const removeBtn = doc.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "zmm-thumb-remove";
      removeBtn.title = "从批注中移除此图片引用";
      removeBtn.setAttribute("aria-label", "移除图片引用");
      removeBtn.append(createIcon(doc, "close", 10));
      removeBtn.addEventListener("mousedown", (event) => event.preventDefault());
      removeBtn.addEventListener("pointerdown", (event) => event.stopPropagation());
      removeBtn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (runtime.draftState.status === "readonly") return;
        const snap = runtime.draft.snapshot();
        const next = removeImageReferenceAt(snap.text, index);
        if (next !== snap.text) {
          runtime.draft.edit(next, snap.revision);
        }
      });

      chip.append(previewBtn);
      if (runtime.draftState.status !== "readonly") chip.append(removeBtn);
      runtime.thumbStrip.append(chip);

      void this.store.images.resolve(this.attachmentID, ref.key).then(async (blob) => {
        if (this.destroyed || !runtime.mounted || runtime.thumbGeneration !== generation) return;
        const url = await createObjectUrlForDoc(doc, blob);
        if (this.destroyed || !runtime.mounted || runtime.thumbGeneration !== generation) {
          revokeObjectUrlForDoc(doc, url);
          return;
        }
        runtime.thumbObjectURLs.push(url);
        const img = doc.createElement("img");
        img.src = url;
        img.alt = ref.alt || "缩略图";
        previewBtn.replaceChildren(img);
        previewBtn.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.lightbox.open(doc, url, ref.alt || "图片");
        });
      }).catch(() => {
        // Keep placeholder icon when offline/missing
      });
    });
  }

  private measurePreviewOverflow(runtime: CardRuntime): void {
    const preview = runtime.preview;
    if (!runtime.previewMeasurementDirty || preview.classList.contains("zmm-preview-hidden")) return;
    preview.classList.add("zmm-measuring-collapsed");
    const clientHeight = preview.clientHeight;
    const scrollHeight = preview.scrollHeight;
    preview.classList.remove("zmm-measuring-collapsed");
    if (!clientHeight && !scrollHeight) return;
    runtime.previewMeasurementDirty = false;
    const wasTruncated = runtime.truncated;
    runtime.truncated = scrollHeight > clientHeight + 2;
    if (wasTruncated !== runtime.truncated) runtime.measuredHeight = undefined;
    if (!runtime.truncated) {
      runtime.pinnedExpanded = false;
      runtime.hoverExpanded = false;
    }
    preview.classList.toggle("zmm-preview-truncated", runtime.truncated);
  }

  private syncPreviewDOM(runtime: CardRuntime): void {
    const expanded = runtime.truncated && (
      runtime.hoverExpanded
      || runtime.pinnedExpanded
      || runtime.focusWithin
      || runtime.selectionWithin
      || runtime.pointerSelecting
      || runtime.inlinePreviewMode
    );
    runtime.previewExpanded = expanded;
    runtime.preview.classList.toggle("zmm-preview-expanded", expanded);
    runtime.preview.setAttribute("aria-expanded", String(expanded));
    runtime.expandButton.hidden = !runtime.truncated;
    const pinLabel = runtime.pinnedExpanded ? "取消固定展开" : "固定展开";
    runtime.expandButton.title = pinLabel;
    runtime.expandButton.setAttribute("aria-label", pinLabel);
    runtime.expandButton.setAttribute("aria-pressed", String(runtime.pinnedExpanded));
    runtime.expandButton.classList.toggle("zmm-active", runtime.pinnedExpanded);
    runtime.card.classList.toggle("zmm-preview-open", expanded);
    runtime.card.classList.toggle("zmm-preview-pinned", runtime.pinnedExpanded);
  }

  private enterPreview(runtime: CardRuntime): void {
    runtime.pointerInside = true;
    if (runtime.collapseTimer) clearTimeout(runtime.collapseTimer);
    runtime.collapseTimer = undefined;
    if (runtime.expandTimer) clearTimeout(runtime.expandTimer);
    runtime.expandTimer = setTimeout(() => {
      runtime.expandTimer = undefined;
      if (!runtime.pointerInside || !runtime.truncated || this.destroyed) return;
      runtime.hoverExpanded = true;
      this.changePreviewState(runtime);
    }, HOVER_EXPAND_DELAY_MS);
  }

  private leavePreview(runtime: CardRuntime): void {
    runtime.pointerInside = false;
    if (runtime.expandTimer) clearTimeout(runtime.expandTimer);
    runtime.expandTimer = undefined;
    this.schedulePreviewCollapse(runtime);
  }

  private focusPreview(runtime: CardRuntime): void {
    runtime.focusWithin = true;
    if (runtime.collapseTimer) clearTimeout(runtime.collapseTimer);
    runtime.collapseTimer = undefined;
    if (runtime.truncated) runtime.hoverExpanded = true;
    this.changePreviewState(runtime);
  }

  private refreshFocusState(runtime: CardRuntime): void {
    if (!runtime.mounted) return;
    runtime.focusWithin = runtime.card.ownerDocument.activeElement !== null
      && runtime.card.contains(runtime.card.ownerDocument.activeElement);
    if (runtime.focusWithin) {
      if (runtime.truncated) runtime.hoverExpanded = true;
      this.changePreviewState(runtime);
    } else {
      this.schedulePreviewCollapse(runtime);
    }
  }

  private schedulePreviewCollapse(runtime: CardRuntime): void {
    if (runtime.collapseTimer) clearTimeout(runtime.collapseTimer);
    runtime.collapseTimer = setTimeout(() => {
      runtime.collapseTimer = undefined;
      if (!runtime.mounted || this.destroyed) return;
      runtime.selectionWithin = this.hasSelectionWithin(runtime);
      if (
        runtime.pointerInside
        || runtime.focusWithin
        || runtime.selectionWithin
        || runtime.pointerSelecting
        || runtime.pinnedExpanded
        || runtime.card.classList.contains("zmm-editing")
        || runtime.draftState.status === "saving"
      ) return;
      runtime.hoverExpanded = false;
      this.changePreviewState(runtime);
    }, HOVER_COLLAPSE_DELAY_MS);
  }

  private changePreviewState(runtime: CardRuntime): void {
    const wasExpanded = runtime.previewExpanded;
    this.syncPreviewDOM(runtime);
    if (wasExpanded === runtime.previewExpanded) return;
    runtime.measuredHeight = undefined;
    this.relayoutRuntime(runtime);
  }

  private bindInteractionDocument(doc: Document): void {
    if (this.interactionDocument === doc) return;
    this.unbindInteractionDocument();
    this.interactionDocument = doc;
    doc.addEventListener("pointerup", this.onDocumentPointerUp, true);
    doc.addEventListener("selectionchange", this.onDocumentSelectionChange);
    try {
      doc.fonts?.addEventListener("loadingdone", this.onFontsLoaded);
      void doc.fonts?.ready.then(() => {
        if (this.interactionDocument === doc && !this.destroyed) this.remeasurePreviews();
      });
    } catch {
      // Some sandboxed documents do not expose FontFaceSet listeners cleanly.
    }
    try {
      // Always instantiate MutationObserver from the privileged chrome window (never
      // the content iframe window) so Gecko Xray wrappers never reject chrome callbacks
      // or option dictionaries across compartments.
      const chromeWin = (Zotero as any)?.getMainWindow?.() as
        | (Window & { MutationObserver?: typeof MutationObserver })
        | undefined;
      const ObserverCtor = chromeWin?.MutationObserver ?? globalThis.MutationObserver;
      if (typeof ObserverCtor === "function" && doc.documentElement) {
        const observer = new ObserverCtor(this.onThemeChange);
        observer.observe(doc.documentElement, {
          attributes: true,
          attributeFilter: ["class", "style", "data-color-scheme"],
        });
        if (doc.body) {
          observer.observe(doc.body, {
            attributes: true,
            attributeFilter: ["class", "style", "data-color-scheme"],
          });
        }
        this.themeObserver = observer;
      }
    } catch {
      this.themeObserver = undefined;
    }
    try {
      const chromeWin = (Zotero as any)?.getMainWindow?.() as Window | undefined;
      const mql = chromeWin?.matchMedia?.("(prefers-color-scheme: dark)")
        ?? doc.defaultView?.matchMedia?.("(prefers-color-scheme: dark)");
      if (mql) {
        this.themeMediaQuery = mql;
        mql.addEventListener?.("change", this.onThemeChange);
      }
    } catch {
      this.themeMediaQuery = undefined;
    }
    this.syncDocumentTheme();
  }

  private unbindInteractionDocument(): void {
    this.themeObserver?.disconnect();
    this.themeObserver = undefined;
    this.themeMediaQuery?.removeEventListener?.("change", this.onThemeChange);
    this.themeMediaQuery = undefined;
    this.interactionDocument?.removeEventListener("pointerup", this.onDocumentPointerUp, true);
    this.interactionDocument?.removeEventListener("selectionchange", this.onDocumentSelectionChange);
    this.interactionDocument?.fonts?.removeEventListener("loadingdone", this.onFontsLoaded);
    this.interactionDocument = undefined;
  }

  private syncDocumentTheme(): void {
    if (!this.interactionDocument || !this.overlayRoot) return;
    const theme = detectDocumentTheme(this.interactionDocument);
    this.overlayRoot.setAttribute("data-zmm-theme", theme);
  }

  private remeasurePreviews(): void {
    for (const mounted of this.mountedPages.values()) {
      for (const runtime of mounted.runtimes) {
        this.measurePreviewOverflow(runtime);
        this.syncPreviewDOM(runtime);
        runtime.measuredHeight = undefined;
      }
      this.layoutPage(mounted);
    }
  }

  private finishPointerSelection(): void {
    for (const runtime of this.cardRuntimes()) {
      runtime.pointerSelecting = false;
      this.changePreviewState(runtime);
    }
    this.updateSelectionStates();
  }

  private updateSelectionStates(): void {
    for (const runtime of this.cardRuntimes()) this.refreshSelectionState(runtime);
  }

  private refreshSelectionState(runtime: CardRuntime): void {
    const selected = this.hasSelectionWithin(runtime);
    if (runtime.selectionWithin === selected) return;
    runtime.selectionWithin = selected;
    if (selected) this.changePreviewState(runtime);
    else if (!runtime.pointerInside && !runtime.focusWithin && !runtime.pinnedExpanded) {
      this.schedulePreviewCollapse(runtime);
    }
  }

  private hasSelectionWithin(runtime: CardRuntime): boolean {
    const selection = runtime.card.ownerDocument.getSelection();
    let selected = false;
    if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
      try {
        for (let index = 0; index < selection.rangeCount; index += 1) {
          if (selection.getRangeAt(index).intersectsNode(runtime.preview)) {
            selected = true;
            break;
          }
        }
      } catch {
        selected = false;
      }
    }
    return selected;
  }

  private applyRenderingPreferences(runtime: CardRuntime): void {
    runtime.card.style.setProperty(
      "--zmm-preview-font-size",
      `${13 * this.renderingPreferences.previewFontSize / 100}px`,
    );
    runtime.card.style.setProperty(
      "--zmm-math-font-size",
      `${13 * this.renderingPreferences.previewFontSize * 1.08 * this.renderingPreferences.mathScale / 10_000}px`,
    );
  }

  private openExternalLink(url: string): void {
    try {
      const parsed = new URL(url);
      if (!["http:", "https:", "mailto:"].includes(parsed.protocol)) return;
      const launch = (Zotero as any).launchURL;
      if (typeof launch === "function") {
        launch.call(Zotero, parsed.href);
      } else {
        this.adapter.document().defaultView?.open(parsed.href, "_blank", "noopener,noreferrer");
      }
    } catch (error) {
      (Zotero as any).logError?.(error);
    }
  }

  private measureRuntimeHeight(
    runtime: CardRuntime,
    mounted: MountedPage,
  ): number {
    const mode = [
      mounted.overlay.classList.contains("zmm-low-zoom") ? "low" : "normal",
      runtime.card.classList.contains("zmm-editing") ? "editing" : "preview",
      runtime.inlinePreviewMode ? "inline-preview" : "inline-edit",
      runtime.previewExpanded ? "expanded" : "collapsed",
      runtime.banners.hidden ? "nobanner" : "banner",
      runtime.state.textContent ? "status" : "plain",
    ].join(":");
    if (runtime.measuredHeight === undefined || runtime.heightMode !== mode) {
      runtime.measuredHeight = measureHeight(runtime.card, runtime.draftState.text);
      runtime.heightMode = mode;
    }
    return runtime.measuredHeight;
  }

  private relayoutRuntime(runtime: CardRuntime): void {
    const mounted = this.mountedPages.get(runtime.annotation.position.pageIndex);
    if (mounted) this.layoutPage(mounted);
  }

  private resizeEditor(editor: HTMLTextAreaElement): void {
    editor.style.height = "0px";
    const fallback = Math.min(
      INLINE_EDITOR_MAX_HEIGHT,
      Math.max(48, 24 + editor.value.split("\n").length * 19),
    );
    const height = Math.min(
      INLINE_EDITOR_MAX_HEIGHT,
      Math.max(48, editor.scrollHeight || fallback),
    );
    editor.style.height = `${height}px`;
  }

  private setActive(key: string): void {
    this.activeKey = key;
    this.syncActiveCards();
  }

  private setHovered(key?: string): void {
    if (this.hoveredKey === key) return;
    const previous = this.hoveredKey;
    this.hoveredKey = key;
    if (previous) this.adapter.setAnnotationHover(previous, false);
    if (key) this.adapter.setAnnotationHover(key, true);

    for (const runtime of this.cardRuntimes()) {
      runtime.card.classList.toggle("zmm-hovered", runtime.annotation.key === key);
    }
    const lineElements = Array.from(
      this.adapter.document().querySelectorAll(".zmm-line, .zmm-line-dot"),
    ) as unknown as SVGElement[];
    for (const element of lineElements) {
      element.classList.toggle("zmm-hovered", element.dataset.annotationKey === key);
    }
  }

  private syncActiveCards(): void {
    for (const runtime of this.cardRuntimes()) {
      runtime.card.classList.toggle("zmm-active", runtime.annotation.key === this.activeKey);
    }
  }

  private syncCompactNoteIcons(): void {
    this.adapter.setCompactNoteIcons(
      this.compactNoteIcons,
      this.annotations
        .filter((annotation) => annotation.type === "note")
        .map((annotation) => annotation.key),
    );
  }

  private hasBlockingEditor(): boolean {
    if (this.splitModal.isOpen) return true;
    return this.cardRuntimes().some(
      (runtime) =>
        runtime.draftState.status === "saving"
        || runtime.card.classList.contains("zmm-editing")
        || runtime.editor.ownerDocument.activeElement === runtime.editor,
    );
  }

  private flushPendingRefresh(): void {
    if (this.pendingRefresh && !this.hasBlockingEditor()) void this.refresh(true);
  }

  private cardRuntimes(): CardRuntime[] {
    return [...this.mountedPages.values()].flatMap((page) => page.runtimes);
  }

  private get marginExtent(): number {
    return this.renderingPreferences.cardWidth + CARD_GAP_FROM_PAGE;
  }

  private applyCardGeometry(): void {
    const width = `${this.renderingPreferences.cardWidth}px`;
    const gutter = `${this.renderingPreferences.cardWidth + CARD_GAP_FROM_PAGE + EXTRA_VIEWER_GUTTER}px`;
    try {
      const viewer = this.adapter.viewerElement();
      viewer.style.setProperty("--zmm-card-width", width);
      viewer.style.setProperty("--zmm-gutter-width", gutter);
    } catch {
      // Reader dimensions are applied when its viewer becomes available.
    }
    this.overlayRoot?.style.setProperty("--zmm-card-width", width);
    this.overlayRoot?.style.setProperty("--zmm-gutter-width", gutter);
  }

  private ensureStyles(doc: Document): void {
    if (!doc.getElementById(KATEX_STYLE_ID)) {
      const katexStyles = doc.createElement("style");
      katexStyles.id = KATEX_STYLE_ID;
      katexStyles.textContent = KATEX_CSS;
      doc.head.append(katexStyles);
    }
    if (!doc.getElementById(STYLE_ID)) {
      const style = doc.createElement("style");
      style.id = STYLE_ID;
      style.textContent = PDF_STYLES;
      doc.head.append(style);
    }
  }

  private ensureOverlayRoot(doc: Document, viewer: HTMLElement): void {
    const host = viewer.closest<HTMLElement>("#viewerContainer")
      ?? viewer.parentElement
      ?? viewer;
    if (!this.overlayRoot) {
      this.overlayRoot = doc.createElement("div");
      this.overlayRoot.className = "zmm-overlay-root";
      this.overlayRoot.setAttribute("data-zmm-theme", detectDocumentTheme(doc));
    }
    if (this.overlayRoot.parentElement !== host) host.append(this.overlayRoot);
    this.applyCardGeometry();
  }

  private positionOverlay(mounted: MountedPage): void {
    const root = this.overlayRoot;
    const host = root?.parentElement;
    if (!root || !host) return;
    if (mounted.overlay.parentElement !== root) root.append(mounted.overlay);

    const pageRect = mounted.handle.element.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    const left = pageRect.width || pageRect.height
      ? pageRect.left - hostRect.left + host.scrollLeft - host.clientLeft
      : mounted.handle.element.offsetLeft;
    const top = pageRect.width || pageRect.height
      ? pageRect.top - hostRect.top + host.scrollTop - host.clientTop
      : mounted.handle.element.offsetTop;
    const { width, height } = this.pageDimensions(mounted.handle, pageRect);
    setPixelStyle(mounted.overlay, "left", left);
    setPixelStyle(mounted.overlay, "top", top);
    setPixelStyle(mounted.overlay, "width", width);
    setPixelStyle(mounted.overlay, "height", height);
  }

  private annotationAnchorForHandle(
    annotation: MarginAnnotation,
    handle: PdfPageHandle,
  ): PageAnchor | undefined {
    const anchor = this.compactNoteIcons && annotation.type === "note"
      ? compactNoteAnchor(annotation.position, handle.viewport)
      : annotationAnchor(annotation.position, handle.viewport);
    if (!anchor) return undefined;
    const { width, height } = this.pageDimensions(handle);
    const scaleX = handle.viewport.width > 0 ? width / handle.viewport.width : 1;
    const scaleY = handle.viewport.height > 0 ? height / handle.viewport.height : 1;
    return {
      x: Math.max(0, Math.min(width, anchor.x * scaleX)),
      y: Math.max(0, Math.min(height, anchor.y * scaleY)),
      side: anchor.side,
    };
  }

  private pageDimensions(
    handle: PdfPageHandle,
    rect = handle.element.getBoundingClientRect(),
  ): { width: number; height: number } {
    return {
      width: handle.element.clientWidth || rect.width || handle.viewport.width,
      height: handle.element.clientHeight || rect.height || handle.viewport.height,
    };
  }

  private revokeRuntimeUrls(doc: Document, urls: string[]): void {
    for (const url of urls.splice(0)) {
      revokeObjectUrlForDoc(doc, url);
    }
  }

  private unmountPage(pageIndex: number): void {
    const mounted = this.mountedPages.get(pageIndex);
    if (!mounted) return;
    for (const runtime of mounted.runtimes) {
      runtime.mounted = false;
      runtime.imageOpSeq++;
      runtime.renderGeneration++;
      runtime.thumbGeneration++;
      if (this.splitModal.isOpenFor(runtime.annotation.key)) {
        this.splitModal.close();
      }
      if (runtime.statusTimer) clearTimeout(runtime.statusTimer);
      if (runtime.expandTimer) clearTimeout(runtime.expandTimer);
      if (runtime.collapseTimer) clearTimeout(runtime.collapseTimer);
      const doc = runtime.card.ownerDocument;
      this.revokeRuntimeUrls(doc, runtime.objectURLs);
      this.revokeRuntimeUrls(doc, runtime.thumbObjectURLs);
      runtime.unsubscribe();
      runtime.draft.release();
    }
    mounted.overlay.remove();
    mounted.handle.element.classList.remove("zmm-page");
    this.mountedPages.delete(pageIndex);
  }

  private removeUi(): void {
    this.unbindInteractionDocument();
    this.splitModal.close();
    this.lightbox.close();
    for (const pageIndex of [...this.mountedPages.keys()]) this.unmountPage(pageIndex);
    try {
      const viewer = this.adapter.viewerElement();
      viewer.classList.remove("zmm-viewer");
      viewer.style.removeProperty("--zmm-card-width");
      viewer.style.removeProperty("--zmm-gutter-width");
      this.adapter.document().getElementById(STYLE_ID)?.remove();
      this.adapter.document().getElementById(KATEX_STYLE_ID)?.remove();
    } catch {
      // The reader may already be closed.
    }
    this.overlayRoot?.remove();
    this.overlayRoot = undefined;
  }
}

function typeLabel(type: MarginAnnotation["type"]): string {
  return {
    highlight: "高亮解释",
    underline: "下划线解释",
    note: "独立评论",
    text: "文本批注",
    image: "区域批注",
  }[type];
}

function measureHeight(card: HTMLElement, value: string): number {
  const measured = card.getBoundingClientRect().height || card.scrollHeight;
  if (measured > 0) return measured;
  return Math.min(210, Math.max(70, 54 + value.split("\n").length * 18));
}

function roundCoord(value: number): number {
  return Math.round(value * 10) / 10;
}

function setPixelStyle(
  element: HTMLElement,
  property: "left" | "top" | "width" | "height",
  value: number,
): void {
  const next = `${value}px`;
  if (element.style[property] !== next) element.style[property] = next;
}
