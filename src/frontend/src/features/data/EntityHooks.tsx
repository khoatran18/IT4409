// [CodeFlow · frontend Studio]
// Phần Hook phía server của tab Data: chọn workflow chạy sau khi tạo, sửa, xóa bản ghi của entity.

import { ENTITY_HOOKS, type Entity } from '@codeflow/schema'
import { Server } from 'lucide-react'
import { addWorkflow, setEntityHook, updateProject, usedByUi, useSchemaStore, type EntityHook } from '../../core/schema-store'

const LABELS: Record<EntityHook, string> = {
  afterCreate: 'Sau khi tạo bản ghi (afterCreate)',
  afterUpdate: 'Sau khi sửa bản ghi (afterUpdate)',
  afterDelete: 'Sau khi xóa bản ghi (afterDelete)',
}

/**
 * Hook phía server của entity: chọn workflow chạy trên backend của app sinh ra sau khi tạo/sửa/xóa thành công.
 * Workflow hook chỉ dùng được Call API, Condition, Set variable và For each; dữ liệu là bản ghi (`{{values.field}}`)
 * và `{{params.id}}`, `{{params.event}}`.
 */
export function EntityHooks({ entity }: { entity: Entity }) {
  const workflows = useSchemaStore((s) => s.project.workflows)
  const project = useSchemaStore((s) => s.project)

  function create(event: EntityHook) {
    updateProject((p) => {
      const created = addWorkflow(p)
      return setEntityHook(created.project, entity.name, event, created.id)
    })
  }

  return (
    <section className="data-hooks" aria-label="Hook phía server">
      <h2>
        <Server size={16} aria-hidden /> Hook phía server
      </h2>
      <p className="hint">
        Workflow chạy trên backend của app sinh ra sau khi thao tác ghi thành công (không qua phân quyền, lỗi của hook chỉ được ghi log). Thiết kế workflow ở tab Design, chế độ Workflow.
      </p>
      {ENTITY_HOOKS.map((event) => {
        const current = entity.hooks?.[event] ?? ''
        return (
          <div className="data-hook" key={event}>
            <label htmlFor={`hook-${event}`}>{LABELS[event]}</label>
            <select
              id={`hook-${event}`}
              className="ui-select"
              value={current}
              onChange={(e) => updateProject((p) => setEntityHook(p, entity.name, event, e.target.value || undefined))}
            >
              <option value="">-- không --</option>
              {current && !workflows.some((w) => w.id === current) && <option value={current}>{current} (không tồn tại)</option>}
              {workflows.map((w) => (
                // workflow đang gắn vào sự kiện giao diện không dùng làm hook được (trừ khi đang là hook này)
                <option key={w.id} value={w.id} disabled={usedByUi(project, w.id) && w.id !== current}>
                  {w.id}
                  {usedByUi(project, w.id) && w.id !== current ? ' (đang dùng cho giao diện)' : ''}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => create(event)}>
              Tạo workflow mới
            </button>
          </div>
        )
      })}
    </section>
  )
}
