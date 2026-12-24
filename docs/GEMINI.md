# Margin Markdown · Gemini 前端开发交接

工程目录为 `/Users/fahaxikipdd/code/Margin_Markdown`。基线为 v0.1.5（e081715），目标 Zotero 9–10，优先在 macOS 上验证 Zotero 10.0.11。使用现有 develop 工作区，远端 upstream 仅作上游参考。请先看 git status，保留其他开发者的改动。不要重新克隆 main、重置工作区、切换共享目录的分支或提交其他人的文件。

## 分工

| 负责人 | 维护范围 |
| --- | --- |
| Gemini | `src/zotero/reader-session.ts`、`styles.ts`、`rich-text-editor.ts`、新增分栏编辑器、工具栏、灯箱与交互组件、`addon/content/preferences.{xhtml,css}`、Reader 交互测试及布局压力测试 |
| Codex | `src/core/contracts.ts`、草稿和保存逻辑、`src/rendering/`、`annotation-store.ts`、`image-store.ts`、`reader-adapter.ts`、`plugin-controller.ts`、`addon/prefs.js`、依赖、构建、后端测试 |
| 共同约定 | 既有几何算法和批注模型暂保持兼容。需要更改接口或增加配置时先在此文档记录，由 Codex 更新定义。不要在 UI 里直接读写 Zotero 数据库或调用同步 API。 |

开发顺序建议为页边与分栏统一草稿 → 预览任务和图片 → 灯箱及图片重排 → 设置和主题。保留可访问的键盘操作和中文输入法支持。建议浅深双主题、细色标、贝塞尔引线和悬浮工具栏。

## 接口与接线

以 [contracts.ts](../src/core/contracts.ts) 为准。现有 PluginController 向 ReaderSession 构造器的第 2 个参数传入 AnnotationStore。它已实现 ReaderBackend。接入完毕后将参数类型收窄为 ReaderBackend，保留第三个 onStateChange 参数。UI 测试可使用 [样例和图片替身](../tests/fixtures/reader.ts)，通过 mockReaderBackend() 获取内存模拟服务。下方代码展示调用点，草稿、图片和渲染接口已可用。

```ts
import type { ReaderBackend } from "../core/contracts";
import { renderPreview } from "../rendering/renderer";

const draft = store.drafts.open(annotation);
const unsubscribe = draft.subscribe(state => {
  // 仅在内容不同且非输入法组词期间同步文本，避免重置选区
  if (editor.value !== state.text) editor.value = state.text;
  // 根据 state.status 更新保存状态，记录当前显示的 state.revision
});
const state = draft.snapshot();
const result = renderPreview(state.text, preview.ownerDocument, preferences);
preview.innerHTML = result.html;
// 预览事件绑定时捕获本次 state.revision 和 result
// 例： draft.toggleTask(result.tasks[i], state.revision)
// 卡片真正销毁时释放，切换分栏时沿用同一 draft
unsubscribe();
draft.release();
```

测试中可直接使用下列替身。传入一个有效 PNG Blob 即可模拟慢加载，mockImages 的第三个参数设为 true 则模拟下载失败。修改传入的 annotations 中的 comment 后调用 store.drafts.refresh，可模拟外部编辑。

```ts
import { exampleAnnotation, mockImages, mockReaderBackend } from "./fixtures/reader";
const annotations = [{ ...exampleAnnotation }];
const store = mockReaderBackend(annotations, mockImages(pngBlob, 500));
const draft = store.drafts.open(annotations[0]);
draft.edit("本地输入", draft.snapshot().revision);
annotations[0].comment = "外部修改";
store.drafts.refresh(annotations[0].itemID, annotations[0].comment, false);
// draft.snapshot().status === "conflict"
draft.release();
```

### 编辑与保存

