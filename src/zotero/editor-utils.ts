import { ImageStoreError } from "../core/contracts";

const SVG_NS = "http://www.w3.org/2000/svg";
const IMAGE_REF_PATTERN = /!\[([^\]]*)\]\(zmm-att:\/\/([A-Z2-9]{8})\)/g;

export type IconName =
  | "edit"
  | "expand"
  | "pin"
  | "copy"
  | "check"
  | "bold"
  | "italic"
  | "code"
  | "mathInline"
  | "mathBlock"
  | "image"
  | "eye"
  | "close"
  | "retry"
  | "zoomIn"
  | "zoomOut"
  | "resetZoom"
  | "chevronDown"
  | "chevronUp"
  | "warning"
  | "split";

const ICON_PATHS: Record<IconName, readonly string[]> = {
  edit: [
    "M12 20h9",
    "M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z",
  ],
  expand: [
    "M15 3h6v6",
    "M9 21H3v-6",
    "M21 3l-7 7",
    "M3 21l7-7",
  ],
  pin: [
    "M12 17v5",
    "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 1 1-1h.5V3h-9v2H8a1 1 0 0 1 1 1Z",
  ],
  copy: [
    "M9 9h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2Z",
    "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
  ],
  check: ["M20 6 9 17l-5-5"],
  bold: [
    "M6 4h8a4 4 0 0 1 0 8H6Z",
    "M6 12h9a4 4 0 0 1 0 8H6Z",
  ],
  italic: [
    "M19 4h-9",
    "M14 20H5",
    "M15 4 9 20",
  ],
  code: [
    "M8 6 2 12l6 6",
    "M16 6l6 6-6 6",
  ],
  mathInline: [
    "M4 7h12",
    "M4 17h12",
    "M16 7 9 12l7 5",
    "M19 9v6",
    "M17 12h4",
  ],
  mathBlock: [
    "M4 5h12",
    "M4 19h12",
    "M15 5 8 12l7 7",
    "M19 6v12",
  ],
  image: [
    "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
    "M8.5 9.5a1.5 1.5 0 1 0 0-.01",
    "M21 15l-5-5L5 21",
  ],
  eye: [
    "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z",
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  ],
  close: [
    "M18 6 6 18",
    "M6 6l12 12",
  ],
  retry: [
    "M3 12a9 9 0 1 0 3-6.7L3 8",
    "M3 3v5h5",
  ],
  zoomIn: [
    "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z",
    "M21 21l-4.35-4.35",
    "M11 8v6",
    "M8 11h6",
  ],
  zoomOut: [
    "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z",
    "M21 21l-4.35-4.35",
    "M8 11h6",
  ],
  resetZoom: [
    "M4 9V4h5",
    "M20 9V4h-5",
    "M4 15v5h5",
    "M20 15v5h-5",
  ],
  chevronDown: ["M6 9l6 6 6-6"],
  chevronUp: ["M18 15l-6-6-6 6"],
  warning: [
    "M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z",
    "M12 9v4",
    "M12 17h.01",
  ],
  split: [
    "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
    "M12 4v16",
  ],
};

