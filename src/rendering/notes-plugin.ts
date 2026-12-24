import type MarkdownIt from "markdown-it";
import type { TaskRef } from "../core/contracts";

export interface PreviewEnv extends MarkdownIt.Env {
  images: { key: string; alt: string }[];
  tasks: TaskRef[];
  source: string;
  remote: boolean;
}

export const imageURL = /^zmm-att:\/\/([A-Z2-9]{8})$/;

export function notesPlugin(md: MarkdownIt.MarkdownIt): void {
  md.renderer.rules.image = (tokens, index, _, env) => {
    const token = tokens[index];
    const src = String(token.attrGet("src") ?? "");
    const alt = md.utils.escapeHtml(token.content || "图片");
    const key = src.match(imageURL)?.[1];
    if (key) {
      (env as PreviewEnv).images.push({ key, alt: token.content });
      return '<span class="zmm-image-slot">' + alt + "</span>";
    }
    if ((env as PreviewEnv).remote && /^https:\/\/[^/\s]/i.test(src)) {
      return '<img referrerpolicy="no-referrer" src="' + md.utils.escapeHtml(src) + '" alt="' + alt + '">';
    }
    return '<span class="zmm-image-blocked">' + alt + "</span>";
  };

  // Only extend emphasis runs that meet CJK text on one side and punctuation on the other.
  md.inline.ruler.before("emphasis", "zmm_cjk", (state, silent) => {
    if (silent || state.src[state.pos] !== "*") return false;
    const { length } = state.scanDelims(state.pos, true);
    const before = state.src[state.pos - 1] ?? "";
    const after = state.src[state.pos + length] ?? "";
    const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
    const punct = /[“”‘’。，：；？！、（）《》「」【】]/;
    const open = cjk.test(before) && punct.test(after);
    const close = punct.test(before) && cjk.test(after);
    if (!open && !close) return false;
    for (let i = 0; i < length; i++) {
      state.push("text", "", 0).content = "*";
      state.delimiters.push({ marker: 42, length, token: state.tokens.length - 1, end: -1, open, close });
    }
    state.pos += length;
    return true;
  });

  // Academic highlight syntax: ==highlighted text==
  md.inline.ruler.before("emphasis", "zmm_mark", (state, silent) => {
    if (state.src.charCodeAt(state.pos) !== 0x3d || state.src.charCodeAt(state.pos + 1) !== 0x3d) {
      return false;
    }
    const start = state.pos + 2;
    if (start >= state.posMax || state.src[start] === "=" || /\s/.test(state.src[start]!)) {
      return false;
    }
    let close = -1;
    for (let i = start; i + 1 < state.posMax; i++) {
      if (state.src[i] === "\\") { i++; continue; }
      if (state.src.charCodeAt(i) === 0x3d && state.src.charCodeAt(i + 1) === 0x3d) {
        if (!/\s/.test(state.src[i - 1]!)) {
          close = i;
          break;
        }
      }
    }
    if (close < 0) return false;
    if (!silent) {
      const openTok = state.push("mark_open", "mark", 1);
      openTok.markup = "==";
      const oldPosMax = state.posMax;
      state.pos = start;
      state.posMax = close;
      state.md.inline.tokenize(state);
      state.posMax = oldPosMax;
      const closeTok = state.push("mark_close", "mark", -1);
      closeTok.markup = "==";
    }
    state.pos = close + 2;
    return true;
  });

  md.core.ruler.after("inline", "zmm_tasks", state => {
    const env = state.env as PreviewEnv;
    let lines: number[] | undefined;
    for (let i = 2; i < state.tokens.length; i++) {
      const token = state.tokens[i];
      if (token.type !== "inline" || state.tokens[i - 2].type !== "list_item_open"
        || !token.map || !/^\[[ xX]\](?:\s|$)/.test(token.content)) continue;
      const first = token.children?.[0];
      if (!first || first.type !== "text" || !first.content.startsWith(token.content.slice(0, 3))) continue;
      if (!lines) {
        lines = [0];
        for (const match of env.source.matchAll(/\r\n?|\n/g)) lines.push(match.index! + match[0].length);
      }
      const line = token.map[0];
      const raw = env.source.slice(lines[line], lines[line + 1]);
      const match = raw.match(/(?:^|[\s>])(?:[-+*]|\d+[.)])[ \t]+\[[ xX]\](?=\s|$)/);
      if (!match) continue;
      const offset = lines[line] + match.index! + match[0].length - 2;
      const checked = token.content[1] !== " ";
      env.tasks.push({ offset, checked });
      first.content = first.content.slice(3);
      const slot = new state.Token("zmm_task", "span", 0);
      slot.content = checked ? "☑" : "☐";
      token.children!.unshift(slot);
    }
  });
  md.renderer.rules.zmm_task = (tokens, i) => '<span class="zmm-task-slot">' + tokens[i].content + '</span>';
}
