// [CodeFlow · frontend Studio]
// Khung Xem trước: vẽ trang từ Project Schema bằng dữ liệu mẫu và chạy workflow thật ngay trong
// trình duyệt.

import type { ComponentNode, ProjectSchema } from '@codeflow/schema'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { themeCssVars, themeOf } from '../schema-store/theme-operations'
import { PreviewContext, type FireOptions, type PreviewContextValue } from './context'
import { isVisibleTo } from './events'
import { RenderChildren } from './RenderNode'
import { runWorkflow, type MessageKind } from './run-workflow'
import { simulateApi } from './sample-api'
import './components'
import './renderer.css'

/** Tên field khi gửi lên API (field ref gửi theo cột `<tên>Id`) -> kiểu, để ép kiểu payload của Call API. */
function payloadTypes(entity: ProjectSchema['entities'][number] | undefined): Record<string, string> | undefined {
  return entity && Object.fromEntries(entity.fields.map((f) => [f.type === 'ref' ? `${f.name}Id` : f.name, f.type]))
}

interface PreviewProps {
  project: ProjectSchema
  /** Trang mở đầu tiên; mặc định là trang đầu tiên role được xem */
  initialPageId?: string
}

/** Vẽ app từ schema: menu bên trái như AppLayout của app sinh ra, điều hướng giữa các page bằng state nội bộ. */
export function Preview({ project, initialPageId }: PreviewProps) {
  const [role, setRole] = useState(project.roles[0] ?? 'admin')
  const [pageId, setPageId] = useState(initialPageId)
  const [message, setMessage] = useState<{ kind: MessageKind; text: string }>()
  const [values, setValues] = useState<Record<string, unknown>>({})

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(undefined), 3000)
    return () => clearTimeout(timer)
  }, [message])

  const menu = project.pages.filter((p) => isVisibleTo(p.requireRole, role))
  const page = project.pages.find((p) => p.id === pageId) ?? menu[0]
  const allowed = page !== undefined && isVisibleTo(page.requireRole, role)

  const setValue = useCallback((name: string, value: unknown) => setValues((all) => ({ ...all, [name]: value })), [])
  // ô nhập thuộc về trang đang xem: đổi trang thì bắt đầu lại từ rỗng
  const goTo = useCallback((id: string) => {
    setPageId(id)
    setValues({})
  }, [])
  const notify = useCallback((text: string, kind: MessageKind = 'info') => setMessage({ kind, text }), [])

  const runById = useCallback(
    async (workflowId: string, options: FireOptions = {}) => {
      const workflow = project.workflows.find((w) => w.id === workflowId)
      if (!workflow) return notify(`Workflow "${workflowId}" không tồn tại`, 'error')
      const run = await runWorkflow(workflow, {
        values: options.values ?? values,
        params: options.params,
        callApi: (call) => simulateApi(project, call),
        message: (kind, text) => notify(text, kind),
        confirm: (text) => Promise.resolve(window.confirm(text)),
        fieldTypes: (name) => payloadTypes(project.entities.find((e) => e.name === name)),
        navigate: (to) => {
          const target = project.pages.find((p) => p.route === to)
          if (target) goTo(target.id)
          else notify(`Không có trang "${to}" trong preview`)
        },
      })
      if (!run.ok && run.error) notify(run.error, 'error')
    },
    [project, notify, values, goTo],
  )

  const fire = useCallback(
    async (node: ComponentNode, event: string, options: FireOptions = {}) => {
      const workflowId = node.events?.[event]
      if (workflowId) await runById(workflowId, options)
    },
    [runById],
  )

  // Sự kiện onLoad của trang: chạy mỗi khi mở trang (hoặc đổi role xem), không chạy lại khi ô nhập thay đổi.
  const runnerRef = useRef(runById)
  useEffect(() => {
    runnerRef.current = runById
  })
  const onLoadId = allowed ? page?.events?.onLoad : undefined
  const loadKey = `${page?.id}:${role}`
  useEffect(() => {
    if (onLoadId) void runnerRef.current(onLoadId)
  }, [loadKey, onLoadId])

  const context = useMemo<PreviewContextValue>(
    () => ({ project, role, values, setValue, notify, fire }),
    [project, role, values, setValue, notify, fire],
  )

  return (
    <PreviewContext.Provider value={context}>
      <div className="rp-app" style={themeCssVars(themeOf(project))}>
        <nav className="rp-sidebar" aria-label="Menu">
          <strong>{project.meta.name}</strong>
          <label className="rp-role">
            <span>Xem với role</span>
            <select aria-label="Xem với role" value={role} onChange={(e) => setRole(e.target.value)}>
              {project.roles.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          {menu.map((p) => (
            <button
              key={p.id}
              type="button"
              className={p.id === page?.id ? 'rp-nav rp-nav-active' : 'rp-nav'}
              onClick={() => goTo(p.id)}
            >
              {p.title}
            </button>
          ))}
        </nav>
        <main className="rp-content">
          {!page && <p>Project chưa có trang nào</p>}
          {page && !allowed && (
            <div>
              <h1>403</h1>
              <p>Role "{role}" không có quyền xem trang này.</p>
            </div>
          )}
          {page && allowed && (
            <div className="rp-page">
              <RenderChildren nodes={page.components} />
            </div>
          )}
          {message && <div className={`rp-toast rp-toast-${message.kind}`} role="status">{message.text}</div>}
        </main>
      </div>
    </PreviewContext.Provider>
  )
}