export function createIcon(doc: Document, name: IconName, size = 14): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg") as SVGSVGElement;
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("zmm-icon");
  for (const d of ICON_PATHS[name]) {
    const path = doc.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

export function wrapMarkdownSelection(
  editor: HTMLTextAreaElement,
  prefix: string,
  suffix = prefix,
): void {
  const start = editor.selectionStart ?? editor.value.length;
  const end = editor.selectionEnd ?? start;
  const selected = editor.value.slice(start, end);
  editor.setRangeText(`${prefix}${selected}${suffix}`, start, end, "select");
  if (!selected) {
    const cursor = start + prefix.length;
    editor.setSelectionRange(cursor, cursor);
  } else {
    editor.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
  }
}

export function insertBlockFormula(editor: HTMLTextAreaElement): void {
  const start = editor.selectionStart ?? editor.value.length;
  const end = editor.selectionEnd ?? start;
  const selected = editor.value.slice(start, end);
  const before = editor.value.slice(0, start);
  const after = editor.value.slice(end);
  const lead = before.length > 0 && !before.endsWith("\n") ? "\n" : "";
  const trail = after.length > 0 && !after.startsWith("\n") ? "\n" : "";
  const body = selected || "";
  const snippet = `${lead}$$\n${body}\n$$${trail}`;
  editor.setRangeText(snippet, start, end, "end");
  const innerStart = start + lead.length + 3;
  editor.setSelectionRange(innerStart, innerStart + body.length);
}

/**
 * Handles Tab indentation, Enter list continuation, and selection auto-pairing.
 * Returns true if the event was handled and editor text changed.
 */
export function handleWritingAssistKeydown(
  editor: HTMLTextAreaElement,
  event: KeyboardEvent,
): boolean {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return false;

  if (event.key === "Tab") {
    event.preventDefault();
    event.stopPropagation();
    const start = editor.selectionStart ?? 0;
    const end = editor.selectionEnd ?? start;
    const value = editor.value;
    const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    if (start === end && !event.shiftKey) {
      editor.setRangeText("  ", start, end, "end");
      return true;
    }
    const block = value.slice(lineStart, end);
    const lines = block.split("\n");
    const updated = event.shiftKey
      ? lines.map((line) => line.replace(/^ {1,2}|\t/, ""))
      : lines.map((line) => `  ${line}`);
    const replacement = updated.join("\n");
    if (replacement === block) return false;
    editor.setRangeText(replacement, lineStart, end, "select");
    return true;
  }

  if (event.key === "Enter" && !event.shiftKey) {
    const start = editor.selectionStart ?? 0;
    const end = editor.selectionEnd ?? start;
    if (start !== end) return false;
    const value = editor.value;
    const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    const currentLine = value.slice(lineStart, start);
    const taskMatch = currentLine.match(/^([ \t]*)([-+*])[ \t]+\[[ xX]\][ \t]+(.*)$/);
    if (taskMatch) {
      event.preventDefault();
      event.stopPropagation();
      if (!taskMatch[3].trim()) {
        editor.setRangeText("", lineStart, start, "end");
      } else {
        editor.setRangeText(`\n${taskMatch[1]}${taskMatch[2]} [ ] `, start, start, "end");
      }
      return true;
    }
    const unorderedMatch = currentLine.match(/^([ \t]*)([-+*])[ \t]+(.*)$/);
    if (unorderedMatch) {
      event.preventDefault();
      event.stopPropagation();
      if (!unorderedMatch[3].trim()) {
        editor.setRangeText("", lineStart, start, "end");
      } else {
        editor.setRangeText(`\n${unorderedMatch[1]}${unorderedMatch[2]} `, start, start, "end");
      }
      return true;
    }
    const orderedMatch = currentLine.match(/^([ \t]*)(\d+)([.)])[ \t]+(.*)$/);
    if (orderedMatch) {
      event.preventDefault();
      event.stopPropagation();
      if (!orderedMatch[4].trim()) {
        editor.setRangeText("", lineStart, start, "end");
      } else {
        const nextNum = Number(orderedMatch[2]) + 1;
        editor.setRangeText(`\n${orderedMatch[1]}${nextNum}${orderedMatch[3]} `, start, start, "end");
      }
      return true;
    }
    return false;
  }

  // Wrap non-empty selection on $, *, or `
  const start = editor.selectionStart ?? 0;
  const end = editor.selectionEnd ?? start;
  if (end > start && (event.key === "$" || event.key === "*" || event.key === "`")) {
    event.preventDefault();
    event.stopPropagation();
    wrapMarkdownSelection(editor, event.key);
    return true;
  }

  return false;
}

export interface ImageReferenceMatch {
  key: string;
  alt: string;
  start: number;
  end: number;
}

export function findImageReferences(source: string): ImageReferenceMatch[] {
  const matches: ImageReferenceMatch[] = [];
  IMAGE_REF_PATTERN.lastIndex = 0;
  for (const match of source.matchAll(IMAGE_REF_PATTERN)) {
    const start = match.index ?? 0;
    matches.push({
      alt: match[1] ?? "",
      key: match[2]!,
      start,
      end: start + match[0].length,
    });
  }
  return matches;
}

