import { describe, expect, it, vi } from "vitest";
import { renderPreview } from "../src/rendering/renderer";
import { DraftManager } from "../src/core/drafts";
import { exampleAnnotation } from "./fixtures/reader";

function preview(source: string, settings = {}) {
  return renderPreview(source, document, { markdown: true, latex: true, ...settings });
}

describe("academic Markdown", () => {
  it.each([
    ["设$x=1$，则($\\alpha>0$)", 2],
    ["$ x + y $", 1],
    ["$a +\nb$", 1],
    ["从 $5 涨到 $10", 0],
    ["价格为 \\$100", 0],
    ["$x+\\$1$", 1],
    ["\\( x^2 \\)", 1],
    ["\\[a+b\\]", 1],
    ["推导：$$E=mc^2$$", 1],
    ["推导：\n$$\nx^2\n$$\n后文", 1],
    ["- 步骤：\n  $$x=1$$", 1],
    ["> $$\n> x=1\n> $$", 1],
    ["\\begin{align}a&=b\\\\c&=d\\end{align}", 1],
    ["\\begin{gather}x=y\\end{gather}", 1],
    ["\\begin{equation}x=y\\end{equation}", 1],
    ["\\begin{cases}x&x>1\\\\0&x<1\\end{cases}", 1],
    ["$x = \\text{长度} + \\unknown$", 1],
    ["$\\frac{$ 和 $y$", 1],
    ["$\\bm{x}$", 1],
    ["CODE$y$CODE".replaceAll("CODE", String.fromCharCode(96)), 0],
    ["~~~tex\n$x$\n~~~", 0],
    ["    $x$", 0],
    ["$one\n\ntwo$", 0],
    ["$unclosed", 0],
    ["成本 $50，令 $x=1$", 1],
    ["\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}", 1],
    ["\\begin{multline}a+b\\\\=c\\end{multline}", 1],
    ["$$\\mathbbm{1}_{x>0} \\label{eq:ind}$$", 1],
    ["$$\na=1\n\nb=2\n$$", 1],
  ])("parses %s", (source, count) => {
    const html = preview(source).html;
    expect(html.match(/class="katex"/g)?.length ?? 0).toBe(count);
  });

  it("strips \\label cleanly and supports ==highlight== and code syntax highlighting", () => {
    const mathHtml = preview("$$x = 1 \\label{eq:one}$$").html;
    expect(mathHtml).toContain("katex");
    expect(mathHtml).not.toContain("#cc0000");

    const markHtml = preview("这是==核心结论==，非常重要").html;
    expect(markHtml).toContain("<mark>核心结论</mark>");

    const codeHtml = preview('```python\ndef loss(x):\n  # compute\n  return "<tag>"\n```').html;
    expect(codeHtml).toContain('class="zmm-tok-kw">def</span>');
    expect(codeHtml).toContain('class="zmm-tok-fn">loss</span>');
    expect(codeHtml).toContain('class="zmm-tok-com"># compute</span>');
    expect(codeHtml).toContain("&lt;tag&gt;");
    expect(codeHtml).not.toContain("<tag>");
  });

  it("keeps CJK punctuation emphasis, native tables and strikethrough", () => {
    expect(preview("这是**“重要结论”：**后面").html).toContain("<strong>“重要结论”：</strong>");
    expect(preview("(**加粗**)").html).toContain("<strong>加粗</strong>");
    expect(preview("a|b\n---|---\nc|d").html).toContain("<table>");
    expect(preview("~~text~~").html).toContain("<s>text</s>");
  });

  it("maps repeated task positions to original CRLF source and excludes code", async () => {
    const comment = "😀\r\n- [ ] 内容\r\n- [ ] 内容\r\n  - [X] 子项\r\n\r\n~~~\r\n- [ ] 内容\r\n~~~";
    const result = preview(comment);
    expect(result.tasks.map(t => comment[t.offset])).toEqual([" ", " ", "X"]);
    expect(result.html.match(/zmm-task-slot/g)).toHaveLength(3);
    const write = vi.fn();
    const draft = new DraftManager(write).open({ ...exampleAnnotation, comment });
    expect(draft.toggleTask(result.tasks[1], 0)).toBe(true);
    expect(draft.toggleTask(result.tasks[0], 0)).toBe(false);
    await draft.flush();
    expect(write.mock.calls[0][1]).toBe(comment.replace("内容\r\n- [ ]", "内容\r\n- [x]"));
  });

  it("only emits internal attachment keys as metadata, never as navigable URLs", () => {
    const result = preview("![图](zmm-att://ABCD2345) [图](zmm-att://ABCD2345)");
    expect(result.images).toEqual([{ key: "ABCD2345", alt: "图" }]);
    expect(result.html).toContain("zmm-image-slot");
    expect(result.html).not.toMatch(/src=|href=|zmm-att:/);
    expect(preview("![图](zmm-att://bad)").images).toHaveLength(0);
  });

  it("separates remote image permission, line breaks and math cache entries", () => {
    const source = "a\nb ![alt](https://example.org/a.png) $x$";
    expect(preview(source).html).not.toContain("<img");
    expect(preview(source, { allowRemoteImages: true }).html).toContain('<img');
    expect(preview(source).html).toContain("<br");
    expect(preview(source, { breaks: false }).html).not.toContain("<br");
    expect(preview(source, { latex: false }).html).not.toContain("katex");
    expect(preview(source).html).not.toContain("<img");
    expect(preview("https://example.org").html).toContain('href="https://example.org');
  });

  it.each(["file:///tmp/file", "javascript:alert(1)", "http://example.org", "data:image/png;base64,AAAA", "blob:local"])("rejects %s", url => {
    const result = preview("![x](" + url + ")", { allowRemoteImages: true });
    expect(result.html).not.toContain("<img");
  });

  it("does not let an annotation define a macro for another", () => {
    preview("$\\gdef\\zmmcustom{5}\\zmmcustom$");
    expect(preview("$\\zmmcustom$").html).toContain("zmmcustom");
    expect(preview("$\\zmmcustom$").html).toContain("#cc0000");
  });
});

it("connects the Reader fixture, image slots, task click and shared save queue", async () => {
  const { mockReaderBackend } = await import("./fixtures/reader");
  const backend = mockReaderBackend();
  const [item] = backend.list(2);
  const draft = backend.drafts.open(item);
  const state = draft.snapshot();
  const rendered = preview(state.text);
  expect(rendered.images[0].key).toBe("ABCD2345");
  expect(draft.toggleTask(rendered.tasks[0], state.revision)).toBe(true);
  expect(await draft.flush()).toBe(true);
  expect(backend.list(2)[0].comment).toContain("- [x] 复核推导");
  draft.release();
});
