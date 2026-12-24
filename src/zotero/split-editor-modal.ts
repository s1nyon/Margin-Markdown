import type { Draft, DraftSnapshot, Preview } from "../core/contracts";
import type { MarginAnnotation } from "../core/types";
import { renderPreview, type RenderingPreferences } from "../rendering/renderer";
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

export type SplitViewMode = "split" | "edit" | "preview";

export interface SplitEditorOpenParams {
  doc: Document;
  annotation: MarginAnnotation;
  draft: Draft;
  preferences: RenderingPreferences;
  resolveImage: (key: string) => Promise<Blob>;
  importImage: (annotationID: number, blob: Blob) => Promise<{ key: string }>;
  onOpenLightbox: (src: string, alt: string) => void;
  onOpenExternalLink: (url: string) => void;
  initialSelection?: { start: number; end: number };
  initialScrollTop?: number;
  onClose?: (selection: { start: number; end: number }) => void;
}

const PREVIEW_DEBOUNCE_MS = 150;

export class SplitEditorModal {
  private doc?: Document;
  private backdrop?: HTMLElement;
  private dialog?: HTMLElement;
  private editor?: HTMLTextAreaElement;
  private previewEl?: HTMLDivElement;
  private previewPane?: HTMLElement;
  private editPane?: HTMLElement;
  private statusEl?: HTMLElement;
  private bannerArea?: HTMLElement;
  private thumbStrip?: HTMLElement;
  private fileInput?: HTMLInputElement;
  private modeButtons = new Map<SplitViewMode, HTMLButtonElement>();

  private activeAnnotation?: MarginAnnotation;
  private activeDraft?: Draft;
  private unsubscribe?: () => void;
  private draftState?: DraftSnapshot;
  private displayedRevision = 0;
  private preferences?: RenderingPreferences;
  private resolveImage?: (key: string) => Promise<Blob>;
  private importImage?: (annotationID: number, blob: Blob) => Promise<{ key: string }>;
  private onOpenLightbox?: (src: string, alt: string) => void;
  private onOpenExternalLink?: (url: string) => void;
  private onClose?: (selection: { start: number; end: number }) => void;

  private mode: SplitViewMode = "split";
  private composing = false;
  private staleEditNotice = false;
  private pendingInsertKey?: string;
  private imageNotice?: { text: string; error?: boolean };
  private imageOpSeq = 0;
  private renderGeneration = 0;
  private thumbGeneration = 0;
  private previewTimer?: ReturnType<typeof setTimeout>;
  private previewObjectURLs: string[] = [];
  private thumbObjectURLs: string[] = [];
  private syncingScroll = false;

  private readonly onWindowKeyDown = (event: KeyboardEvent) => {
    if (!this.isOpen) return;
    if (event.isComposing || this.composing) return;
    if (event.key === "Escape") {
      // Do not intercept if lightbox is open on top
      if (this.doc?.querySelector(".zmm-lightbox:not([hidden])")) return;
      event.preventDefault();
      event.stopPropagation();
      this.close();
    }
  };

  get isOpen(): boolean {
    return Boolean(this.activeDraft && this.backdrop && !this.backdrop.hidden);
  }

  isOpenFor(annotationKey?: string): boolean {
    if (!this.isOpen) return false;
    return annotationKey ? this.activeAnnotation?.key === annotationKey : true;
  }

  open(params: SplitEditorOpenParams): void {
    this.close();
    this.doc = params.doc;
    this.activeAnnotation = params.annotation;
    this.activeDraft = params.draft;
    this.preferences = { ...params.preferences };
    this.resolveImage = params.resolveImage;
    this.importImage = params.importImage;
    this.onOpenLightbox = params.onOpenLightbox;
    this.onOpenExternalLink = params.onOpenExternalLink;
    this.onClose = params.onClose;
    this.staleEditNotice = false;
    this.pendingInsertKey = undefined;
    this.imageNotice = undefined;
    this.composing = false;

    this.buildDOM(params.doc, params.annotation);

    this.unsubscribe = params.draft.subscribe((state) => {
      this.onDraftState(state);
    });

    if (this.editor && params.initialSelection) {
      const len = this.editor.value.length;
      const start = Math.max(0, Math.min(len, params.initialSelection.start));
      const end = Math.max(start, Math.min(len, params.initialSelection.end));
      this.editor.setSelectionRange(start, end);
    }
    if (this.editor && typeof params.initialScrollTop === "number") {
      this.editor.scrollTop = params.initialScrollTop;
    }

    params.doc.addEventListener("keydown", this.onWindowKeyDown, true);
    if (!params.annotation.readOnly && this.mode !== "preview") {
      this.editor?.focus();
    } else {
      this.dialog?.focus();
    }
  }