- 每张挂载的卡片只 open 一次。两个视图共用句柄，选区和滚动位置归前端维护。订阅会立即返回当前值。销毁时解绑并 release。多个窗口各自获取句柄。
- input 调用 `draft.edit(editor.value, displayedRevision)`，使用编辑器当前所显示的修订号。返回 false 时保留用户输入并提示重试，避免用旧值覆盖新内容。组词期间不要拦截 Enter 或 Esc。
- 删除旧 queueSave、persist 和所有直接 saveComment 调用。内核自动防抖 700 ms。Cmd/Ctrl+Enter 或主动完成时 await draft.flush()，仅在 true 时结束。失败提示应持续可见，重试仍用 flush。状态包括 clean、dirty、saving、error、conflict、readonly。
- 分栏 Esc 返回页边并保留草稿，页边 Esc 调用 cancel() 丢弃尚未提交的修改。保存途中或冲突时 cancel 会拒绝。冲突时展示 saved、text 和 external，用户明确选择后调用 resolveConflict("local" 或 "external")。选择 local 后 flush 仍会核查外部值。
- 初次迁移时更新 tests/reader-session.test.ts 和 bench 的模拟 store。布局刷新不要让旧 annotation.comment 覆盖当前草稿。

### 预览、任务与图片

- renderPreview(source, doc, options) 是同步纯渲染入口。仅将返回的 html 放入预览。按 DOM 顺序把 .zmm-task-slot 与 tasks 对应，前端可替换为受控复选框。使用该次渲染修订号调用 toggleTask，返回 false 则重新渲染。不要用文本搜索定位重复任务。
- .zmm-image-slot 与 images 一一对应。await store.images.resolve(this.attachmentID, key) 得到 Blob。用预览窗口的 URL.createObjectURL 创建地址，重新渲染或销毁时 revoke。异步完成后需校验卡片仍挂载且渲染代次没变。图片 load/error 后合并触发测量、布局。下载失败允许重试。不要自行把 Markdown 的 URL 填入 src。
- 粘贴、拖拽或选取图片前捕获 draft、revision、selectionStart/End 和前端操作标识。await store.images.importImage(annotation.itemID, blob) 得到 { key }。确认操作未取消后调用 draft.insertImage(key, from, to, revision)。如果文本已变化，保留新文本并提供“插入到当前光标”操作。处理中提示仅存在于 DOM。移除引用只编辑 Markdown。
- ImageStoreError.code 包括 readonly、unsupported、missing、sync-disabled、download、storage。首版接受 PNG/JPEG，单张上限 32 MiB，保留原始文件，支持离线读取本机文件。保存状态表示本机写入完成。禁止直接清理附件。
- 旧 renderMarkdown 返回字符串，供过渡使用。预览刷新条件需要包含 breaks 和 allowRemoteImages。代码块、图片、任务、链接与选择文本的点击事件应避免误触卡片编辑。

### 偏好与验收

保留设置页根 ID zotero-prefpane-marginmarkdown 以及已有 data-zmm-type、data-zmm-setting、data-zmm-render-setting 和 data-zmm-render-output。新增两个 checkbox 的 data-zmm-render-setting 分别为 breaks（默认开）和 allowRemoteImages（默认关）。图片压缩和清理功能暂不显示。主题与实时示例由前端维护。

运行 pnpm typecheck、pnpm test、pnpm stress、pnpm package、pnpm verify。package 已包含 build。不要并行运行会重写生成文件的构建命令。实机重点检查分栏切换、慢保存继续输入、中文输入法、外部修改冲突、粘贴后撤销、离线重试、密集图片加载、切换主题和重开 PDF。跨设备同步需要独立测试库和第二台设备，不能用模拟测试代替。

## 本轮验证和待接入项

- Codex 已在 macOS 的 Zotero 10.0.11 独立空文库中验证两类 PDF。每个 PDF 连续导入两张 PNG，确认归档复用，草稿保存后重启并运行 Zotero 自带未引用图片检查，两个归档都保留两张图，批注引用可重新解析。
- 暂未验证第二台设备、群组库及 Zotero 9。不要把单机写入描述为同步成功。归档笔记由插件按标题、标签和父级识别，手动改名、移除标签或改变 PDF 父级可能导致既有图片无法解析。
- ReaderSession 仍使用旧渲染字符串接口和旧保存流程。前端迁移时先接入上面的草稿订阅和 renderPreview，再增加分栏、粘贴和图片重排。勿保留两个自动保存定时器。
- 草稿失败恢复仅限同一插件进程内。关闭阅读器前优先 flush，失败保留可复制的文本和重试入口。未提供磁盘草稿备份、去重、自动删除、图片压缩和多端冲突合并。
