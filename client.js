/**
 * @module @dongasai/dsh-tools-viewer/client
 *
 * **工具与提示词查看器 —— 浏览器半边**：在会话里加一个「工具」视图，把当前会话的模型
 * 实际看到的工具定义（名称 / 说明 / 参数 JSON Schema / 是否延迟加载）与组装后的系统提示词
 * 段落、运行期上下文列出来，可搜索、可展开、可复制。
 *
 * ## 数据来源与边界
 *
 * - 只读：数据来自 Host 半边的一条只读路由 `GET /tools-viewer/data?sessionId=…`，本文件不写
 *   任何运行时状态、不注册工具、不改提示词。
 * - 视图按会话渲染：`conversation.view` 的 props 直接给 `sessionId`，切会话即重取，不缓存跨会话
 *   数据（工具表随 scoped 注册、restrict、PTC 模式变化，缓存只会展示过期事实）。
 * - 语言：文案走 `ctx.locale` 的 `toolsViewer` 命名空间；注册时带 `locale: NS`，切语言即重绘。
 *
 * ## 两条实现约束（改代码时别踩）
 *
 * 1. **整个文件包在 IIFE 里**：宿主把所有 client bundle 源码拼成一个 classic script，顶层
 *    词法声明共享全局作用域，同名 `const` 会让整条 combo 抛 SyntaxError、一个插件都注册不上。
 * 2. **不 import 任何 Harness Client 包**：React 从 `require('react')` 取，控件与样式自己写，
 *    只引用 `--dsw-alias-*` 主题 token —— 主题改名字最多是外观退化，不会让槽位崩溃。
 */
