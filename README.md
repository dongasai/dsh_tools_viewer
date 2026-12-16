# 工具与提示词查看器（@dongasai/dsh-tools-viewer）

> 分发：只通过 GitHub / 本地 link 安装，**不发布 npm**（package 为 `private`）。推版本 tag 由
> `.github/workflows/release.yml` 创建 GitHub Release。

在 DSH Web GUI 的每个会话里加一个「工具」视图，用来看清**这个会话的模型到底拿到了什么**：

- **工具**：当前作用域可见的每个工具的名称、说明（模型侧提示词）、参数 JSON Schema、延迟加载标记、该定义占用的字符数，**按来源分组**（内核 / 各插件 / 各 MCP 服务器），组可折叠、可搜索。
- **提示词**：`systemPrompt.assemble()` 组装出的系统提示词段落与运行期上下文，同样按来源分组列出，可展开全文、可复制；`{{变量}}` 已按本次组装的变量表插值，空段（模型看不到的）不列。

只读：不注册工具、不改提示词、不落盘。

## 两半

| 半边 | 文件 | 作用 |
|---|---|---|
| Host | `index.js` | 注册只读路由 `GET /tools-viewer/data?sessionId=<id>`，读 `ctx.tools.schemas(agent)` 与 `ctx.systemPrompt.assemble({ scope: agent })`；请求先过 `ctx.connection.requestRejection()` 信任围栏。 |
| Client | `client.js` | 注册 `conversation.view` 的 `tools` 视图（order 25，排在 Chat / Trajectory / Context 之后），文案走 `ctx.locale` 的 `toolsViewer` 命名空间，样式只用 `--dsw-alias-*` 主题 token。来源归属与分组也在这里算。 |

## 数据口径

1. `sessionId` 能解析到活着的 Agent 时，用 `assemble({ scope: agent })` 的结果确认工具表 —— 这是 PTC 模式下折叠后的真实集合；同时给出该 agent 作用域下 `ctx.tools.schemas(agent)` 的完整可见表作为兜底。
2. `assemble()` 失败（某个段落 provider 抛错）时仍返回注册表里的工具表，并把失败原因作为横幅显示出来。
3. 会话没有活着的 Agent 时退化为**全局**工具视图，界面上有明确提示。

## 来源分组

工具注册表（`ctx.tools`）的 `ToolDefinition` 不带 owner 字段，`get()` / `schemas()` 也不返回是哪个插件注册的 —— 所以来源是**按命名推断**：

| 来源 | 判定 |
|---|---|
| `MCP · <服务器>` | 精确：工具名形如 `mcp__<服务器>__<工具>`。 |
| 内核 / 联网搜索 / Gitea 看板 / 网页调试 / 工具门面 / MCP 资源 / Cordis 运行时 / Agent Teams / 子代理 / 工作流 / 排程 / 目标 / 终端 / 会话检索 | `client.js` 的 `SOURCES` 表：先精确工具名、再前缀，命中即止。 |
| 其他 | 都没命中时。 |

提示词段落：`tool:<工具名>` 跟随该工具的来源，`free-search:` / `team:` / `mcp-resource-servers` 走前缀表，`harness:` / `deployment:` / `context:` / `ui:` / `app:` 归「内核」。

新增插件带来新工具名时，在 `client.js` 的 `SOURCES` 里补一行（顺序即分组顺序），刷新页面即生效 —— 不需要重启 Harness。

## 安装

作为本地 bundle 装进当前 profile（推荐用 DSH 的插件管理器）：

```bash
dsh plugin install /path/to/dsh_tools_viewer
```

也可以直接从 GitHub 装（没有 npm 包）：

```bash
dsh plugin --profile web add github:dongasai/dsh_tools_viewer
```

或手动在 profile 的 `package.json` 里加依赖，并在 `dsh.profile.bundles` 里加入 `@dongasai/dsh-tools-viewer`。

## 已知边界

- 视图出现在会话内（`conversation.view`），离开会话没有独立入口。
- 只读快照：工具表随 scoped 注册 / `restrict()` / 模式切换变化，不会自动推送，需要点「刷新」。
- 来源是命名推断，不是注册元数据：插件用非约定前缀注册的工具会落进「其他」。
- 面板高度按 `calc(100vh - 88px)` 封顶，列表与正文各自滚动；输入框变高时页面会多出一小段滚动（与宿主自带视图一致）。
- `assemble()` 的段落文本是模板 + 变量插值的近似结果；若某个 provider 依赖渲染期之外的上下文，可能与模型实际看到的略有出入。
