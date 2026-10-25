# 工具与提示词查看器（@dongasai/dsh-tools-viewer）

在 DSH Web GUI 的每个会话里加一个「工具」视图，用来看清**这个会话的模型到底拿到了什么**：

- **工具**：当前作用域可见的每个工具的名称、说明（模型侧提示词）、参数 JSON Schema、延迟加载标记，以及该定义占用的字符数。
- **提示词**：`systemPrompt.assemble()` 组装出的系统提示词段落与运行期上下文，按名字列出、可展开全文、可复制；`{{变量}}` 已按本次组装的变量表插值，空段（模型看不到的）不列。

只读：不注册工具、不改提示词、不落盘。

## 两半

| 半边 | 文件 | 作用 |
|---|---|---|
| Host | `index.js` | 注册只读路由 `GET /tools-viewer/data?sessionId=<id>`，读 `ctx.tools.schemas(agent)` 与 `ctx.systemPrompt.assemble({ scope: agent })`；请求先过 `ctx.connection.requestRejection()` 信任围栏。 |
| Client | `client.js` | 注册 `conversation.view` 的 `tools` 视图（订单 25，排在 Chat / Trajectory / Context 之后），文案走 `ctx.locale` 的 `toolsViewer` 命名空间，样式只用 `--dsw-alias-*` 主题 token。 |

## 数据口径

1. `sessionId` 能解析到活着的 Agent 时，用 `assemble({ scope: agent })` 的结果确认工具表 —— 这是 PTC 模式下折叠后的真实集合；同时给出该 agent 作用域下 `ctx.tools.schemas(agent)` 的完整可见表作为兜底。
2. `assemble()` 失败（某个段落 provider 抛错）时仍返回注册表里的工具表，并把失败原因作为横幅显示出来。
3. 会话没有活着的 Agent（例如刚打开未运行）时退化为**全局**工具视图，界面上有明确提示。

## 安装

```bash
# 作为本地 bundle 装进当前 profile（推荐用 DSH 的插件管理器）
dsh plugin install /path/to/dsh_tools_viewer
```

或手动在 profile 的 `package.json` 里加依赖，并在 `dsh.profile.bundles` 里加入 `@dongasai/dsh-tools-viewer`。

## 已知边界

- 视图出现在会话内（`conversation.view`），离开会话没有独立入口。
- 只读快照：工具表随 scoped 注册 / `restrict()` / 模式切换变化，不会自动推送，需要点「刷新」。
- `assemble()` 的段落文本是模板 + 变量插值的近似结果；若某个 provider 依赖渲染期之外的上下文，可能与模型实际看到的略有出入。