;(() => {
  /** 插件包名：`__ModuleLoader__.load` 的 id，与 package.json 的 name 逐字一致。 */
  const PACKAGE_NAME = '@dongasai/dsh-tools-viewer'

  window.__ModuleLoader__.load({
    id: PACKAGE_NAME,
    factory(require) {
      const React = require('react')
      const h = React.createElement

      /** 界面文案命名空间。 */
      const NS = 'toolsViewer'

      /** 数据路由；与 Host 半边 `index.js` 里的常量逐字一致。 */
      const DATA_PATH = '/tools-viewer/data'

      /** 中文文案。 */
      const zh = {
        'view.title': '工具',
        'tab.tools': '工具',
        'tab.prompt': '提示词',
        'scope.session': '会话作用域',
        'scope.global': '全局作用域',
        'scope.fallback': '该会话当前没有运行中的 agent，下面显示的是全局工具视图',
        'search.placeholder': '搜索工具名或说明',
        'action.refresh': '刷新',
        'action.copy': '复制',
        'action.copied': '已复制',
        'action.retry': '重试',
        'action.expand': '展开',
        'action.collapse': '收起',
        'status.loading': '读取中…',
        'status.error': '读取失败',
        'status.assemblyError': '提示词组装失败：{message}',
        'badge.deferred': '延迟加载',
        'label.tools': '工具定义',
        'label.sections': '系统提示词段落',
        'label.contexts': '运行期上下文',
        'tool.description': '工具说明（模型侧提示词）',
        'tool.parameters': '参数 JSON Schema',
        'tool.noDescription': '（无说明）',
        'unit.chars': '{count} 字符',
        'empty.tools': '当前作用域没有可见工具',
        'empty.prompt': '没有可展示的提示词段落',
      }

      /** 英文文案。 */
      const en = {
        'view.title': 'Tools',
        'tab.tools': 'Tools',
        'tab.prompt': 'Prompt',
        'scope.session': 'Session scope',
        'scope.global': 'Global scope',
        'scope.fallback': 'This session has no running agent; showing the global tool view.',
        'search.placeholder': 'Search tool name or description',
        'action.refresh': 'Refresh',
        'action.copy': 'Copy',
        'action.copied': 'Copied',
        'action.retry': 'Retry',
        'action.expand': 'Expand',
        'action.collapse': 'Collapse',
        'status.loading': 'Loading…',
        'status.error': 'Failed to load',
        'status.assemblyError': 'Prompt assembly failed: {message}',
        'badge.deferred': 'deferred',
        'label.tools': 'Tool definitions',
        'label.sections': 'System prompt sections',
        'label.contexts': 'Runtime context',
        'tool.description': 'Tool description (model-facing prompt)',
        'tool.parameters': 'Parameter JSON Schema',
        'tool.noDescription': '(no description)',
        'unit.chars': '{count} chars',
        'empty.tools': 'No visible tool in this scope',
        'empty.prompt': 'No prompt section to show',
      }

      /** 视图样式：只用主题 token，类名统一 `dsh-tv-` 前缀。 */
      const CSS = `
.dsh-tv-root{display:flex;flex-direction:column;height:100%;min-height:0;flex:1 1 auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}
.dsh-tv-root *{box-sizing:border-box}
.dsh-tv-bar{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:0 0 auto;flex-wrap:wrap}
.dsh-tv-tabs{display:inline-flex;gap:2px;padding:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
.dsh-tv-tab{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;padding:3px 10px;border-radius:6px;cursor:pointer}
.dsh-tv-tab:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
.dsh-tv-tab[data-active="true"]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dsh-tv-spacer{flex:1 1 auto}
.dsh-tv-chip{font-size:11px;padding:1px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dsh-tv-btn{appearance:none;font:inherit;font-size:12px;padding:3px 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);cursor:pointer;white-space:nowrap}
.dsh-tv-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.dsh-tv-btn:disabled{opacity:.5;cursor:default}
.dsh-tv-btn-sm{font-size:11px;padding:1px 8px}
.dsh-tv-notice{margin:8px 12px 0;padding:6px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px}
.dsh-tv-notice[data-tone="error"]{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.dsh-tv-body{display:flex;flex:1 1 auto;min-height:0}
.dsh-tv-split{display:flex;flex:1 1 auto;min-height:0;width:100%}
.dsh-tv-list{flex:0 0 264px;width:264px;min-width:0;display:flex;flex-direction:column;border-right:1px solid var(--dsw-alias-border-l1);min-height:0}
.dsh-tv-search{margin:8px;padding:4px 8px;font:inherit;font-size:12px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);flex:0 0 auto}
.dsh-tv-search:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}
.dsh-tv-rows{list-style:none;margin:0;padding:0 4px 8px;overflow:auto;flex:1 1 auto;min-height:0}
.dsh-tv-row{display:flex;flex-direction:column;gap:1px;width:100%;text-align:left;appearance:none;border:1px solid transparent;background:transparent;color:inherit;font:inherit;padding:5px 8px;border-radius:6px;cursor:pointer}
.dsh-tv-row:hover{background:var(--dsw-alias-bg-layer-2)}
.dsh-tv-row[data-active="true"]{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2)}
.dsh-tv-row-name{display:block;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-tv-row-desc{display:block;font-size:11px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-tv-detail{flex:1 1 auto;min-width:0;min-height:0;overflow:auto;padding:12px 16px}
.dsh-tv-detail-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.dsh-tv-detail-name{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:14px;color:var(--dsw-alias-label-primary)}
.dsh-tv-badge{font-size:11px;padding:0 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dsh-tv-section{margin-top:12px}
.dsh-tv-label{font-size:11px;letter-spacing:.02em;color:var(--dsw-alias-label-secondary);margin-bottom:4px}
.dsh-tv-pre{margin:0;white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.5;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px 10px;color:var(--dsw-alias-label-secondary)}
.dsh-tv-pre-plain{font-family:inherit;font-size:13px;color:var(--dsw-alias-label-primary)}
.dsh-tv-entries{overflow:auto;flex:1 1 auto;min-height:0;padding:4px 12px 16px;width:100%}
.dsh-tv-group{margin-top:10px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.dsh-tv-entry{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;margin-top:6px;overflow:hidden;background:var(--dsw-alias-bg-base)}
.dsh-tv-entry-head{display:flex;align-items:center;gap:8px;padding:4px 8px;background:var(--dsw-alias-bg-layer-1)}
.dsh-tv-entry-toggle{display:flex;align-items:center;gap:6px;flex:1 1 auto;min-width:0;appearance:none;border:0;background:transparent;color:inherit;font:inherit;padding:2px 0;cursor:pointer;text-align:left}
.dsh-tv-caret{color:var(--dsw-alias-label-secondary);width:10px;flex:0 0 10px}
.dsh-tv-entry-name{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-tv-entry-meta{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dsh-tv-entry .dsh-tv-pre{border:0;border-top:1px solid var(--dsw-alias-border-l1);border-radius:0;background:var(--dsw-alias-bg-base)}
.dsh-tv-empty{display:flex;align-items:center;justify-content:center;flex:1 1 auto;color:var(--dsw-alias-label-secondary);font-size:12px;padding:24px;text-align:center;width:100%}
`

      /**
       * 取一条说明的首行，给列表行用。
       * @param text - 说明文本。
       * @returns 首行文本。
       */
      function firstLine(text) {
        if (typeof text !== 'string') return ''
        const line = text.split('\n', 1)[0]
        return line.length > 160 ? line.slice(0, 160) + '…' : line
      }

      /**
       * 构建视图组件（闭包里持有翻译函数与固定常量）。
       * @param t - `ctx.locale.bind(NS)` 得到的翻译函数。
       * @returns `conversation.view` 的 React 组件。
       */
      function createView(t) {
        /**
         * 一条提示词段落 / 上下文：折叠时只显示前 240 字符。
         * @param props - entry / badge / copied / onCopy / t。
         * @returns React 元素。
         */
        function PromptEntry(props) {
          const { entry, badge, copied, onCopy, t: translate } = props
          const [open, setOpen] = React.useState(false)
          const preview = entry.text.length > 240 ? entry.text.slice(0, 240) + '…' : entry.text
          return h('div', { className: 'dsh-tv-entry' },
            h('div', { className: 'dsh-tv-entry-head' },
              h('button', {
                type: 'button',
                className: 'dsh-tv-entry-toggle',
                'aria-expanded': String(open),
                title: open ? translate('action.collapse') : translate('action.expand'),
                onClick: () => setOpen((value) => !value),
              },
                h('span', { className: 'dsh-tv-caret' }, open ? '▾' : '▸'),
                h('span', { className: 'dsh-tv-entry-name' }, entry.name),
                h('span', { className: 'dsh-tv-badge' }, badge),
                h('span', { className: 'dsh-tv-entry-meta' }, translate('unit.chars', { count: entry.chars }))),
              h('button', {
                type: 'button',
                className: 'dsh-tv-btn dsh-tv-btn-sm',
                onClick: () => onCopy(entry.text, 'prompt:' + entry.name),
              }, copied === 'prompt:' + entry.name ? translate('action.copied') : translate('action.copy'))),
            h('pre', { className: 'dsh-tv-pre' }, open ? entry.text : preview))
        }

        /**
         * 「工具」视图正文。
         * @param props - 槽位 props（含 `sessionId`、`t`）。
         * @returns React 元素。
         */
        return function ToolsView(props) {
          const sessionId = typeof props.sessionId === 'string' ? props.sessionId : ''
          const translate = typeof props.t === 'function' ? props.t : t
          const [state, setState] = React.useState({ status: 'loading' })
          const [reloadKey, setReloadKey] = React.useState(0)
          const [tab, setTab] = React.useState('tools')
          const [query, setQuery] = React.useState('')
          const [selected, setSelected] = React.useState('')
          const [copied, setCopied] = React.useState('')
          const timer = React.useRef(0)

          React.useEffect(() => () => window.clearTimeout(timer.current), [])

          React.useEffect(() => {
            const controller = new AbortController()
            let cancelled = false
            setState((current) => current.status === 'ready'
              ? { ...current, status: 'refreshing' }
              : { status: 'loading' })
            const url = DATA_PATH + (sessionId === '' ? '' : '?sessionId=' + encodeURIComponent(sessionId))
            fetch(url, {
              signal: controller.signal,
              credentials: 'same-origin',
              headers: { accept: 'application/json' },
            })
              .then(async (response) => {
                let body = null
                try {
                  body = await response.json()
                } catch {
                  body = null
                }
                if (!response.ok || body === null || body.ok !== true) {
                  const message = body !== null && typeof body.message === 'string' ? body.message : 'HTTP ' + response.status
                  throw new Error(message)
                }
                return body
              })
              .then((body) => {
                if (cancelled) return
                setState({ status: 'ready', data: body })
              })
              .catch((error) => {
                if (cancelled || controller.signal.aborted) return
                setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
              })
            return () => {
              cancelled = true
              controller.abort()
            }
          }, [sessionId, reloadKey])

          /**
           * 复制一段文本并短暂显示「已复制」。
           * @param text - 要复制的文本。
           * @param key - 本次复制的标识（按钮按它切换文案）。
           * @returns 无。
           */
          function copyText(text, key) {
            const done = () => {
              setCopied(key)
              window.clearTimeout(timer.current)
              timer.current = window.setTimeout(() => setCopied((current) => (current === key ? '' : current)), 1500)
            }
            const clipboard = typeof navigator === 'object' ? navigator.clipboard : undefined
            if (clipboard !== undefined && typeof clipboard.writeText === 'function') {
              clipboard.writeText(text).then(done, () => {})
              return
            }
            try {
              const area = document.createElement('textarea')
              area.value = text
              area.setAttribute('readonly', 'true')
              area.style.position = 'fixed'
              area.style.opacity = '0'
              document.body.appendChild(area)
              area.select()
              document.execCommand('copy')
              document.body.removeChild(area)
              done()
            } catch {
              /* 复制失败不打断浏览 */
            }
          }

          const data = state.status === 'ready' || state.status === 'refreshing' ? state.data : undefined
          const tools = data === undefined ? [] : data.tools
          const sections = data === undefined ? [] : data.sections
          const contexts = data === undefined ? [] : data.contexts
          const filtered = React.useMemo(() => {
            const needle = query.trim().toLowerCase()
            if (needle === '') return tools
            return tools.filter((tool) => tool.name.toLowerCase().includes(needle)
              || String(tool.description || '').toLowerCase().includes(needle))
          }, [tools, query])
          const current = filtered.find((tool) => tool.name === selected) ?? filtered[0] ?? null

          const tabButton = (id, label, count) => h('button', {
            type: 'button',
            className: 'dsh-tv-tab',
            role: 'tab',
            'aria-selected': String(tab === id),
            'data-active': String(tab === id),
            onClick: () => setTab(id),
          }, label + ' ' + count)

          const notice = []
          if (state.status === 'error') {
            notice.push(h('div', { className: 'dsh-tv-notice', 'data-tone': 'error', key: 'error' },
              translate('status.error') + '：' + state.message + ' ',
              h('button', {
                type: 'button',
                className: 'dsh-tv-btn dsh-tv-btn-sm',
                onClick: () => setReloadKey((value) => value + 1),
              }, translate('action.retry'))))
          }
          if (data !== undefined && data.scope === 'global' && data.sessionId !== null) {
            notice.push(h('div', { className: 'dsh-tv-notice', key: 'fallback' }, translate('scope.fallback')))
          }
          if (data !== undefined && typeof data.assemblyError === 'string') {
            notice.push(h('div', { className: 'dsh-tv-notice', 'data-tone': 'error', key: 'assembly' },
              translate('status.assemblyError', { message: data.assemblyError })))
          }

          let body
          if (state.status === 'loading') {
            body = h('div', { className: 'dsh-tv-empty' }, translate('status.loading'))
          } else if (tab === 'tools') {
            if (current === null) {
              body = h('div', { className: 'dsh-tv-empty' }, translate('empty.tools'))
            } else {
              body = h('div', { className: 'dsh-tv-split' },
                h('div', { className: 'dsh-tv-list' },
                  h('input', {
                    className: 'dsh-tv-search',
                    type: 'search',
                    value: query,
                    placeholder: translate('search.placeholder'),
                    'aria-label': translate('search.placeholder'),
                    onChange: (event) => setQuery(event.target.value),
                  }),
                  h('ul', { className: 'dsh-tv-rows' }, filtered.map((tool) => h('li', { key: tool.name },
                    h('button', {
                      type: 'button',
                      className: 'dsh-tv-row',
                      'data-active': String(current !== null && tool.name === current.name),
                      title: tool.name,
                      onClick: () => setSelected(tool.name),
                    },
                      h('span', { className: 'dsh-tv-row-name' }, tool.name),
                      h('span', { className: 'dsh-tv-row-desc' }, firstLine(tool.description) || translate('tool.noDescription')),
                      tool.deferLoading === true
                        ? h('span', { className: 'dsh-tv-badge' }, translate('badge.deferred'))
                        : null))))),
                h('div', { className: 'dsh-tv-detail' },
                  h('div', { className: 'dsh-tv-detail-head' },
                    h('code', { className: 'dsh-tv-detail-name' }, current.name),
                    current.deferLoading === true
                      ? h('span', { className: 'dsh-tv-badge' }, translate('badge.deferred'))
                      : null,
                    h('span', { className: 'dsh-tv-badge' }, translate('unit.chars', { count: current.chars })),
                    h('button', {
                      type: 'button',
                      className: 'dsh-tv-btn dsh-tv-btn-sm',
                      onClick: () => copyText(JSON.stringify({
                        name: current.name,
                        description: current.description,
                        parameters: current.parameters,
                      }, null, 2), 'tool:' + current.name),
                    }, copied === 'tool:' + current.name ? translate('action.copied') : translate('action.copy'))),
                  h('div', { className: 'dsh-tv-section' },
                    h('div', { className: 'dsh-tv-label' }, translate('tool.description')),
                    h('pre', { className: 'dsh-tv-pre dsh-tv-pre-plain' }, current.description || translate('tool.noDescription'))),
                  h('div', { className: 'dsh-tv-section' },
                    h('div', { className: 'dsh-tv-label' }, translate('tool.parameters')),
                    h('pre', { className: 'dsh-tv-pre' }, JSON.stringify(current.parameters, null, 2)))))
            }
          } else if (sections.length === 0 && contexts.length === 0) {
            body = h('div', { className: 'dsh-tv-empty' }, translate('empty.prompt'))
          } else {
            body = h('div', { className: 'dsh-tv-entries' },
              sections.length === 0
                ? null
                : h('div', { className: 'dsh-tv-group' }, translate('label.sections')),
              sections.map((entry) => h(PromptEntry, {
                key: 'section:' + entry.name,
                entry,
                badge: translate('label.sections'),
                copied,
                onCopy: copyText,
                t: translate,
              })),
              contexts.length === 0
                ? null
                : h('div', { className: 'dsh-tv-group' }, translate('label.contexts')),
              contexts.map((entry) => h(PromptEntry, {
                key: 'context:' + entry.name,
                entry,
                badge: translate('label.contexts'),
                copied,
                onCopy: copyText,
                t: translate,
              })))
          }

          return h('div', { className: 'dsh-tv-root' },
            h('style', null, CSS),
            h('div', { className: 'dsh-tv-bar' },
              h('div', { className: 'dsh-tv-tabs', role: 'tablist' },
                tabButton('tools', translate('tab.tools'), tools.length),
                tabButton('prompt', translate('tab.prompt'), sections.length + contexts.length)),
              h('span', { className: 'dsh-tv-spacer' }),
              h('span', { className: 'dsh-tv-chip' },
                data !== undefined && data.scope === 'global' ? translate('scope.global') : translate('scope.session')),
              h('button', {
                type: 'button',
                className: 'dsh-tv-btn',
                disabled: state.status === 'loading',
                onClick: () => setReloadKey((value) => value + 1),
              }, translate('action.refresh'))),
            notice,
            h('div', { className: 'dsh-tv-body' }, body))
        }
      }

      return {
        name: 'tools-viewer',
        inject: ['slots', 'locale'],
        /**
         * 注册文案与「工具」视图。
         * @param ctx - 浏览器端插件上下文。
         * @returns 无。
         */
        apply(ctx) {
          const t = ctx.locale.bind(NS)
          const ToolsView = createView(t)
          ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'tools-viewer: dictionaries')
          ctx.effect(() => ctx.slots.inject('conversation.view', () => ctx.slots.register({
            name: 'conversation.view',
            id: 'tools',
            order: 25,
            label: () => t('view.title'),
            locale: NS,
          }, ToolsView)), 'tools-viewer: conversation view')
        },
      }
    },
  })
})()