export function removeImageReferenceAt(source: string, index: number): string {
  const refs = findImageReferences(source);
  const target = refs[index];
  if (!target) return source;
  let before = source.slice(0, target.start);
  let after = source.slice(target.end);
  if (before.endsWith("\n") && after.startsWith("\n")) {
    after = after.slice(1);
  } else if (!before && after.startsWith("\n")) {
    after = after.slice(1);
  } else if (!after && before.endsWith("\n")) {
    before = before.slice(0, -1);
  }
  return before + after;
}

export function queryElements<T extends Element = Element>(
  root: ParentNode,
  selector: string,
): T[] {
  const list = root.querySelectorAll(selector);
  const out: T[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (item) out.push(item as unknown as T);
  }
  return out;
}

export function extractClipboardImages(dataTransfer: DataTransfer | null | undefined): Blob[] {
  if (!dataTransfer) return [];
  const blobs: Blob[] = [];
  const items = dataTransfer.items;
  if (items && typeof items.length === "number") {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item) continue;
      if (item.kind === "file" && (!item.type || item.type.startsWith("image/"))) {
        const file = item.getAsFile?.();
        if (file && (!file.type || file.type.startsWith("image/"))) {
          blobs.push(file);
        }
      }
    }
  }
  const files = dataTransfer.files;
  if (!blobs.length && files && typeof files.length === "number") {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file) continue;
      if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) {
        blobs.push(file);
      }
    }
  }
  return blobs;
}

export function formatImageError(error: unknown): string {
  if (error instanceof ImageStoreError) {
    switch (error.code) {
      case "readonly":
        return "当前批注或文库为只读，无法保存图片";
      case "unsupported":
        return error.message || "仅支持 PNG / JPEG / WebP / GIF / BMP 图片（单张 ≤ 32 MiB）";
      case "missing":
        return error.message || "找不到对应的图片附件";
      case "sync-disabled":
        return error.message || "图片尚未同步到本机，请检查 Zotero 同步设置";
      case "download":
        return error.message || "图片下载失败，请稍后重试";
      case "storage":
        return error.message || "图片写入存储失败";
    }
  }
  return error instanceof Error && error.message ? error.message : "图片处理失败";
}