  updatePreferences(preferences: RenderingPreferences): void {
    this.preferences = { ...preferences };
    if (!this.isOpen || !this.draftState) return;
    this.applyTypographyVars();
    this.renderLivePreviewNow();
  }

  close(): void {
    if (!this.activeDraft && !this.backdrop) return;
    const selection = this.editor
      ? { start: this.editor.selectionStart ?? 0, end: this.editor.selectionEnd ?? 0 }
      : { start: 0, end: 0 };
    const closeCb = this.onClose;

    this.imageOpSeq++;
    this.renderGeneration++;
    this.thumbGeneration++;
    if (this.previewTimer) clearTimeout(this.previewTimer);
    this.previewTimer = undefined;

    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.revokeUrls(this.previewObjectURLs);
    this.revokeUrls(this.thumbObjectURLs);

    if (this.doc) {
      this.doc.removeEventListener("keydown", this.onWindowKeyDown, true);
    }
    this.backdrop?.remove();
    this.backdrop = undefined;
    this.dialog = undefined;
    this.editor = undefined;
    this.previewEl = undefined;
    this.previewPane = undefined;
    this.editPane = undefined;
    this.statusEl = undefined;
    this.bannerArea = undefined;
    this.thumbStrip = undefined;
    this.fileInput = undefined;
    this.modeButtons.clear();

    this.activeAnnotation = undefined;
    this.activeDraft = undefined;
    this.draftState = undefined;
    this.onClose = undefined;

    closeCb?.(selection);
  }

  destroy(): void {
    this.onClose = undefined;
    this.close();
    this.doc = undefined;
  }

