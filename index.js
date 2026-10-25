/**
 * @module @dongasai/dsh-tools-viewer
 *
 * **工具与提示词查看器 —— Host 半边**：注册一条只读 JSON 路由
 * `GET /tools-viewer/data?sessionId=<id>`，把「某个会话的模型实际看到的工具定义」
 * 与「组装后的系统提示词段落 / 运行期上下文」原样交回浏览器那半边。
 *
 * ## 数据来自两处官方注册表，本插件不自己攒
 *
 * - `ctx.tools.schemas(agent)`：该 agent 作用域下**可见**的工具定义（scoped 覆盖 global、
 *   已按 restrict 过滤），字段就是模型侧 schema 的白名单投影。
 * - `ctx.systemPrompt.assemble({ scope: agent })`：该 agent 的完整组装结果
 *   （sections / contexts / tools / variables）。装配成功时工具表以它为准确认，
 *   因为 PTC 模式下模型看到的是 `run_code` 折叠后的集合。
 *
 * ## 三条实现约束（改代码时别踩）
 *
 * 1. **只读**：路由不接受任何写操作、不落盘、不改运行时状态，只把已有的注册表读出来。
 * 2. **信任围栏**：一切请求先过 `ctx.connection.requestRejection(req)`（可信 Host/Origin +
 *   浏览器认证），与 `@dongasai/dsh-editor` 同款；非本机认证页面拿不到这份数据。
 * 3. **变量插值自己补**：`assemble()` 返回的是**模板文本**（`interpolate !== false` 的段落里
 *    还留着 `{{name}}`）。模型看到的是插值后的文本，所以这里按 `assembly.variables` 做一次
 *    同款 `{{name}}` 替换，未知变量按空串处理 —— 展示用，宁可少一段也不要抛错。
 */

/** Cordis 插件名（Loader 诊断用）。 */
export const name = 'tools-viewer'

/** 硬依赖：路由载体、信任围栏、agent 目录、工具注册表、提示词注册表。 */
export const inject = ['webServer', 'connection', 'agents', 'tools', 'systemPrompt']

/** 数据路由；与浏览器半边 `client.js` 里的常量逐字一致。 */
const DATA_PATH = '/tools-viewer/data'

/**
 * Host 插件正文：注册一条只读数据路由。
 * @param ctx - Host 上下文；注册是 effect，随插件卸载一起撤销。
 * @returns 无。
 */
export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: DATA_PATH,
    handler: (req, res) => respond(ctx, req, res),
  }), `tools-viewer: GET ${DATA_PATH}`)
}

/**
 * 一条请求的完整生命周期：围栏 → 方法/参数校验 → 采集 → 应答。
 * @param ctx - Host 上下文。
 * @param req - 传入请求。
 * @param res - 应答对象。
 * @returns 应答写完即返回。
 */
async function respond(ctx, req, res) {
  const rejection = ctx.connection.requestRejection(req)
  if (rejection !== undefined) {
    res.statusCode = rejection
    res.end()
    return
  }
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'method-not-allowed', message: 'only GET is supported' })
    return
  }

  let sessionId
  try {
    const url = new URL(req.url ?? DATA_PATH, 'http://tools-viewer.local')
    const raw = url.searchParams.get('sessionId')
    sessionId = raw === null || raw === '' ? undefined : raw
  } catch (error) {
    sendJson(res, 400, { ok: false, error: 'bad-request', message: messageOf(error) })
    return
  }

  try {
    sendJson(res, 200, await collect(ctx, sessionId))
  } catch (error) {
    sendJson(res, 500, { ok: false, error: 'collect-failed', message: messageOf(error) })
  }
}

/**
 * 采集一个会话（或全局）的模型可见面。
 * @param ctx - Host 上下文。
 * @param sessionId - 目标会话 id；缺省表示全局视图。
 * @returns 可直接 JSON 序列化的载荷。
 */
async function collect(ctx, sessionId) {
  const agent = sessionId === undefined ? undefined : ctx.agents.get(sessionId)
  let assembly
  let assemblyError
  try {
    assembly = await ctx.systemPrompt.assemble(agent === undefined ? {} : { scope: agent })
  } catch (error) {
    assemblyError = messageOf(error)
  }

  const tools = (assembly === undefined ? ctx.tools.schemas(agent) : assembly.tools).map(projectTool)
  const variables = assembly?.variables ?? {}
  const sections = renderEntries(assembly?.sections ?? [], variables, (entry) => entry.interpolate !== false)
  const contexts = renderEntries(assembly?.contexts ?? [], variables, () => true)

  const payload = {
    ok: true,
    scope: agent === undefined ? 'global' : 'session',
    sessionId: sessionId ?? null,
    agentFound: agent !== undefined,
    generatedAt: new Date().toISOString(),
    tools,
    sections,
    contexts,
    counts: {
      tools: tools.length,
      deferred: tools.filter((tool) => tool.deferLoading === true).length,
      sections: sections.length,
      contexts: contexts.length,
    },
  }
  if (assemblyError !== undefined) payload.assemblyError = assemblyError
  return payload
}

/**
 * 投影一个模型侧工具 schema，并附上「提示词体积」这一项展示用统计。
 * @param schema - 注册表交来的工具 schema。
 * @returns 线上工具条目。
 */
function projectTool(schema) {
  const parameters = schema.parameters ?? {}
  const definition = JSON.stringify({ name: schema.name, description: schema.description, parameters })
  return {
    name: schema.name,
    description: schema.description ?? '',
    parameters,
    ...(schema.deferLoading === true ? { deferLoading: true } : {}),
    chars: definition.length,
  }
}

/**
 * 把组装结果里的段落 / 上下文渲染成展示条目：插值、丢弃模型看不到的空段。
 * @param entries - `assembly.sections` 或 `assembly.contexts`。
 * @param variables - 本次组装的变量表。
 * @param shouldInterpolate - 该条目是否需要插值（段落看 `interpolate`，上下文恒为是）。
 * @returns 非空条目，保持原顺序。
 */
function renderEntries(entries, variables, shouldInterpolate) {
  const rendered = []
  for (const entry of entries) {
    const text = shouldInterpolate(entry) ? interpolate(entry.text, variables) : entry.text
    if (typeof text !== 'string' || text.length === 0) continue
    rendered.push({ name: entry.name, chars: text.length, text })
  }
  return rendered
}

/**
 * 同款 `{{name}}` 插值；未知变量按空串处理（展示用，不抛错）。
 * @param text - 模板文本。
 * @param variables - 变量表。
 * @returns 插值后的文本。
 */
function interpolate(text, variables) {
  if (typeof text !== 'string') return ''
  return text.replace(/\{\{([a-z][a-z0-9_]*)\}\}/g, (_match, name) => {
    const value = variables[name]
    return typeof value === 'string' ? value : ''
  })
}

/**
 * 写一份 JSON 应答：不缓存、只发 JSON。
 * @param res - 应答对象。
 * @param status - HTTP 状态码。
 * @param body - 可序列化的应答体。
 * @returns 无。
 */
function sendJson(res, status, body) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

/**
 * 取一条错误的可读信息。
 * @param error - 任意抛出物。
 * @returns 消息文本。
 */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}