export async function copyPlainText(text: string, doc: Document): Promise<boolean> {
  try {
    const copyFn = (Zotero as any)?.Utilities?.Internal?.copyTextToClipboard;
    if (typeof copyFn === "function") {
      copyFn(text);
      return true;
    }
  } catch {
    // Fall through to browser clipboard APIs.
  }

  try {
    const clipboard = doc.defaultView?.navigator?.clipboard;
    if (clipboard && typeof clipboard.writeText === "function") {
      await clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy.
  }

  try {
    const helper = doc.createElement("textarea");
    helper.value = text;
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    helper.style.pointerEvents = "none";
    doc.body.append(helper);
    helper.select();
    const ok = typeof doc.execCommand === "function" ? doc.execCommand("copy") : false;
    helper.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

export async function createObjectUrlForDoc(doc: Document, blob: Blob): Promise<string> {
  const view = doc.defaultView as (Window & {
    URL?: typeof URL;
    Blob?: typeof Blob;
    Uint8Array?: typeof Uint8Array;
  }) | null;
  const viewUrl = view?.URL;
  if (viewUrl && typeof viewUrl.createObjectURL === "function") {
    try {
      return viewUrl.createObjectURL(blob);
    } catch {
      // Gecko rejects a chrome-compartment Blob passed to a content iframe's URL.createObjectURL.
      // Clone raw bytes into the iframe's own Uint8Array + Blob compartment.
      try {
        if (typeof view?.Blob === "function" && typeof view?.Uint8Array === "function") {
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const contentBytes = new view.Uint8Array(bytes.length);
          contentBytes.set(bytes);
          const contentBlob = new view.Blob([contentBytes], { type: blob.type || "image/png" });
          return viewUrl.createObjectURL(contentBlob);
        }
      } catch {
        // Fall through to chrome/global URL API
      }
    }
  }
  const mainUrl = (Zotero as any)?.getMainWindow?.()?.URL;
  if (mainUrl && typeof mainUrl.createObjectURL === "function") {
    return mainUrl.createObjectURL(blob);
  }
  return URL.createObjectURL(blob);
}

export function revokeObjectUrlForDoc(doc: Document, url: string): void {
  try {
    const urlApi = (doc.defaultView as (Window & { URL?: typeof URL }) | null)?.URL
      ?? (Zotero as any)?.getMainWindow?.()?.URL
      ?? URL;
    urlApi.revokeObjectURL(url);
  } catch {
    // Ignore teardown revoke failures.
  }
}

export function detectDocumentTheme(doc: Document): "light" | "dark" {
  try {
    const root = doc.documentElement;
    const body = doc.body;
    const scheme = (
      root?.getAttribute("data-color-scheme")
      ?? body?.getAttribute("data-color-scheme")
      ?? ""
    ).toLowerCase();
    if (scheme === "dark") return "dark";
    if (scheme === "light") return "light";
    if (root?.classList.contains("dark") || body?.classList.contains("dark")) {
      return "dark";
    }

    const view = doc.defaultView;
    if (view && typeof view.getComputedStyle === "function") {
      for (const el of [doc.getElementById("viewerContainer"), body, root]) {
        if (!el) continue;
        try {
          const bg = view.getComputedStyle(el)?.backgroundColor;
          const match = bg?.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
          if (!match) continue;
          const alpha = match[4] !== undefined ? Number(match[4]) : 1;
          if (alpha < 0.2) continue;
          const r = Number(match[1]) / 255;
          const g = Number(match[2]) / 255;
          const b = Number(match[3]) / 255;
          const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          return luminance < 0.45 ? "dark" : "light";
        } catch {
          // Ignore computed style errors in mocked or cross-compartment DOMs
        }
      }
    }

    const chromeWin = (Zotero as any)?.getMainWindow?.();
    if (chromeWin?.matchMedia?.("(prefers-color-scheme: dark)")?.matches) {
      return "dark";
    }
    if (view?.matchMedia?.("(prefers-color-scheme: dark)")?.matches) {
      return "dark";
    }
  } catch {
    // Never let theme detection interrupt rendering
  }
  return "light";
}

export function renderPreviewCodeEnhancements(
  container: HTMLElement,
  doc: Document,
): void {
  // Wrap tables in horizontal scroll containers
  for (const table of queryElements<HTMLTableElement>(container, "table")) {
    if (table.parentElement?.classList.contains("zmm-table-wrap")) continue;
    const wrap = doc.createElement("div");
    wrap.className = "zmm-table-wrap";
    table.before(wrap);
    wrap.append(table);
  }

  // Add subtle language badge + copy button on fenced code blocks
  for (const pre of queryElements<HTMLPreElement>(container, "pre")) {
    if (pre.classList.contains("zmm-render-fallback")) continue;
    if (pre.parentElement?.classList.contains("zmm-code-block")) continue;
    const code = pre.querySelector("code");
    const langMatch = code?.className.match(/language-([a-z0-9_+-]+)/i);
    const lang = langMatch?.[1] ?? "";
    const wrapper = doc.createElement("div");
    wrapper.className = "zmm-code-block";

    const header = doc.createElement("div");
    header.className = "zmm-code-header";

    const badge = doc.createElement("span");
    badge.className = "zmm-code-lang";
    badge.textContent = lang || "code";

    const copyBtn = doc.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "zmm-code-copy";
    copyBtn.title = "复制代码";
    copyBtn.setAttribute("aria-label", "复制代码");
    const copyIcon = createIcon(doc, "copy", 12);
    const label = doc.createElement("span");
    label.textContent = "复制";
    copyBtn.append(copyIcon, label);

    copyBtn.addEventListener("pointerdown", (event) => event.stopPropagation());
    copyBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const raw = code?.textContent ?? pre.textContent ?? "";
      void copyPlainText(raw, doc).then((ok) => {
        if (!ok) return;
        label.textContent = "已复制";
        copyBtn.classList.add("zmm-copied");
        setTimeout(() => {
          if (!copyBtn.isConnected) return;
          label.textContent = "复制";
          copyBtn.classList.remove("zmm-copied");
        }, 1400);
      });
    });

    header.append(badge, copyBtn);
    pre.before(wrapper);
    wrapper.append(header, pre);
  }
}