  private buildDOM(doc: Document, annotation: MarginAnnotation): void {
    const backdrop = doc.createElement("div");
    backdrop.className = "zmm-split-backdrop";
    backdrop.setAttribute("data-zmm-theme", detectDocumentTheme(doc));
    backdrop.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      if (event.target === backdrop) this.close();
    });

    const dialog = doc.createElement("section");
    dialog.className = "zmm-split-modal";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", `编辑批注，第 ${annotation.pageLabel} 页`);
    dialog.style.setProperty("--zmm-color", annotation.color);
    dialog.tabIndex = -1;
    dialog.addEventListener("pointerdown", (event) => event.stopPropagation());

    // Header
    const header = doc.createElement("header");
    header.className = "zmm-split-header";

    const meta = doc.createElement("div");
    meta.className = "zmm-split-meta";
    const dot = doc.createElement("span");
    dot.className = "zmm-split-color-dot";
    const title = doc.createElement("span");
    title.className = "zmm-split-title";
    title.textContent = `${annotationTypeLabel(annotation.type)} · 第 ${annotation.pageLabel} 页`;
    const status = doc.createElement("span");
    status.className = "zmm-split-status";
    meta.append(dot, title, status);

    const toolbar = this.buildToolbar(doc, annotation.readOnly);

    const rightControls = doc.createElement("div");
    rightControls.className = "zmm-split-right-controls";

    const modeSwitch = doc.createElement("div");
    modeSwitch.className = "zmm-segmented";
    modeSwitch.setAttribute("role", "tablist");
    for (const [m, label] of [
      ["edit", "编辑"],
      ["split", "分栏"],
      ["preview", "预览"],
    ] as const) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zmm-segmented-btn";
      btn.setAttribute("role", "tab");
      btn.textContent = label;
      btn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.setMode(m);
      });
      this.modeButtons.set(m, btn);
      modeSwitch.append(btn);
    }

    const doneBtn = doc.createElement("button");
    doneBtn.type = "button";
    doneBtn.className = "zmm-split-done-btn";
    doneBtn.title = "完成并返回页边 (Esc 保留草稿 / Cmd+Enter 保存并关闭)";
    doneBtn.append(createIcon(doc, "close", 15));
    doneBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    });

    rightControls.append(modeSwitch, doneBtn);
    header.append(meta, toolbar, rightControls);

    // Banner area (conflict / save error / image import notice)
    const bannerArea = doc.createElement("div");
    bannerArea.className = "zmm-split-banners";
    bannerArea.hidden = true;

    // Body
    const body = doc.createElement("div");
    body.className = "zmm-split-body";

    const editPane = doc.createElement("div");
    editPane.className = "zmm-split-pane zmm-split-edit-pane";

    const editor = doc.createElement("textarea");
    editor.className = "zmm-split-textarea";
    editor.readOnly = annotation.readOnly;
    editor.spellcheck = false;
    editor.dir = "auto";
    editor.placeholder = annotation.type === "note"
      ? "输入 Markdown、LaTeX 公式，或粘贴/拖拽 PNG、JPEG 图片…"
      : "输入划线解释，支持 Markdown、LaTeX 与粘贴图片…";
    editor.setAttribute("aria-label", `批注内容，第 ${annotation.pageLabel} 页`);

    const thumbStrip = doc.createElement("div");
    thumbStrip.className = "zmm-thumb-strip";
    thumbStrip.hidden = true;

    const fileInput = doc.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/png,image/jpeg,image/webp,image/gif,image/bmp";
    fileInput.hidden = true;
    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      fileInput.value = "";
      if (file) void this.handleImageImport(file);
    });

    editPane.append(editor, thumbStrip, fileInput);

    const previewPane = doc.createElement("div");
    previewPane.className = "zmm-split-pane zmm-split-preview-pane";

    const previewEl = doc.createElement("div");
    previewEl.className = "zmm-split-preview zmm-prose";
    previewPane.append(previewEl);

    body.append(editPane, previewPane);
    dialog.append(header, bannerArea, body);
    backdrop.append(dialog);
    doc.body.append(backdrop);

    this.backdrop = backdrop;
    this.dialog = dialog;
    this.editor = editor;
    this.previewEl = previewEl;
    this.previewPane = previewPane;
    this.editPane = editPane;
    this.statusEl = status;
    this.bannerArea = bannerArea;
    this.thumbStrip = thumbStrip;
    this.fileInput = fileInput;

    this.bindEditorEvents(editor, editPane);
    this.bindPreviewEvents(previewEl, previewPane);
    this.applyTypographyVars();
    this.setMode(annotation.readOnly ? "preview" : this.mode);
  }

  private buildToolbar(doc: Document, readOnly: boolean): HTMLElement {
    const bar = doc.createElement("div");
    bar.className = "zmm-format-toolbar";
    if (readOnly) {
      bar.hidden = true;
      return bar;
    }

    const actions: Array<{
      icon: Parameters<typeof createIcon>[1];
      title: string;
      run: () => void;
    }> = [
      { icon: "bold", title: "加粗 (Ctrl/Cmd+B)", run: () => this.applyFormat("**") },
      { icon: "italic", title: "斜体 (Ctrl/Cmd+I)", run: () => this.applyFormat("*") },
      { icon: "code", title: "行内代码", run: () => this.applyFormat("`") },
      { icon: "mathInline", title: "行内公式 $…$", run: () => this.applyFormat("$") },
      { icon: "mathBlock", title: "块级公式 $$…$$", run: () => this.applyBlockMath() },
      { icon: "image", title: "插入图片 (PNG / JPEG)", run: () => this.fileInput?.click() },
    ];

    for (const action of actions) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zmm-tool-btn";
      btn.title = action.title;
      btn.setAttribute("aria-label", action.title);
      btn.append(createIcon(doc, action.icon, 14));
      btn.addEventListener("mousedown", (event) => event.preventDefault());
      btn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        action.run();
      });
      bar.append(btn);
    }
    return bar;
  }

  private bindEditorEvents(editor: HTMLTextAreaElement, editPane: HTMLElement): void {
    for (const name of ["pointerdown", "mousedown", "click", "dblclick", "contextmenu", "copy", "cut"]) {
      editor.addEventListener(name, (event) => event.stopPropagation());
    }

    editor.addEventListener("compositionstart", () => {
      this.composing = true;
    });
    editor.addEventListener("compositionend", () => {
      this.composing = false;
      this.pushEditorInput();
    });
    editor.addEventListener("input", () => {
      if (this.composing) return;
      this.pushEditorInput();
    });

    editor.addEventListener("paste", (event) => {
      event.stopPropagation();
      if (this.activeAnnotation?.readOnly) return;
      const images = extractClipboardImages(event.clipboardData);
      if (images.length > 0) {
        event.preventDefault();
        void this.handleImageImports(images);
      }
    });

    editPane.addEventListener("dragover", (event) => {
      if (this.activeAnnotation?.readOnly) return;
      if (event.dataTransfer?.types?.includes("Files")) {
        event.preventDefault();
        event.stopPropagation();
        editPane.classList.add("zmm-drop-active");
      }
    });
    editPane.addEventListener("dragleave", (event) => {
      if (event.relatedTarget && editPane.contains(event.relatedTarget as Node)) return;
      editPane.classList.remove("zmm-drop-active");
    });
    editPane.addEventListener("drop", (event) => {
      editPane.classList.remove("zmm-drop-active");
      if (this.activeAnnotation?.readOnly) return;
      const images = extractClipboardImages(event.dataTransfer);
      if (images.length > 0) {
        event.preventDefault();
        event.stopPropagation();
        void this.handleImageImports(images);
      }
    });

    editor.addEventListener("keydown", (event) => {
      if (event.isComposing || this.composing) return;
      const modifier = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey;
      const key = event.key.toLowerCase();
      if (modifier && ["a", "c", "x", "v", "z", "y"].includes(key)) {
        event.stopPropagation();
      } else if (modifier && key === "b") {
        event.preventDefault();
        event.stopPropagation();
        this.applyFormat("**");
      } else if (modifier && key === "i") {
        event.preventDefault();
        event.stopPropagation();
        this.applyFormat("*");
      } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        event.stopPropagation();
        void this.activeDraft?.flush().then((saved) => {
          if (saved) this.close();
        });
      } else if (handleWritingAssistKeydown(editor, event)) {
        this.pushEditorInput();
      }
    });

    editor.addEventListener("scroll", () => {
      if (this.syncingScroll || !this.previewPane || this.mode !== "split") return;
      const maxScroll = editor.scrollHeight - editor.clientHeight;
      if (maxScroll <= 0) return;
      const ratio = editor.scrollTop / maxScroll;
      this.syncingScroll = true;
      const previewMax = this.previewPane.scrollHeight - this.previewPane.clientHeight;
      if (previewMax > 0) this.previewPane.scrollTop = ratio * previewMax;
      setTimeout(() => { this.syncingScroll = false; }, 16);
    });
  }

  private bindPreviewEvents(previewEl: HTMLDivElement, previewPane: HTMLElement): void {
    previewEl.addEventListener("click", (event) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
      if (link && previewEl.contains(link)) {
        event.preventDefault();
        event.stopPropagation();
        this.onOpenExternalLink?.(link.href);
      }
    });
    previewPane.addEventListener("pointerdown", (event) => event.stopPropagation());
  }

  private setMode(mode: SplitViewMode): void {
    this.mode = mode;
    this.dialog?.setAttribute("data-mode", mode);
    for (const [m, btn] of this.modeButtons) {
      const active = m === mode;
      btn.classList.toggle("zmm-active", active);
      btn.setAttribute("aria-selected", String(active));
    }
    if (this.editPane) this.editPane.hidden = mode === "preview";
    if (this.previewPane) this.previewPane.hidden = mode === "edit";
    if (mode !== "edit") this.renderLivePreviewNow();
    if (mode !== "preview" && !this.activeAnnotation?.readOnly) {
      this.editor?.focus();
    }
  }

  private applyFormat(marker: string): void {
    if (!this.editor || this.activeAnnotation?.readOnly) return;
    if (this.mode === "preview") this.setMode("split");
    this.editor.focus();
    wrapMarkdownSelection(this.editor, marker);
    this.pushEditorInput();
  }

  private applyBlockMath(): void {
    if (!this.editor || this.activeAnnotation?.readOnly) return;
    if (this.mode === "preview") this.setMode("split");
    this.editor.focus();
    insertBlockFormula(this.editor);
    this.pushEditorInput();
  }

  private pushEditorInput(): void {
    if (!this.editor || !this.activeDraft || this.activeAnnotation?.readOnly) return;
    const ok = this.activeDraft.edit(this.editor.value, this.displayedRevision);
    if (!ok) {
      this.staleEditNotice = true;
      this.renderBanners();
    } else if (this.staleEditNotice) {
      this.staleEditNotice = false;
      this.renderBanners();
    }
  }

  private onDraftState(state: DraftSnapshot): void {
    const previousText = this.draftState?.text;
    this.draftState = state;
    if (this.editor && !this.composing) {
      if (this.editor.value !== state.text && !this.staleEditNotice) {
        this.editor.value = state.text;
      }
      if (this.editor.value === state.text) {
        this.displayedRevision = state.revision;
        this.staleEditNotice = false;
      }
    }
    if (this.editor) {
      const ro = state.status === "readonly";
      this.editor.readOnly = ro;
    }

    this.renderStatus(state);
    this.renderBanners();
    if (previousText !== state.text) {
      this.scheduleLivePreview();
      this.refreshThumbnailStrip(state.text);
    }
  }

  private renderStatus(state: DraftSnapshot): void {
    if (!this.statusEl) return;
    this.statusEl.dataset.status = state.status;
    switch (state.status) {
      case "clean":
        this.statusEl.textContent = "已保存";
        break;
      case "dirty":
        this.statusEl.textContent = "未保存";
        break;
      case "saving":
        this.statusEl.textContent = "正在保存…";
        break;
      case "error":
        this.statusEl.textContent = "保存失败";
        break;
      case "conflict":
        this.statusEl.textContent = "存在冲突";
        break;
      case "readonly":
        this.statusEl.textContent = "只读";
        break;
    }
  }

  private renderBanners(): void {
    if (!this.bannerArea || !this.doc || !this.draftState) return;
    const doc = this.doc;
    const state = this.draftState;
    this.bannerArea.replaceChildren();

    if (this.staleEditNotice && this.editor) {
      const bar = doc.createElement("div");
      bar.className = "zmm-banner zmm-banner-warn";
      const msg = doc.createElement("span");
      msg.textContent = "内容在别处已更新，已保留你的输入。";
      const retryBtn = doc.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "zmm-banner-btn zmm-banner-btn-primary";
      retryBtn.textContent = "重试应用";
      retryBtn.addEventListener("click", () => {
        if (!this.activeDraft || !this.editor) return;
        const latest = this.activeDraft.snapshot();
        this.displayedRevision = latest.revision;
        this.staleEditNotice = false;
        this.pushEditorInput();
      });
      bar.append(msg, retryBtn);
      this.bannerArea.append(bar);
    }

    if (state.status === "conflict") {
      const box = doc.createElement("div");
      box.className = "zmm-conflict-banner";

      const head = doc.createElement("div");
      head.className = "zmm-conflict-head";
      head.append(createIcon(doc, "warning", 14));
      const title = doc.createElement("strong");
      title.textContent = state.message || "批注已在其他位置修改，请选择保留版本";
      head.append(title);

      const grid = doc.createElement("div");
      grid.className = "zmm-conflict-versions";
      for (const [label, content] of [
        ["上次已保存", state.saved],
        ["当前本地草稿", state.text],
        ["外部最新内容", state.external ?? ""],
      ] as const) {
        const col = doc.createElement("div");
        col.className = "zmm-conflict-col";
        const colTitle = doc.createElement("span");
        colTitle.className = "zmm-conflict-label";
        colTitle.textContent = label;
        const pre = doc.createElement("pre");
        pre.className = "zmm-conflict-snippet";
        pre.textContent = content || "（空）";
        col.append(colTitle, pre);
        grid.append(col);
      }

      const actions = doc.createElement("div");
      actions.className = "zmm-conflict-actions";
      const keepLocal = doc.createElement("button");
      keepLocal.type = "button";
      keepLocal.className = "zmm-banner-btn zmm-banner-btn-primary";
      keepLocal.textContent = "保留本地修改";
      keepLocal.addEventListener("click", () => {
        this.activeDraft?.resolveConflict("local");
      });
      const useExternal = doc.createElement("button");
      useExternal.type = "button";
      useExternal.className = "zmm-banner-btn";
      useExternal.textContent = "采用外部版本";
      useExternal.addEventListener("click", () => {
        this.activeDraft?.resolveConflict("external");
      });
      actions.append(keepLocal, useExternal);

      box.append(head, grid, actions);
      this.bannerArea.append(box);
    } else if (state.status === "error") {
      const bar = doc.createElement("div");
      bar.className = "zmm-banner zmm-banner-error";
      const msg = doc.createElement("span");
      msg.textContent = state.message || "保存失败";
      const retryBtn = doc.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "zmm-banner-btn zmm-banner-btn-primary";
      retryBtn.textContent = "重试保存";
      retryBtn.addEventListener("click", () => { void this.activeDraft?.flush(); });
      const copyBtn = doc.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "zmm-banner-btn";
      copyBtn.textContent = "复制草稿";
      copyBtn.addEventListener("click", () => { void copyPlainText(state.text, doc); });
      bar.append(msg, retryBtn, copyBtn);
      this.bannerArea.append(bar);
    }

    if (this.pendingInsertKey) {
      const key = this.pendingInsertKey;
      const bar = doc.createElement("div");
      bar.className = "zmm-banner zmm-banner-info";
      const msg = doc.createElement("span");
      msg.textContent = "图片已导入，因文本已变动未自动覆盖。";
      const insertBtn = doc.createElement("button");
      insertBtn.type = "button";
      insertBtn.className = "zmm-banner-btn zmm-banner-btn-primary";
      insertBtn.textContent = "插入到当前光标";
      insertBtn.addEventListener("click", () => {
        if (!this.activeDraft || !this.editor) return;
        const snap = this.activeDraft.snapshot();
        const from = this.editor.selectionStart ?? snap.text.length;
        const to = this.editor.selectionEnd ?? from;
        if (this.activeDraft.insertImage(key, from, to, snap.revision)) {
          this.pendingInsertKey = undefined;
          this.renderBanners();
        }
      });
      const dismissBtn = doc.createElement("button");
      dismissBtn.type = "button";
      dismissBtn.className = "zmm-banner-btn";
      dismissBtn.textContent = "忽略";
      dismissBtn.addEventListener("click", () => {
        this.pendingInsertKey = undefined;
        this.renderBanners();
      });
      bar.append(msg, insertBtn, dismissBtn);
      this.bannerArea.append(bar);
    }

    if (this.imageNotice) {
      const bar = doc.createElement("div");
      bar.className = `zmm-banner ${this.imageNotice.error ? "zmm-banner-error" : "zmm-banner-info"}`;
      const msg = doc.createElement("span");
      msg.textContent = this.imageNotice.text;
      bar.append(msg);
      if (this.imageNotice.error) {
        const closeBtn = doc.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "zmm-banner-btn";
        closeBtn.textContent = "关闭";
        closeBtn.addEventListener("click", () => {
          this.imageNotice = undefined;
          this.renderBanners();
        });
        bar.append(closeBtn);
      }
      this.bannerArea.append(bar);
    }

    this.bannerArea.hidden = this.bannerArea.childElementCount === 0;
  }

  private async handleImageImports(blobs: readonly Blob[]): Promise<void> {
    for (const blob of blobs) {
      if (!this.isOpen) return;
      await this.handleImageImport(blob);
    }
  }

  private async handleImageImport(blob: Blob): Promise<void> {
    if (!this.activeDraft || !this.activeAnnotation || !this.importImage || !this.editor) return;
    const draft = this.activeDraft;
    const revision = this.displayedRevision;
    const from = this.editor.selectionStart ?? this.editor.value.length;
    const to = this.editor.selectionEnd ?? from;
    const opId = ++this.imageOpSeq;

    this.imageNotice = { text: "正在导入图片…" };
    this.renderBanners();

    try {
      const { key } = await this.importImage(this.activeAnnotation.itemID, blob);
      if (!this.isOpen || this.imageOpSeq !== opId || this.activeDraft !== draft) return;
      this.imageNotice = undefined;
      const ok = draft.insertImage(key, from, to, revision);
      if (!ok) {
        this.pendingInsertKey = key;
      }
      this.renderBanners();
    } catch (error) {
      if (!this.isOpen || this.imageOpSeq !== opId) return;
      this.imageNotice = { text: formatImageError(error), error: true };
      this.renderBanners();
    }
  }

  private scheduleLivePreview(): void {
    if (this.mode === "edit") return;
    if (this.previewTimer) clearTimeout(this.previewTimer);
    this.previewTimer = setTimeout(() => {
      this.previewTimer = undefined;
      this.renderLivePreviewNow();
    }, PREVIEW_DEBOUNCE_MS);
  }

  private renderLivePreviewNow(): void {
    if (!this.previewEl || !this.doc || !this.draftState || !this.preferences) return;
    const doc = this.doc;
    const state = this.draftState;
    const generation = ++this.renderGeneration;
    this.revokeUrls(this.previewObjectURLs);

    if (!state.text) {
      this.previewEl.textContent = "暂无内容，在左侧输入 Markdown 或公式即可实时预览。";
      this.previewEl.classList.add("zmm-empty-preview");
      return;
    }

    this.previewEl.classList.remove("zmm-empty-preview");
    const preview: Preview = renderPreview(state.text, doc, this.preferences);
    this.previewEl.innerHTML = preview.html;
    renderPreviewCodeEnhancements(this.previewEl, doc);

    // Hydrate tasks
    const taskSlots = queryElements(this.previewEl, ".zmm-task-slot");
    taskSlots.forEach((slot, index) => {
      const task = preview.tasks[index];
      if (!task) return;
      const checkbox = doc.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "zmm-task-checkbox";
      checkbox.checked = task.checked;
      checkbox.disabled = state.status === "readonly";
      checkbox.setAttribute("aria-label", task.checked ? "已完成任务" : "未完成任务");
      const li = slot.closest("li");
      li?.classList.add("zmm-task-item");
      li?.classList.toggle("zmm-task-checked", task.checked);
      checkbox.addEventListener("change", (event) => {
        event.stopPropagation();
        if (!this.activeDraft) return;
        const ok = this.activeDraft.toggleTask(task, state.revision);
        if (!ok) this.renderLivePreviewNow();
      });
      slot.replaceWith(checkbox);
    });

    // Hydrate remote images for lightbox
    for (const remoteImg of queryElements<HTMLImageElement>(this.previewEl, "img[src]")) {
      remoteImg.classList.add("zmm-preview-image");
      remoteImg.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.onOpenLightbox?.(remoteImg.src, remoteImg.alt);
      });
    }

    // Hydrate local attachment image slots
    const imageSlots = queryElements(this.previewEl, ".zmm-image-slot");
    imageSlots.forEach((slot, index) => {
      const meta = preview.images[index];
      if (!meta) return;
      const figure = doc.createElement("figure");
      figure.className = "zmm-image-figure zmm-image-loading";
      const placeholder = doc.createElement("div");
      placeholder.className = "zmm-image-skeleton";
      placeholder.textContent = `加载图片：${meta.alt || "图片"}…`;
      figure.append(placeholder);
      slot.replaceWith(figure);

      const loadImage = async () => {
        if (!this.resolveImage) return;
        figure.className = "zmm-image-figure zmm-image-loading";
        figure.replaceChildren(placeholder);
        try {
          const blob = await this.resolveImage(meta.key);
          if (!this.isOpen || this.renderGeneration !== generation) return;
          const url = await createObjectUrlForDoc(doc, blob);
          if (!this.isOpen || this.renderGeneration !== generation) {
            revokeObjectUrlForDoc(doc, url);
            return;
          }
          this.previewObjectURLs.push(url);
          const img = doc.createElement("img");
          img.className = "zmm-preview-image";
          img.src = url;
          img.alt = meta.alt || "图片";
          img.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.onOpenLightbox?.(url, img.alt);
          });
          figure.className = "zmm-image-figure";
          figure.replaceChildren(img);
          if (meta.alt && meta.alt !== "image" && meta.alt !== "图片") {
            const caption = doc.createElement("figcaption");
            caption.className = "zmm-image-caption";
            caption.textContent = meta.alt;
            figure.append(caption);
          }
        } catch (error) {
          if (!this.isOpen || this.renderGeneration !== generation) return;
          figure.className = "zmm-image-figure zmm-image-error";
          const errText = doc.createElement("span");
          errText.textContent = formatImageError(error);
          const retryBtn = doc.createElement("button");
          retryBtn.type = "button";
          retryBtn.className = "zmm-image-retry";
          retryBtn.append(createIcon(doc, "retry", 12));
          const txt = doc.createElement("span");
          txt.textContent = "重试";
          retryBtn.append(txt);
          retryBtn.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            void loadImage();
          });
          figure.replaceChildren(errText, retryBtn);
        }
      };
      void loadImage();
    });
  }

  private refreshThumbnailStrip(source: string): void {
    if (!this.thumbStrip || !this.doc) return;
    const doc = this.doc;
    const refs = findImageReferences(source);
    const generation = ++this.thumbGeneration;
    this.revokeUrls(this.thumbObjectURLs);
    this.thumbStrip.replaceChildren();

    if (!refs.length) {
      this.thumbStrip.hidden = true;
      return;
    }
    this.thumbStrip.hidden = false;

    refs.forEach((ref, index) => {
      const chip = doc.createElement("div");
      chip.className = "zmm-thumb-item";

      const previewBtn = doc.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "zmm-thumb-preview";
      previewBtn.title = ref.alt || ref.key;
      const placeholder = doc.createElement("span");
      placeholder.className = "zmm-thumb-placeholder";
      placeholder.append(createIcon(doc, "image", 13));
      previewBtn.append(placeholder);

      const removeBtn = doc.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "zmm-thumb-remove";
      removeBtn.title = "从批注文本中移除此图片引用";
      removeBtn.setAttribute("aria-label", "移除图片引用");
      removeBtn.append(createIcon(doc, "close", 10));
      removeBtn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!this.activeDraft || this.activeAnnotation?.readOnly) return;
        const snap = this.activeDraft.snapshot();
        const next = removeImageReferenceAt(snap.text, index);
        if (next !== snap.text) {
          this.activeDraft.edit(next, snap.revision);
        }
      });

      chip.append(previewBtn);
      if (!this.activeAnnotation?.readOnly) chip.append(removeBtn);
      this.thumbStrip!.append(chip);

      if (this.resolveImage) {
        void this.resolveImage(ref.key).then(async (blob) => {
          if (!this.isOpen || this.thumbGeneration !== generation) return;
          const url = await createObjectUrlForDoc(doc, blob);
          if (!this.isOpen || this.thumbGeneration !== generation) {
            revokeObjectUrlForDoc(doc, url);
            return;
          }
          this.thumbObjectURLs.push(url);
          const img = doc.createElement("img");
          img.src = url;
          img.alt = ref.alt || "缩略图";
          previewBtn.replaceChildren(img);
          previewBtn.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.onOpenLightbox?.(url, ref.alt || "图片");
          });
        }).catch(() => {
          // Keep fallback icon when offline
        });
      }
    });
  }

  private applyTypographyVars(): void {
    if (!this.dialog || !this.preferences) return;
    this.dialog.style.setProperty(
      "--zmm-preview-font-size",
      `${14 * this.preferences.previewFontSize / 100}px`,
    );
    this.dialog.style.setProperty(
      "--zmm-math-font-size",
      `${14 * this.preferences.previewFontSize * 1.08 * this.preferences.mathScale / 10_000}px`,
    );
    this.dialog.classList.toggle("zmm-compact-headings", this.preferences.compactHeadings);
  }

  private revokeUrls(urls: string[]): void {
    if (!this.doc) {
      urls.length = 0;
      return;
    }
    for (const url of urls.splice(0)) {
      revokeObjectUrlForDoc(this.doc, url);
    }
  }
}

function annotationTypeLabel(type: MarginAnnotation["type"]): string {
  return {
    highlight: "高亮批注",
    underline: "下划线批注",
    note: "独立便签",
    text: "文本批注",
    image: "区域批注",
  }[type];
}
