import createDOMPurify from "dompurify";
import { highlightCode } from "./code-highlight";
import { mathPlugin, plainMath } from "./math-plugin";
import MarkdownIt from "markdown-it";
import { notesPlugin, imageURL, type PreviewEnv } from "./notes-plugin";

import type { RenderOptions, Preview } from "../core/contracts";
export type { RenderOptions } from "../core/contracts";

export interface RenderingPreferences extends RenderOptions {
  cardWidth: number;
  previewFontSize: number;
  mathScale: number;
  compactHeadings: boolean;
}

const MAX_CACHE_ENTRIES = 200;
const MAX_CACHE_SOURCE_LENGTH = 12_000;
const renderedCache = new Map<string, Preview>();
const purifiers = new WeakMap<Window, ReturnType<typeof createDOMPurify>>();
const parsers = new Map<string, MarkdownIt.MarkdownIt>();

export function renderMarkdown(source: string, doc: Document, options: RenderOptions): string {
  return renderPreview(source, doc, options).html;
}

export function renderPreview(source: string, doc: Document, options: RenderOptions): Preview {
  const breaks = options.breaks !== false;
  const remote = options.allowRemoteImages === true;
  const key = [options.markdown, options.latex, breaks, remote].join(",") + "\n" + source;
  const cached = renderedCache.get(key);
  if (cached) {
    renderedCache.delete(key);
    renderedCache.set(key, cached);
    return cached;
  }

  const env: PreviewEnv = { source, remote, images: [], tasks: [] };
  let html: string;
  try {
    if (options.markdown) {
      const parserKey = String(options.latex) + breaks;
      let parser = parsers.get(parserKey);
      if (!parser) {
        parser = createMarkdownParser(options.latex, breaks);
        parsers.set(parserKey, parser);
      }
      html = parser.render(source, env);
    } else {
      html = options.latex ? plainMath(source, wrapPlainText) : wrapPlainText(source);
    }
  } catch {
    env.images.length = env.tasks.length = 0;
    html = '<pre class="zmm-render-fallback">' + escapeHTML(source) + '</pre>';
  }
  const preview = Object.freeze({
    html: sanitizeHTML(html, doc),
    images: Object.freeze(env.images.map(image => Object.freeze(image))),
    tasks: Object.freeze(env.tasks.map(task => Object.freeze(task))),
  });
  if (source.length <= MAX_CACHE_SOURCE_LENGTH && preview.html.length <= 256_000) {
    renderedCache.set(key, preview);
    if (renderedCache.size > MAX_CACHE_ENTRIES) {
      const oldest = renderedCache.keys().next().value;
      if (oldest !== undefined) renderedCache.delete(oldest);
    }
  }
  return preview;
}

export function clearRenderCache(): void {
  renderedCache.clear();
}

function createMarkdownParser(latex: boolean, breaks: boolean): MarkdownIt.MarkdownIt {
  const parser = new MarkdownIt({
    html: false,
    breaks,
    linkify: true,
    typographer: false,
    highlight: highlightCode,
  });
  parser.validateLink = url => imageURL.test(url) || isAllowedLink(url);
  const normalize = parser.normalizeLink.bind(parser);
  parser.normalizeLink = url => imageURL.test(url) ? url : normalize(url);

  const defaultLinkOpen = parser.renderer.rules.link_open;
  parser.renderer.rules.link_open = (tokens, index, renderOptions, env, renderer) => {
    const token = tokens[index];
    if (!isAllowedLink(String(token.attrGet("href") ?? ""))) return "<a>";
    token.attrSet("target", "_blank");
    token.attrSet("rel", "noopener noreferrer");
    return defaultLinkOpen
      ? defaultLinkOpen(tokens, index, renderOptions, env, renderer)
      : renderer.renderToken(tokens, index, renderOptions);
  };

  parser.use(notesPlugin);
  if (latex) parser.use(mathPlugin);
  return parser;
}

function wrapPlainText(source: string): string {
  return `<span class="zmm-plain-text">${escapeHTML(source).replace(/\r?\n/g, "<br>\n")}</span>`;
}

function sanitizeHTML(html: string, doc: Document): string {
  const view = doc.defaultView;
  if (!view) throw new Error("The annotation preview has no DOM window");
  let purifier = purifiers.get(view);
  if (!purifier) {
    purifier = createDOMPurify(view as any);
    purifiers.set(view, purifier);
  }
  const sanitized = purifier.sanitize(`<div>${html}</div>`, {
    ADD_TAGS: ["h1", "h2", "h3", "h4", "h5", "h6"],
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "input", "video", "audio"],
    FORBID_ATTR: ["srcdoc"],
    ALLOW_DATA_ATTR: false,
    RETURN_TRUSTED_TYPE: false,
  });
  return sanitized.startsWith("<div>") && sanitized.endsWith("</div>")
    ? sanitized.slice(5, -6)
    : sanitized;
}

function isAllowedLink(value: string): boolean {
  const normalized = value.trim().replace(/[\u0000-\u0020\u007f]/g, "");
  if (normalized.startsWith("#")) return true;
  const scheme = normalized.match(/^([a-z][a-z\d+.-]*):/i)?.[1]?.toLowerCase();
  return scheme === "http" || scheme === "https" || scheme === "mailto";
}

function escapeHTML(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
