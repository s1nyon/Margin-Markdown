export const PDF_STYLES = `
/* ── Design Tokens (Modern Minimalist · Light & Dark) ─────────────────────── */
.zmm-overlay-root,
.zmm-split-backdrop,
.zmm-lightbox {
  --zmm-font-sans: "Inter", -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Segoe UI", system-ui, sans-serif;
  --zmm-font-mono: ui-monospace, "SFMono-Regular", "JetBrains Mono", Menlo, Consolas, monospace;

  --zmm-surface: rgba(255, 255, 255, 0.96);
  --zmm-surface-solid: #ffffff;
  --zmm-surface-hover: #ffffff;
  --zmm-surface-subtle: #f7f8fa;
  --zmm-surface-muted: #eff1f5;
  --zmm-border: rgba(15, 23, 42, 0.09);
  --zmm-border-strong: rgba(15, 23, 42, 0.16);

  --zmm-text: #18181b;
  --zmm-text-secondary: #52525b;
  --zmm-text-muted: #71717a;

  --zmm-accent: #4f46e5;
  --zmm-accent-soft: rgba(79, 70, 229, 0.1);
  --zmm-danger: #dc2626;
  --zmm-danger-bg: rgba(220, 38, 38, 0.07);
  --zmm-danger-border: rgba(220, 38, 38, 0.22);
  --zmm-warn: #b45309;
  --zmm-warn-bg: rgba(217, 119, 6, 0.08);
  --zmm-warn-border: rgba(217, 119, 6, 0.24);
  --zmm-info: #2563eb;
  --zmm-info-bg: rgba(37, 99, 235, 0.08);
  --zmm-info-border: rgba(37, 99, 235, 0.22);
  --zmm-success: #16a34a;

  --zmm-code-bg: rgba(15, 23, 42, 0.055);
  --zmm-code-block-bg: #f8fafc;
  --zmm-code-header-bg: rgba(15, 23, 42, 0.03);
  --zmm-table-head-bg: rgba(15, 23, 42, 0.03);
  --zmm-mark-bg: rgba(250, 204, 21, 0.34);
  --zmm-tok-kw: #7c3aed;
  --zmm-tok-str: #15803d;
  --zmm-tok-num: #c2410c;
  --zmm-tok-com: #64748b;
  --zmm-tok-fn: #1d4ed8;
  --zmm-tok-key: #0f766e;
  --zmm-tok-op: #be123c;
  --zmm-scrollbar: rgba(15, 23, 42, 0.22);

  --zmm-shadow-card: 0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 12px rgba(15, 23, 42, 0.05);
  --zmm-shadow-hover: 0 2px 6px rgba(15, 23, 42, 0.06), 0 10px 24px rgba(15, 23, 42, 0.1);
  --zmm-shadow-pill: 0 2px 8px rgba(15, 23, 42, 0.1), 0 0 0 1px var(--zmm-border);
  --zmm-shadow-modal: 0 24px 64px rgba(15, 23, 42, 0.24), 0 0 0 1px rgba(15, 23, 42, 0.08);

  --zmm-radius-card: 12px;
  --zmm-radius-sm: 6px;
  --zmm-radius-xs: 4px;
  --zmm-ease: cubic-bezier(0.2, 0, 0, 1);
}

@media (prefers-color-scheme: dark) {
  .zmm-overlay-root:not([data-zmm-theme="light"]),
  .zmm-split-backdrop:not([data-zmm-theme="light"]),
  .zmm-lightbox:not([data-zmm-theme="light"]) {
    --zmm-surface: rgba(30, 32, 37, 0.96);
    --zmm-surface-solid: #1e2025;
    --zmm-surface-hover: #252830;
    --zmm-surface-subtle: #262932;
    --zmm-surface-muted: #2e323d;
    --zmm-border: rgba(255, 255, 255, 0.09);
    --zmm-border-strong: rgba(255, 255, 255, 0.17);

    --zmm-text: #eceef2;
    --zmm-text-secondary: #a1a7b5;
    --zmm-text-muted: #7a8190;

    --zmm-accent: #818cf8;
    --zmm-accent-soft: rgba(129, 140, 248, 0.16);
    --zmm-danger: #f87171;
    --zmm-danger-bg: rgba(248, 113, 113, 0.12);
    --zmm-danger-border: rgba(248, 113, 113, 0.28);
    --zmm-warn: #fbbf24;
    --zmm-warn-bg: rgba(251, 191, 36, 0.11);
    --zmm-warn-border: rgba(251, 191, 36, 0.26);
    --zmm-info: #60a5fa;
    --zmm-info-bg: rgba(96, 165, 250, 0.12);
    --zmm-info-border: rgba(96, 165, 250, 0.26);
    --zmm-success: #4ade80;

    --zmm-code-bg: rgba(255, 255, 255, 0.085);
    --zmm-code-block-bg: #16181d;
    --zmm-code-header-bg: rgba(255, 255, 255, 0.04);
    --zmm-table-head-bg: rgba(255, 255, 255, 0.04);
    --zmm-mark-bg: rgba(250, 204, 21, 0.24);
    --zmm-tok-kw: #c4b5fd;
    --zmm-tok-str: #86efac;
    --zmm-tok-num: #fdba74;
    --zmm-tok-com: #7c8596;
    --zmm-tok-fn: #93c5fd;
    --zmm-tok-key: #5eead4;
    --zmm-tok-op: #fda4af;
    --zmm-scrollbar: rgba(255, 255, 255, 0.22);

    --zmm-shadow-card: 0 1px 3px rgba(0, 0, 0, 0.28), 0 6px 18px rgba(0, 0, 0, 0.24);
    --zmm-shadow-hover: 0 4px 10px rgba(0, 0, 0, 0.34), 0 14px 30px rgba(0, 0, 0, 0.36);
    --zmm-shadow-pill: 0 4px 14px rgba(0, 0, 0, 0.4), 0 0 0 1px var(--zmm-border-strong);
    --zmm-shadow-modal: 0 28px 80px rgba(0, 0, 0, 0.62), 0 0 0 1px rgba(255, 255, 255, 0.1);
  }
}

.zmm-overlay-root[data-zmm-theme="dark"],
.zmm-split-backdrop[data-zmm-theme="dark"],
.zmm-lightbox[data-zmm-theme="dark"] {
  --zmm-surface: rgba(30, 32, 37, 0.96);
  --zmm-surface-solid: #1e2025;
  --zmm-surface-hover: #252830;
  --zmm-surface-subtle: #262932;
  --zmm-surface-muted: #2e323d;
  --zmm-border: rgba(255, 255, 255, 0.09);
  --zmm-border-strong: rgba(255, 255, 255, 0.17);

  --zmm-text: #eceef2;
  --zmm-text-secondary: #a1a7b5;
  --zmm-text-muted: #7a8190;

  --zmm-accent: #818cf8;
  --zmm-accent-soft: rgba(129, 140, 248, 0.16);
  --zmm-danger: #f87171;
  --zmm-danger-bg: rgba(248, 113, 113, 0.12);
  --zmm-danger-border: rgba(248, 113, 113, 0.28);
  --zmm-warn: #fbbf24;
  --zmm-warn-bg: rgba(251, 191, 36, 0.11);
  --zmm-warn-border: rgba(251, 191, 36, 0.26);
  --zmm-info: #60a5fa;
  --zmm-info-bg: rgba(96, 165, 250, 0.12);
  --zmm-info-border: rgba(96, 165, 250, 0.26);
  --zmm-success: #4ade80;

  --zmm-code-bg: rgba(255, 255, 255, 0.085);
  --zmm-code-block-bg: #16181d;
  --zmm-code-header-bg: rgba(255, 255, 255, 0.04);
  --zmm-table-head-bg: rgba(255, 255, 255, 0.04);
  --zmm-mark-bg: rgba(250, 204, 21, 0.24);
  --zmm-tok-kw: #c4b5fd;
  --zmm-tok-str: #86efac;
  --zmm-tok-num: #fdba74;
  --zmm-tok-com: #7c8596;
  --zmm-tok-fn: #93c5fd;
  --zmm-tok-key: #5eead4;
  --zmm-tok-op: #fda4af;
  --zmm-scrollbar: rgba(255, 255, 255, 0.22);

  --zmm-shadow-card: 0 1px 3px rgba(0, 0, 0, 0.28), 0 6px 18px rgba(0, 0, 0, 0.24);
  --zmm-shadow-hover: 0 4px 10px rgba(0, 0, 0, 0.34), 0 14px 30px rgba(0, 0, 0, 0.36);
  --zmm-shadow-pill: 0 4px 14px rgba(0, 0, 0, 0.4), 0 0 0 1px var(--zmm-border-strong);
  --zmm-shadow-modal: 0 28px 80px rgba(0, 0, 0, 0.62), 0 0 0 1px rgba(255, 255, 255, 0.1);
}

/* ── Viewer Gutter & Overlay Geometry ─────────────────────────────────────── */
.pdfViewer.zmm-viewer {
  --zmm-gutter-width: calc(var(--zmm-card-width, 300px) + 34px);
  padding-inline-start: calc(18px + var(--zmm-gutter-width)) !important;
  padding-inline-end: calc(18px + var(--zmm-gutter-width)) !important;
}

.zmm-overlay-root {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 0;
  overflow: visible;
  pointer-events: none;
  z-index: 90;
}

.zmm-page-overlay {
  position: absolute;
  overflow: visible;
  pointer-events: none;
}

/* ── Smooth Cubic Bézier Leader Lines ─────────────────────────────────────── */
.zmm-line-layer {
  position: absolute;
  inset: 0 auto auto 0;
  overflow: visible;
  pointer-events: none;
}

.zmm-line {
  fill: none;
  stroke-width: 1.25;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: .46;
  vector-effect: non-scaling-stroke;
  transition: opacity .16s var(--zmm-ease), stroke-width .16s var(--zmm-ease), filter .16s var(--zmm-ease);
}

.zmm-line-dot {
  stroke: var(--zmm-surface-solid);
  stroke-width: 1.25;
  opacity: .85;
  vector-effect: non-scaling-stroke;
  transition: opacity .16s var(--zmm-ease), filter .16s var(--zmm-ease), r .16s var(--zmm-ease);
}

.zmm-line.zmm-hovered {
  stroke-width: 1.85;
  opacity: .96;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, .2));
}

.zmm-line-dot.zmm-hovered {
  opacity: 1;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, .28));
}

[data-annotation-id].zmm-native-hover {
  filter: brightness(.9) saturate(1.22) drop-shadow(0 1px 1.5px rgba(0, 0, 0, .28));
  scale: 1.018;
  transform-box: fill-box;
  transform-origin: center;
  transition: filter .14s ease, scale .14s ease;
}

/* ── Margin Columns & Overflow Pill ───────────────────────────────────────── */
.zmm-card-layer {
  position: absolute;
  inset: 0;
  overflow: visible;
  pointer-events: none;
}

.zmm-margin-column {
  position: absolute;
  top: 0;
  width: var(--zmm-card-width, 300px);
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.zmm-margin-column-left {
  right: calc(100% + 18px);
}

.zmm-margin-column-right {
  left: calc(100% + 18px);
}

.zmm-margin-scrollport {
  position: absolute;
  inset: 0;
  overflow: visible;
  pointer-events: none;
  scrollbar-width: thin;
  scrollbar-color: var(--zmm-scrollbar) transparent;
}

.zmm-margin-content {
  position: relative;
  width: 100%;
  min-height: 100%;
  pointer-events: none;
}

.zmm-margin-expanded .zmm-margin-scrollport {
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  pointer-events: auto;
}

.zmm-margin-toggle {
  position: absolute;
  left: 0;
  z-index: 5;
  box-sizing: border-box;
  width: 100%;
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--zmm-border-strong);
  border-radius: 999px;
  background: var(--zmm-surface);
  backdrop-filter: blur(8px);
  color: var(--zmm-text-secondary);
  box-shadow: var(--zmm-shadow-card);
  font: 500 12px/30px var(--zmm-font-sans);
  letter-spacing: -0.01em;
  cursor: pointer;
  pointer-events: auto;
  transition: background-color .15s var(--zmm-ease), color .15s var(--zmm-ease), border-color .15s var(--zmm-ease), box-shadow .15s var(--zmm-ease);
}

.zmm-margin-toggle:hover {
  background: var(--zmm-surface-hover);
  color: var(--zmm-text);
  border-color: var(--zmm-border-strong);
  box-shadow: var(--zmm-shadow-hover);
}

.zmm-margin-toggle[hidden] {
  display: none;
}

/* ── Margin Card (Modern Minimalist) ──────────────────────────────────────── */
.zmm-card {
  position: absolute;
  box-sizing: border-box;
  width: var(--zmm-card-width, 300px);
  min-height: 40px;
  padding: 10px 13px;
  border: 1px solid var(--zmm-border);
  border-radius: var(--zmm-radius-card);
  background: color-mix(in srgb, var(--zmm-surface) 97%, var(--zmm-color, #ffd400) 3%);
  color: var(--zmm-text);
  box-shadow: var(--zmm-shadow-card);
  font: var(--zmm-preview-font-size, 13px)/1.55 var(--zmm-font-sans);
  pointer-events: auto;
  transition: border-color .16s var(--zmm-ease), box-shadow .16s var(--zmm-ease), background-color .16s var(--zmm-ease);
}

.zmm-card-right {
  padding-left: 16px;
  transform-origin: left center;
}

.zmm-card-left {
  padding-right: 16px;
  transform-origin: right center;
}

.zmm-card-accent {
  position: absolute;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 999px;
  background: var(--zmm-color, #ffd400);
  opacity: .78;
  pointer-events: none;
  transition: opacity .16s var(--zmm-ease), top .16s var(--zmm-ease), bottom .16s var(--zmm-ease);
}

.zmm-card-right .zmm-card-accent {
  left: 6px;
}

.zmm-card-left .zmm-card-accent {
  right: 6px;
}

.zmm-margin-column .zmm-card {
  right: auto;
  left: 0;
}

.zmm-card.zmm-overflow-hidden,
.zmm-card.zmm-filtered {
  display: none;
}

.zmm-card:hover,
.zmm-card.zmm-hovered,
.zmm-card.zmm-active {
  background: var(--zmm-surface-hover);
  border-color: color-mix(in srgb, var(--zmm-color, #ffd400) 42%, var(--zmm-border-strong));
  box-shadow: var(--zmm-shadow-hover);
}

.zmm-card:hover .zmm-card-accent,
.zmm-card.zmm-hovered .zmm-card-accent,
.zmm-card.zmm-active .zmm-card-accent,
.zmm-card.zmm-editing .zmm-card-accent {
  opacity: 1;
  top: 7px;
  bottom: 7px;
}

.zmm-card.zmm-hovered {
  z-index: 4;
}

.zmm-card.zmm-editing {
  z-index: 6;
  background: var(--zmm-surface-solid);
  border-color: color-mix(in srgb, var(--zmm-color, #ffd400) 58%, var(--zmm-accent));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--zmm-color, #ffd400) 14%, transparent), var(--zmm-shadow-hover);
}

.zmm-card.zmm-drop-active,
.zmm-split-edit-pane.zmm-drop-active {
  outline: 2px dashed var(--zmm-accent);
  outline-offset: -3px;
  background: color-mix(in srgb, var(--zmm-surface-solid) 94%, var(--zmm-accent) 6%);
}

/* ── Floating Hover Action Pill ───────────────────────────────────────────── */
.zmm-card-actions {
  position: absolute;
  top: -11px;
  right: 10px;
  z-index: 8;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  background: var(--zmm-surface-solid);
  box-shadow: var(--zmm-shadow-pill);
  opacity: 0;
  pointer-events: none;
  transform: translateY(2px);
  transition: opacity .15s var(--zmm-ease), transform .15s var(--zmm-ease);
}

.zmm-card:hover .zmm-card-actions,
.zmm-card.zmm-hovered .zmm-card-actions,
.zmm-card:focus-within .zmm-card-actions,
.zmm-card.zmm-preview-pinned .zmm-card-actions {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0);
}

.zmm-card.zmm-editing .zmm-card-actions {
  display: none;
}

.zmm-action-btn,
.zmm-tool-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--zmm-text-secondary);
  cursor: pointer;
  transition: background-color .12s var(--zmm-ease), color .12s var(--zmm-ease);
}

.zmm-tool-btn {
  border-radius: var(--zmm-radius-xs);
  width: 24px;
  height: 24px;
}

.zmm-action-btn:hover,
.zmm-tool-btn:hover {
  background: var(--zmm-surface-muted);
  color: var(--zmm-text);
}

.zmm-action-btn.zmm-active,
.zmm-tool-btn.zmm-active {
  background: var(--zmm-accent-soft);
  color: var(--zmm-accent);
}

.zmm-action-btn.zmm-copied {
  color: var(--zmm-success);
}

.zmm-action-btn[hidden],
.zmm-tool-btn[hidden] {
  display: none;
}

.zmm-tool-btn-primary {
  background: var(--zmm-accent);
  color: #ffffff;
}

.zmm-tool-btn-primary:hover {
  background: color-mix(in srgb, var(--zmm-accent) 88%, #000000);
  color: #ffffff;
}

.zmm-icon {
  display: block;
  flex-shrink: 0;
  pointer-events: none;
}

/* ── Inline Editing Toolbar ───────────────────────────────────────────────── */
.zmm-inline-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  margin: -3px -4px 6px;
  padding: 0 2px 6px;
  border-bottom: 1px solid var(--zmm-border);
}

.zmm-inline-toolbar-group {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

/* ── Banners (Conflict / Error / Stale / Image Status) ────────────────────── */
.zmm-card-banners,
.zmm-split-banners {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 6px;
}

.zmm-card-banners[hidden],
.zmm-split-banners[hidden] {
  display: none;
}

.zmm-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 8px;
  border-radius: var(--zmm-radius-sm);
  border: 1px solid var(--zmm-border);
  font-size: 11.5px;
  line-height: 1.4;
}

.zmm-banner-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.zmm-banner-error {
  background: var(--zmm-danger-bg);
  border-color: var(--zmm-danger-border);
  color: var(--zmm-danger);
}

.zmm-banner-warn {
  background: var(--zmm-warn-bg);
  border-color: var(--zmm-warn-border);
  color: var(--zmm-warn);
}

.zmm-banner-info {
  background: var(--zmm-info-bg);
  border-color: var(--zmm-info-border);
  color: var(--zmm-info);
}

.zmm-banner-btn {
  padding: 2px 8px;
  border: 1px solid var(--zmm-border-strong);
  border-radius: var(--zmm-radius-xs);
  background: var(--zmm-surface-solid);
  color: var(--zmm-text);
  font: 500 11px/1.4 var(--zmm-font-sans);
  cursor: pointer;
  transition: background-color .12s var(--zmm-ease);
}

.zmm-banner-btn:hover {
  background: var(--zmm-surface-muted);
}

.zmm-banner-btn-primary {
  border-color: transparent;
  background: var(--zmm-accent);
  color: #ffffff;
}

.zmm-banner-btn-primary:hover {
  background: color-mix(in srgb, var(--zmm-accent) 88%, #000000);
}

.zmm-conflict-banner {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 9px;
  border-radius: var(--zmm-radius-sm);
  border: 1px solid var(--zmm-warn-border);
  background: var(--zmm-warn-bg);
  color: var(--zmm-text);
  font-size: 11.5px;
}

.zmm-conflict-head {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--zmm-warn);
}

.zmm-conflict-head strong {
  font-weight: 600;
  font-size: 11.5px;
}

.zmm-conflict-compact {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.zmm-conflict-row {
  display: grid;
  grid-template-columns: 44px 1fr;
  gap: 6px;
  align-items: baseline;
  font-size: 11px;
}

.zmm-conflict-label {
  color: var(--zmm-text-muted);
  font-weight: 500;
}

.zmm-conflict-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 5px;
  border-radius: 3px;
  background: var(--zmm-surface-solid);
  border: 1px solid var(--zmm-border);
  color: var(--zmm-text);
}

.zmm-conflict-versions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.zmm-conflict-col {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.zmm-conflict-snippet {
  margin: 0;
  padding: 6px 8px;
  max-height: 84px;
  overflow: auto;
  border-radius: var(--zmm-radius-xs);
  border: 1px solid var(--zmm-border);
  background: var(--zmm-surface-solid);
  color: var(--zmm-text);
  font: 11px/1.45 var(--zmm-font-mono);
  white-space: pre-wrap;
  word-break: break-word;
}

.zmm-conflict-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

/* ── Card Preview Surface & Academic Prose Typography ─────────────────────── */
.zmm-card-preview {
  display: block;
  box-sizing: border-box;
  width: 100%;
  max-height: 7.8em;
  margin: 0;
  padding: 1px 2px;
  overflow: hidden;
  border-radius: var(--zmm-radius-xs);
  background: transparent;
  color: inherit;
  font-size: inherit;
  line-height: 1.55;
  text-align: start;
  overflow-wrap: anywhere;
  cursor: text;
  mask-image: none;
}

.zmm-card-preview.zmm-preview-truncated:not(.zmm-preview-expanded) {
  mask-image: linear-gradient(to bottom, #000 calc(100% - 1.35em), transparent 100%);
}

.zmm-card-preview.zmm-preview-expanded:not(.zmm-measuring-collapsed) {
  max-height: none;
  overflow: visible;
  mask-image: none;
}

.zmm-card-preview.zmm-measuring-collapsed {
  max-height: 7.8em !important;
  overflow: hidden !important;
  white-space: normal !important;
  mask-image: none !important;
}

.zmm-card-preview.zmm-empty-preview,
.zmm-split-preview.zmm-empty-preview {
  color: var(--zmm-text-muted);
  font-style: italic;
}

.zmm-prose p {
  margin: .42em 0;
}

.zmm-prose > :first-child {
  margin-top: 0;
}

.zmm-prose > :last-child {
  margin-bottom: 0;
}

.zmm-prose h1,
.zmm-prose h2,
.zmm-prose h3,
.zmm-prose h4,
.zmm-prose h5,
.zmm-prose h6 {
  margin: .55em 0 .3em;
  font-size: 1em;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1.3;
  color: var(--zmm-text);
}

.zmm-compact-headings .zmm-prose h1 { font-size: 1.24em; }
.zmm-compact-headings .zmm-prose h2 { font-size: 1.15em; }
.zmm-compact-headings .zmm-prose h3 { font-size: 1.08em; }

.zmm-prose strong {
  font-weight: 600;
  color: var(--zmm-text);
}

.zmm-prose mark {
  padding: 0 .25em;
  border-radius: 3px;
  background: var(--zmm-mark-bg);
  color: inherit;
}

.zmm-prose ul,
.zmm-prose ol {
  margin: .38em 0;
  padding-inline-start: 1.35em;
}

.zmm-prose li + li {
  margin-top: .2em;
}

.zmm-prose li.zmm-task-item {
  list-style: none;
  margin-inline-start: -1.35em;
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.zmm-prose li.zmm-task-item > p {
  margin: 0;
}

.zmm-prose .zmm-task-checkbox {
  appearance: none;
  -webkit-appearance: none;
  flex: 0 0 14px;
  width: 14px;
  height: 14px;
  margin: 3px 0 0;
  border: 1.5px solid var(--zmm-border-strong);
  border-radius: 4px;
  background: var(--zmm-surface-solid);
  cursor: pointer;
  position: relative;
  transition: background-color .12s var(--zmm-ease), border-color .12s var(--zmm-ease);
}

.zmm-prose .zmm-task-checkbox:hover:not(:disabled) {
  border-color: var(--zmm-accent);
}

.zmm-prose .zmm-task-checkbox:checked {
  background: var(--zmm-accent);
  border-color: var(--zmm-accent);
}

.zmm-prose .zmm-task-checkbox:checked::after {
  content: "";
  position: absolute;
  left: 3.5px;
  top: 1px;
  width: 4px;
  height: 7px;
  border: solid #ffffff;
  border-width: 0 1.7px 1.7px 0;
  transform: rotate(45deg);
}

.zmm-prose .zmm-task-checkbox:disabled {
  opacity: .55;
  cursor: default;
}

.zmm-prose li.zmm-task-checked {
  color: var(--zmm-text-muted);
  text-decoration: line-through;
  text-decoration-color: color-mix(in srgb, var(--zmm-text-muted) 65%, transparent);
}

.zmm-prose blockquote {
  margin: .45em 0;
  padding: .25em .75em;
  border-inline-start: 2.5px solid var(--zmm-border-strong);
  border-radius: 0 var(--zmm-radius-xs) var(--zmm-radius-xs) 0;
  background: var(--zmm-surface-subtle);
  color: var(--zmm-text-secondary);
}

.zmm-prose hr {
  height: 1px;
  margin: .75em 0;
  border: 0;
  background: var(--zmm-border);
}

.zmm-prose code {
  font-family: var(--zmm-font-mono);
  font-size: .88em;
  padding: .12em .38em;
  border-radius: 4px;
  background: var(--zmm-code-bg);
  color: var(--zmm-text);
}

.zmm-code-block {
  margin: .5em 0;
  border: 1px solid var(--zmm-border);
  border-radius: var(--zmm-radius-sm);
  background: var(--zmm-code-block-bg);
  overflow: hidden;
}

.zmm-code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 3px 8px;
  border-bottom: 1px solid var(--zmm-border);
  background: var(--zmm-code-header-bg);
  font: 500 10.5px/1.4 var(--zmm-font-sans);
  color: var(--zmm-text-muted);
}

.zmm-code-lang {
  text-transform: uppercase;
  letter-spacing: 0.04em;
  font-size: 10px;
}

.zmm-code-copy {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 5px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--zmm-text-secondary);
  font: inherit;
  cursor: pointer;
  transition: background-color .12s var(--zmm-ease), color .12s var(--zmm-ease);
}

.zmm-code-copy:hover {
  background: var(--zmm-surface-muted);
  color: var(--zmm-text);
}

.zmm-code-copy.zmm-copied {
  color: var(--zmm-success);
}

.zmm-prose pre {
  max-width: 100%;
  margin: 0;
  padding: .55em .7em;
  overflow-x: auto;
  background: transparent;
  font-family: var(--zmm-font-mono);
  font-size: .86em;
  line-height: 1.5;
  scrollbar-width: thin;
  scrollbar-color: var(--zmm-scrollbar) transparent;
}

.zmm-prose pre code {
  padding: 0;
  border-radius: 0;
  background: transparent;
  font-size: inherit;
}

.zmm-tok-kw { color: var(--zmm-tok-kw); font-weight: 500; }
.zmm-tok-str { color: var(--zmm-tok-str); }
.zmm-tok-num { color: var(--zmm-tok-num); }
.zmm-tok-com { color: var(--zmm-tok-com); font-style: italic; }
.zmm-tok-fn { color: var(--zmm-tok-fn); }
.zmm-tok-key { color: var(--zmm-tok-key); }
.zmm-tok-op { color: var(--zmm-tok-op); }

.zmm-table-wrap {
  max-width: 100%;
  margin: .5em 0;
  overflow-x: auto;
  border: 1px solid var(--zmm-border);
  border-radius: var(--zmm-radius-sm);
  scrollbar-width: thin;
  scrollbar-color: var(--zmm-scrollbar) transparent;
}

.zmm-prose table {
  width: 100%;
  border-collapse: collapse;
  font-size: .92em;
  line-height: 1.4;
}

.zmm-prose th,
.zmm-prose td {
  padding: 5px 8px;
  text-align: left;
  border-bottom: 1px solid var(--zmm-border);
}

.zmm-prose tr:last-child td {
  border-bottom: 0;
}

.zmm-prose th {
  background: var(--zmm-table-head-bg);
  font-weight: 600;
  color: var(--zmm-text);
}

.zmm-prose .katex {
  font-size: var(--zmm-math-font-size, 14px);
}

.zmm-prose .katex-display {
  max-width: 100%;
  margin: .45em 0;
  padding: 2px 0;
  overflow-x: auto;
  overflow-y: hidden;
  text-align: left;
  scrollbar-width: thin;
  scrollbar-color: var(--zmm-scrollbar) transparent;
}

.zmm-prose a {
  color: var(--zmm-accent);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--zmm-accent) 40%, transparent);
  text-decoration-thickness: 1px;
  text-underline-offset: 2px;
}

.zmm-prose a:hover {
  text-decoration-color: var(--zmm-accent);
}

/* ── Images in Preview ────────────────────────────────────────────────────── */
.zmm-image-figure {
  margin: .5em 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.zmm-preview-image {
  display: block;
  max-width: 100%;
  max-height: 240px;
  width: auto;
  height: auto;
  object-fit: contain;
  border-radius: 8px;
  border: 1px solid var(--zmm-border);
  background: var(--zmm-surface-subtle);
  cursor: zoom-in;
  transition: transform .16s var(--zmm-ease), box-shadow .16s var(--zmm-ease);
}

.zmm-split-preview .zmm-preview-image {
  max-height: 360px;
}

.zmm-preview-image:hover {
  box-shadow: var(--zmm-shadow-card);
}

.zmm-image-caption {
  font-size: 11px;
  color: var(--zmm-text-muted);
}

.zmm-image-skeleton {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 64px;
  padding: 10px;
  border-radius: 8px;
  border: 1px dashed var(--zmm-border-strong);
  background: var(--zmm-surface-subtle);
  color: var(--zmm-text-muted);
  font-size: 11.5px;
}

.zmm-image-figure.zmm-image-error {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid var(--zmm-danger-border);
  background: var(--zmm-danger-bg);
  color: var(--zmm-danger);
  font-size: 11.5px;
}

.zmm-image-retry {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  padding: 2px 7px;
  border: 1px solid var(--zmm-danger-border);
  border-radius: var(--zmm-radius-xs);
  background: var(--zmm-surface-solid);
  color: var(--zmm-text);
  font: 500 11px/1.4 var(--zmm-font-sans);
  cursor: pointer;
}

.zmm-image-retry:hover {
  background: var(--zmm-surface-muted);
}

.zmm-image-blocked {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--zmm-border);
  background: var(--zmm-surface-subtle);
  color: var(--zmm-text-muted);
  font-size: 11px;
}

.zmm-image-blocked::before {
  content: "外链图片已拦截 · ";
}

/* ── Inline Editor & Thumbnail Strip ──────────────────────────────────────── */
.zmm-editor-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.zmm-card-editor {
  display: block;
  box-sizing: border-box;
  width: 100%;
  min-height: 48px;
  max-height: 340px;
  margin: 0;
  padding: 5px 6px;
  resize: none;
  overflow-y: auto;
  border: 1px solid var(--zmm-border);
  border-radius: var(--zmm-radius-sm);
  outline: none;
  background: var(--zmm-surface-subtle);
  color: var(--zmm-text);
  font: var(--zmm-preview-font-size, 13px)/1.5 var(--zmm-font-sans);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  cursor: text;
  scrollbar-width: thin;
  scrollbar-color: var(--zmm-scrollbar) transparent;
  -moz-user-select: text !important;
  user-select: text !important;
}

.zmm-card-editor:focus {
  border-color: color-mix(in srgb, var(--zmm-color, #ffd400) 50%, var(--zmm-accent));
  background: var(--zmm-surface-solid);
}

.zmm-card-editor[readonly] {
  cursor: default;
}

.zmm-card-editor::placeholder,
.zmm-split-textarea::placeholder {
  color: var(--zmm-text-muted);
}

/* PDF.js/Zotero selection rules can make a real DOM Range effectively
   invisible. Keep the editor's native selection visibly distinct. */
.zmm-card-editor::selection,
.zmm-split-textarea::selection {
  background: Highlight !important;
  color: HighlightText !important;
  text-shadow: none !important;
}

.zmm-card-editor::-moz-selection,
.zmm-split-textarea::-moz-selection {
  background: Highlight !important;
  color: HighlightText !important;
  text-shadow: none !important;
}

.zmm-thumb-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 2px;
}

.zmm-thumb-strip[hidden] {
  display: none;
}

.zmm-thumb-item {
  position: relative;
  width: 44px;
  height: 44px;
  border-radius: var(--zmm-radius-sm);
  border: 1px solid var(--zmm-border);
  background: var(--zmm-surface-subtle);
  overflow: visible;
}

.zmm-thumb-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  border-radius: calc(var(--zmm-radius-sm) - 1px);
  background: transparent;
  color: var(--zmm-text-muted);
  overflow: hidden;
  cursor: zoom-in;
}

.zmm-thumb-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.zmm-thumb-remove {
  position: absolute;
  top: -5px;
  right: -5px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: 1px solid var(--zmm-border-strong);
  border-radius: 999px;
  background: var(--zmm-surface-solid);
  color: var(--zmm-text-secondary);
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(0, 0, 0, .18);
}

.zmm-thumb-remove:hover {
  background: var(--zmm-danger);
  border-color: var(--zmm-danger);
  color: #ffffff;
}

.zmm-card .zmm-preview-hidden,
.zmm-card .zmm-editor-hidden {
  display: none;
}

/* ── Low Zoom Compaction ──────────────────────────────────────────────────── */
.zmm-low-zoom .zmm-card:not(.zmm-editing) {
  min-height: 0;
  padding-top: 6px;
  padding-bottom: 6px;
}

.zmm-low-zoom .zmm-card:not(.zmm-editing) .zmm-card-preview {
  display: block;
  max-height: 1.5em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  mask-image: none;
}

.zmm-low-zoom .zmm-card.zmm-preview-open .zmm-card-preview {
  max-height: none !important;
  overflow: visible !important;
  white-space: normal !important;
  mask-image: none !important;
}

/* ── Minimalist Footer (Hidden When Empty) ────────────────────────────────── */
.zmm-card-footer {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  min-height: 16px;
  margin-top: 4px;
}

.zmm-card-footer:has(.zmm-save-state:empty) {
  display: none;
}

.zmm-save-state {
  color: var(--zmm-text-muted);
  font-size: 10.5px;
  line-height: 1.3;
}

.zmm-save-state[data-error="true"] {
  color: var(--zmm-danger);
}

/* ── Split-Screen Modal Editor (Option B) ─────────────────────────────────── */
.zmm-split-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 17, 23, 0.48);
  backdrop-filter: blur(6px);
  font-family: var(--zmm-font-sans);
}

.zmm-split-modal {
  display: flex;
  flex-direction: column;
  width: min(940px, 92vw);
  height: min(680px, 84vh);
  border-radius: 14px;
  border: 1px solid var(--zmm-border-strong);
  background: var(--zmm-surface-solid);
  color: var(--zmm-text);
  box-shadow: var(--zmm-shadow-modal);
  overflow: hidden;
  outline: none;
}

.zmm-split-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--zmm-border);
  background: var(--zmm-surface-subtle);
  flex-shrink: 0;
}

.zmm-split-meta {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.zmm-split-color-dot {
  width: 9px;
  height: 9px;
  border-radius: 999px;
  background: var(--zmm-color, #ffd400);
  flex-shrink: 0;
}

.zmm-split-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--zmm-text);
  white-space: nowrap;
}

.zmm-split-status {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--zmm-surface-muted);
  color: var(--zmm-text-muted);
  font-size: 11px;
  white-space: nowrap;
}

.zmm-split-status[data-status="error"],
.zmm-split-status[data-status="conflict"] {
  background: var(--zmm-danger-bg);
  color: var(--zmm-danger);
}

.zmm-split-status[data-status="saving"] {
  background: var(--zmm-accent-soft);
  color: var(--zmm-accent);
}

.zmm-format-toolbar {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: var(--zmm-radius-sm);
  background: var(--zmm-surface-solid);
  border: 1px solid var(--zmm-border);
}

.zmm-split-right-controls {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.zmm-segmented {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 8px;
  background: var(--zmm-surface-muted);
}

.zmm-segmented-btn {
  padding: 3px 9px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--zmm-text-secondary);
  font: 500 11.5px/1.4 var(--zmm-font-sans);
  cursor: pointer;
  transition: background-color .14s var(--zmm-ease), color .14s var(--zmm-ease), box-shadow .14s var(--zmm-ease);
}

.zmm-segmented-btn:hover {
  color: var(--zmm-text);
}

.zmm-segmented-btn.zmm-active {
  background: var(--zmm-surface-solid);
  color: var(--zmm-text);
  box-shadow: 0 1px 2px rgba(0, 0, 0, .08);
}

.zmm-split-done-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--zmm-border);
  border-radius: 8px;
  background: var(--zmm-surface-solid);
  color: var(--zmm-text-secondary);
  cursor: pointer;
}

.zmm-split-done-btn:hover {
  background: var(--zmm-surface-muted);
  color: var(--zmm-text);
}

.zmm-split-banners {
  padding: 8px 14px 0;
  margin-bottom: 0;
}

.zmm-split-body {
  flex: 1;
  min-height: 0;
  display: flex;
}

.zmm-split-pane {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.zmm-split-pane[hidden] {
  display: none;
}

.zmm-split-edit-pane {
  padding: 14px 16px;
  gap: 10px;
}

.zmm-split-modal[data-mode="split"] .zmm-split-edit-pane {
  border-right: 1px solid var(--zmm-border);
}

.zmm-split-textarea {
  flex: 1;
  min-height: 0;
  width: 100%;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  border: 0;
  outline: none;
  resize: none;
  background: transparent;
  color: var(--zmm-text);
  font: 14px/1.65 var(--zmm-font-sans);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  scrollbar-width: thin;
  scrollbar-color: var(--zmm-scrollbar) transparent;
  -moz-user-select: text !important;
  user-select: text !important;
}

.zmm-split-preview-pane {
  padding: 16px 20px;
  overflow-y: auto;
  background: var(--zmm-surface-subtle);
  scrollbar-width: thin;
  scrollbar-color: var(--zmm-scrollbar) transparent;
}

.zmm-split-preview {
  font-size: var(--zmm-preview-font-size, 14px);
  line-height: 1.65;
  color: var(--zmm-text);
}

/* ── Image Lightbox ───────────────────────────────────────────────────────── */
.zmm-lightbox {
  position: fixed;
  inset: 0;
  z-index: 10100;
  display: flex;
  flex-direction: column;
  background: rgba(12, 14, 18, 0.84);
  backdrop-filter: blur(10px);
  color: #f4f5f7;
  font-family: var(--zmm-font-sans);
  outline: none;
}

.zmm-lightbox[hidden] {
  display: none;
}

.zmm-lightbox-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  background: linear-gradient(to bottom, rgba(0, 0, 0, .42), transparent);
}

.zmm-lightbox-title {
  font-size: 13px;
  font-weight: 500;
  color: rgba(255, 255, 255, .88);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.zmm-lightbox-controls {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, .1);
  border: 1px solid rgba(255, 255, 255, .14);
}

.zmm-lightbox-zoom {
  min-width: 42px;
  text-align: center;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, .85);
}

.zmm-lightbox-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: rgba(255, 255, 255, .88);
  cursor: pointer;
  transition: background-color .14s ease;
}

.zmm-lightbox-btn:hover {
  background: rgba(255, 255, 255, .18);
  color: #ffffff;
}

.zmm-lightbox-stage {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 20px;
}

.zmm-lightbox-image {
  max-width: 88vw;
  max-height: 82vh;
  object-fit: contain;
  border-radius: 8px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, .5);
  cursor: grab;
  user-select: none;
  transition: transform .08s ease-out;
}

.zmm-lightbox-image.zmm-dragging {
  cursor: grabbing;
  transition: none;
}

@media (prefers-reduced-motion: reduce) {
  .zmm-card,
  .zmm-card-accent,
  .zmm-card-actions,
  .zmm-line,
  .zmm-line-dot,
  .zmm-margin-toggle,
  .zmm-lightbox-image {
    transition: none !important;
  }
}
`;

export const TOOLBAR_STYLES = `
.zmm-toolbar-toggle svg {
  width: 20px;
  height: 20px;
  pointer-events: none;
}
.zmm-toolbar-toggle.active {
  background: color-mix(in srgb, currentColor 13%, transparent) !important;
}
`;
