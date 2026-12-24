const COMMON_KEYWORDS = new Set([
  "if", "else", "elif", "for", "while", "do", "switch", "case", "break", "continue",
  "return", "function", "def", "class", "struct", "enum", "interface", "type", "trait",
  "impl", "fn", "let", "const", "var", "mut", "pub", "import", "from", "export", "as",
  "async", "await", "try", "catch", "except", "finally", "throw", "raise", "with", "yield",
  "new", "delete", "typeof", "instanceof", "in", "of", "not", "and", "or", "is", "lambda",
  "pass", "None", "True", "False", "true", "false", "null", "undefined", "void", "this",
  "self", "super", "static", "private", "public", "protected", "readonly", "extends",
  "implements", "namespace", "using", "include", "template", "typename", "auto", "constexpr",
  "int", "float", "double", "char", "bool", "string", "number", "boolean", "any", "unknown",
  "SELECT", "FROM", "WHERE", "JOIN", "LEFT", "RIGHT", "INNER", "OUTER", "ON", "GROUP",
  "BY", "ORDER", "HAVING", "LIMIT", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE",
  "CREATE", "TABLE", "ALTER", "DROP", "AS", "AND", "OR", "NOT", "IN", "IS", "NULL", "DISTINCT",
]);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeLang(raw: string): string {
  const lang = raw.trim().toLowerCase().split(/\s+/)[0] ?? "";
  if (["py", "python", "python3"].includes(lang)) return "python";
  if (["js", "jsx", "mjs", "cjs", "javascript", "ts", "tsx", "typescript"].includes(lang)) return "js";
  if (["c", "h", "cpp", "cc", "cxx", "hpp", "c++", "java", "go", "rust", "rs"].includes(lang)) return "clike";
  if (["sh", "bash", "zsh", "shell"].includes(lang)) return "shell";
  if (lang === "json" || lang === "jsonc") return "json";
  if (lang === "sql") return "sql";
  if (lang === "tex" || lang === "latex") return "tex";
  return "";
}

function wrap(cls: string, text: string): string {
  return `<span class="zmm-tok-${cls}">${escapeHtml(text)}</span>`;
}

export function highlightCode(source: string, rawLang: string): string {
  const lang = normalizeLang(rawLang);
  if (!lang || source.length > 24_000) {
    return escapeHtml(source);
  }

  if (lang === "tex") {
    return highlightTex(source);
  }

  const hashComment = lang === "python" || lang === "shell";
  const dashComment = lang === "sql";
  const slashComment = lang === "js" || lang === "clike" || lang === "json";

  let out = "";
  let i = 0;
  const n = source.length;

  while (i < n) {
    const ch = source[i]!;

    // Line comments
    if (
      (hashComment && ch === "#")
      || (dashComment && ch === "-" && source[i + 1] === "-")
      || (slashComment && ch === "/" && source[i + 1] === "/")
    ) {
      let end = source.indexOf("\n", i);
      if (end < 0) end = n;
      out += wrap("com", source.slice(i, end));
      i = end;
      continue;
    }

    // Block comments /* ... */
    if ((slashComment || dashComment) && ch === "/" && source[i + 1] === "*") {
      const close = source.indexOf("*/", i + 2);
      const end = close < 0 ? n : close + 2;
      out += wrap("com", source.slice(i, end));
      i = end;
      continue;
    }

    // Strings ("...", '...', `...`)
    if (ch === '"' || ch === "'" || (lang === "js" && ch === "`")) {
      const triple = lang === "python" && source.slice(i, i + 3) === ch.repeat(3);
      let j = i + (triple ? 3 : 1);
      while (j < n) {
        if (source[j] === "\\") {
          j += 2;
          continue;
        }
        if (triple) {
          if (source.slice(j, j + 3) === ch.repeat(3)) {
            j += 3;
            break;
          }
        } else {
          if (source[j] === ch) {
            j += 1;
            break;
          }
          if (source[j] === "\n" && ch !== "`") break;
        }
        j++;
      }
      const token = source.slice(i, j);
      if (lang === "json" && /^\s*:/.test(source.slice(j))) {
        out += wrap("key", token);
      } else {
        out += wrap("str", token);
      }
      i = j;
      continue;
    }

    // Numbers
    if (/\d/.test(ch) && (i === 0 || !/[A-Za-z0-9_$]/.test(source[i - 1]!))) {
      const match = source.slice(i).match(/^(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
      if (match) {
        out += wrap("num", match[0]);
        i += match[0].length;
        continue;
      }
    }

    // Identifiers / keywords / function calls
    if (/[A-Za-z_$]/.test(ch)) {
      const match = source.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$]*/);
      if (match) {
        const word = match[0];
        const next = i + word.length;
        const lookup = lang === "sql" ? word.toUpperCase() : word;
        if (COMMON_KEYWORDS.has(lookup)) {
          out += wrap("kw", word);
        } else if (source[next] === "(") {
          out += wrap("fn", word);
        } else {
          out += escapeHtml(word);
        }
        i = next;
        continue;
      }
    }

    out += escapeHtml(ch);
    i++;
  }

  return out;
}

function highlightTex(source: string): string {
  let out = "";
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i]!;
    if (ch === "%" && (i === 0 || source[i - 1] !== "\\")) {
      let end = source.indexOf("\n", i);
      if (end < 0) end = n;
      out += wrap("com", source.slice(i, end));
      i = end;
      continue;
    }
    if (ch === "\\") {
      const match = source.slice(i).match(/^\\(?:[A-Za-z@]+\*?|.)/);
      if (match) {
        out += wrap("kw", match[0]);
        i += match[0].length;
        continue;
      }
    }
    if (ch === "$" || ch === "{" || ch === "}") {
      out += wrap("op", ch);
      i++;
      continue;
    }
    out += escapeHtml(ch);
    i++;
  }
  return out;
}
