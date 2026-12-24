import { createIcon } from "./editor-utils";

const MIN_SCALE = 0.25;
const MAX_SCALE = 5;

export class ImageLightbox {
  private doc?: Document;
  private root?: HTMLElement;
  private stage?: HTMLElement;
  private img?: HTMLImageElement;
  private titleEl?: HTMLElement;
  private zoomLabel?: HTMLElement;
  private scale = 1;
  private translateX = 0;
  private translateY = 0;
  private dragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private baseTranslateX = 0;
  private baseTranslateY = 0;
  private active = false;

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (!this.active) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      event.stopPropagation();
      this.adjustZoom(0.25);
    } else if (event.key === "-") {
      event.preventDefault();
      event.stopPropagation();
      this.adjustZoom(-0.25);
    } else if (event.key === "0") {
      event.preventDefault();
      event.stopPropagation();
      this.resetTransform();
    }
  };

  get isOpen(): boolean {
    return this.active;
  }

  open(doc: Document, src: string, alt = ""): void {
    this.ensureMounted(doc);
    if (!this.root || !this.img || !this.titleEl) return;
    this.img.src = src;
    this.img.alt = alt || "图片预览";
    this.titleEl.textContent = alt || "图片预览";
    this.resetTransform();
    this.root.hidden = false;
    this.active = true;
    this.root.focus();
  }

  close(): void {
    if (!this.active) return;
    this.active = false;
    this.dragging = false;
    if (this.root) this.root.hidden = true;
    if (this.img) this.img.removeAttribute("src");
  }

  destroy(): void {
    this.close();
    if (this.doc) {
      this.doc.removeEventListener("keydown", this.onKeyDown, true);
    }
    this.root?.remove();
    this.root = undefined;
    this.stage = undefined;
    this.img = undefined;
    this.titleEl = undefined;
    this.zoomLabel = undefined;
    this.doc = undefined;
  }

  private ensureMounted(doc: Document): void {
    if (this.doc === doc && this.root?.isConnected) return;
    this.destroy();
    this.doc = doc;

    const root = doc.createElement("div");
    root.className = "zmm-lightbox";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "图片灯箱预览");
    root.tabIndex = -1;
    root.hidden = true;

    const bar = doc.createElement("header");
    bar.className = "zmm-lightbox-bar";

    const title = doc.createElement("span");
    title.className = "zmm-lightbox-title";

    const controls = doc.createElement("div");
    controls.className = "zmm-lightbox-controls";

    const zoomOutBtn = this.makeButton(doc, "zoomOut", "缩小 (-)", () => this.adjustZoom(-0.25));
    const zoomLabel = doc.createElement("span");
    zoomLabel.className = "zmm-lightbox-zoom";
    zoomLabel.textContent = "100%";
    const zoomInBtn = this.makeButton(doc, "zoomIn", "放大 (+)", () => this.adjustZoom(0.25));
    const resetBtn = this.makeButton(doc, "resetZoom", "重置缩放 (0)", () => this.resetTransform());
    const closeBtn = this.makeButton(doc, "close", "关闭 (Esc)", () => this.close());

    controls.append(zoomOutBtn, zoomLabel, zoomInBtn, resetBtn, closeBtn);
    bar.append(title, controls);

    const stage = doc.createElement("div");
    stage.className = "zmm-lightbox-stage";

    const img = doc.createElement("img");
    img.className = "zmm-lightbox-image";
    img.draggable = false;

    stage.append(img);
    root.append(bar, stage);

    stage.addEventListener("click", (event) => {
      if (event.target === stage) this.close();
    });
    root.addEventListener("pointerdown", (event) => event.stopPropagation());
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const delta = event.deltaY < 0 ? 0.15 : -0.15;
      this.adjustZoom(delta);
    };
    try {
      stage.addEventListener("wheel", onWheel, { passive: false });
    } catch {
      stage.addEventListener("wheel", onWheel);
    }

    img.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (Math.abs(this.scale - 1) > 0.05) {
        this.resetTransform();
      } else {
        this.scale = 2;
        this.translateX = 0;
        this.translateY = 0;
        this.applyTransform();
      }
    });

    img.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      this.dragging = true;
      this.dragStartX = event.clientX;
      this.dragStartY = event.clientY;
      this.baseTranslateX = this.translateX;
      this.baseTranslateY = this.translateY;
      img.classList.add("zmm-dragging");
      img.setPointerCapture?.(event.pointerId);
    });

    img.addEventListener("pointermove", (event) => {
      if (!this.dragging) return;
      this.translateX = this.baseTranslateX + (event.clientX - this.dragStartX);
      this.translateY = this.baseTranslateY + (event.clientY - this.dragStartY);
      this.applyTransform();
    });

    const endDrag = () => {
      if (!this.dragging) return;
      this.dragging = false;
      img.classList.remove("zmm-dragging");
    };
    img.addEventListener("pointerup", endDrag);
    img.addEventListener("pointercancel", endDrag);

    doc.addEventListener("keydown", this.onKeyDown, true);
    doc.body.append(root);

    this.root = root;
    this.stage = stage;
    this.img = img;
    this.titleEl = title;
    this.zoomLabel = zoomLabel;
  }

  private makeButton(
    doc: Document,
    icon: "zoomIn" | "zoomOut" | "resetZoom" | "close",
    label: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "zmm-lightbox-btn";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.append(createIcon(doc, icon, 15));
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });
    return button;
  }

  private adjustZoom(delta: number): void {
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round((this.scale + delta) * 100) / 100));
    this.scale = next;
    if (this.scale <= 1) {
      this.translateX = 0;
      this.translateY = 0;
    }
    this.applyTransform();
  }

  private resetTransform(): void {
    this.scale = 1;
    this.translateX = 0;
    this.translateY = 0;
    this.applyTransform();
  }

  private applyTransform(): void {
    if (this.img) {
      this.img.style.transform = `translate3d(${this.translateX}px, ${this.translateY}px, 0) scale(${this.scale})`;
    }
    if (this.zoomLabel) {
      this.zoomLabel.textContent = `${Math.round(this.scale * 100)}%`;
    }
  }
}
