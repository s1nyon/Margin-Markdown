import katex from "katex";
import type MarkdownIt from "markdown-it";

const environment = /^\\begin\{((?:equation|align|gather)\*?|cases|aligned|gathered)\}/;
const LIMIT = 16384;

function opening(source: string, at: number) {
  if (source.startsWith("$$", at)) return { left: "$$", right: "$$", display: true };
  if (source[at] === "$") return { left: "$", right: "$", display: false };
  if (source.startsWith("\\(", at)) return { left: "\\(", right: "\\)", display: false };
  if (source.startsWith("\\[", at)) return { left: "\\[", right: "\\]", display: true };
  if (source.startsWith("\\begin{", at)) {
    const match = source.slice(at, at + 32).match(environment);
    if (match) return { left: match[0], right: "\\end{" + match[1] + "}", display: true };
  }
}

function scan(source: string, at: number, max: number) {
  const pair = opening(source, at);
  if (!pair) return;
  const { left, right, display } = pair;
  const start = at + left.length;
  const limit = Math.min(max, start + LIMIT);
  for (let i = start; i < limit; i++) {
    if (source.startsWith(right, i) && i + right.length <= max) {
      if (left === "$" && (source[i + 1] === "$" || /\d/.test(source[i + 1] ?? ""))) return;
      const end = i + right.length;
      const body = source.slice(start, i).trim();
      if (!body) return;
      const raw = source.slice(at, end);
      return { raw, end, display, tex: left.startsWith("\\begin") ? raw : body };
    }
    if (source[i] === "\\") i++;
    else if (source.charCodeAt(i) === 96 || (source[i] === "\n" && source[i + 1] === "\n")) return;
  }
}

function render(tex: string, displayMode: boolean): string {
  return katex.renderToString(tex, {
    displayMode, output: "htmlAndMathml", throwOnError: false, strict: "ignore",
    trust: false, maxExpand: 1000, maxSize: 20, macros: { "\\bm": "\\boldsymbol{#1}" },
  });
}

export function mathPlugin(md: MarkdownIt.MarkdownIt): void {
  md.inline.ruler.before("escape", "zmm_math", (state, silent) => {
    const match = scan(state.src, state.pos, state.posMax);
    if (!match) return false;
    if (!silent) {
      const token = state.push(match.display ? "zmm_display" : "zmm_math", "math", 0);
      token.content = match.tex;
      token.markup = match.raw;
    }
    state.pos = match.end;
    return true;
  });

  // Read lines through the block parser so list indentation and quote markers stay outside TeX.
  md.block.ruler.before("fence", "zmm_equation", (state, start, end, silent) => {
    const pos = state.bMarks[start] + state.tShift[start];
    const pair = opening(state.src, pos);
    if (!pair?.display || state.sCount[start] - state.blkIndent >= 4) return false;
    for (let line = start; line < end; line++) {
      if (state.isEmpty(line) || state.sCount[line] < state.blkIndent || state.eMarks[line] - pos > LIMIT) break;
      if (!state.src.slice(state.bMarks[line], state.eMarks[line]).trimEnd().endsWith(pair.right)) continue;
      if (line === start && state.src.slice(pos, state.eMarks[line]).trimEnd() === pair.left) continue;
      const body = state.getLines(start, line + 1, state.blkIndent, false).trim();
      const match = scan(body, 0, body.length);
      if (!match || match.end !== body.length) return false;
      if (silent) return true;
      const token = state.push("zmm_display", "math", 0);
      token.map = [start, line + 1];
      token.content = match.tex;
      token.markup = match.raw;
      state.line = line + 1;
      return true;
    }
    return false;
  }, { alt: ["paragraph", "reference", "blockquote", "list"] });

  md.renderer.rules.zmm_math = md.renderer.rules.zmm_display = (tokens, i) => {
    const token = tokens[i];
    try { return render(token.content, token.type === "zmm_display"); }
    catch { return md.utils.escapeHtml(token.markup); }
  };
}

export function plainMath(source: string, wrap: (text: string) => string): string {
  let output = "";
  let cursor = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] !== "\\" && source[i] !== "$") continue;
    const match = scan(source, i, source.length);
    if (!match) {
      if (source[i] === "\\") i++;
      continue;
    }
    output += wrap(source.slice(cursor, i));
    try { output += render(match.tex, match.display); }
    catch { output += wrap(match.raw); }
    cursor = match.end;
    i = cursor - 1;
  }
  return output + wrap(source.slice(cursor));
}
