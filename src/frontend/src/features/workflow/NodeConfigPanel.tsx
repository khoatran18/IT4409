// [CodeFlow · frontend Studio]
// Bảng cấu hình node đang chọn, kèm gợi ý bấm chọn tên values.

import { workflowValueNames, type WorkflowNode } from '@codeflow/schema'
import { workflowPropError } from '../../core/registry/prop-validation'
import { configErrors, defaultConfig, getNode } from '../../core/registry'
import { removeNode, routeChoices, updateNodeConfig, useSchemaStore } from '../../core/schema-store'
import { PropControl } from '../design/properties/PropControl'
import { useProjectFieldErrors } from '../projects/field-errors'
import { applyToProject } from './actions'

/** Ô nhận `{{values.tên}}`: payload (mỗi dòng một field), văn bản của thông báo, câu hỏi, giá trị biến, và so sánh của Condition. */
function suggestionKind(node: WorkflowNode, prop: string): 'line' | 'text' | 'field' | null {
  if (node.type === 'callApi' && prop === 'payload') return 'line'
  if (node.type === 'condition' && prop === 'value') return 'text'
  if (node.type === 'condition' && prop === 'field') return node.config.source === undefined || node.config.source === 'values' ? 'field' : null
  if ((node.type === 'showMessage' || node.type === 'confirm') && prop === 'text') return 'text'
  if (node.type === 'setVariable' && prop === 'value') return 'text'
  return null
}

/** Gợi ý bấm chọn các tên values đã có; không bắt buộc, vẫn gõ tay được. */
function ValueSuggestions({ node, prop, current, names, onPick }: { node: WorkflowNode; prop: string; current: unknown; names: string[]; onPick: (value: unknown) => void }) {
  const kind = suggestionKind(node, prop)
  if (!kind) return null
  if (names.length === 0) {
    return <span className="hint prop-help">Chưa có tên values nào để chọn: workflow này chưa gắn vào nút, trang, bảng hoặc hook, hoặc trang chưa có ô nhập đặt bindField.</span>
  }
  function pick(name: string) {
    if (kind === 'field') return onPick(name)
    const token = `{{values.${name}}}`
    if (kind === 'line') {
      const lines = Array.isArray(current) ? current.filter((line): line is string => typeof line === 'string') : []
      return onPick([...lines, `${name}=${token}`])
    }
    const text = typeof current === 'string' ? current : ''
    onPick(text ? `${text} ${token}` : token)
  }
  return (
    <span className="wf-suggest" aria-label="Gợi ý tên values">
      <span className="hint">Chọn nhanh:</span>
      {names.map((name) => (
        <button key={name} type="button" className="wf-suggest-chip" onClick={() => pick(name)}>
          {name}
        </button>
      ))}
    </span>
  )
}

export function NodeConfigPanel({ workflowId, node }: { workflowId: string; node: WorkflowNode }) {
  const project = useSchemaStore((s) => s.project)
  const serverError = useProjectFieldErrors()
  const workflowIndex = project.workflows.findIndex((item) => item.id === workflowId)
  const nodeIndex = project.workflows[workflowIndex]?.nodes.findIndex((item) => item.id === node.id)
  const path = `workflows[${workflowIndex}].nodes[${nodeIndex}].config`
  const def = getNode(node.type)
  if (!def) return <p className="hint">Loại node "{node.type}" chưa đăng ký</p>

  const merged = { ...defaultConfig(node.type), ...node.config }
  const errors = configErrors(node.type, node.config)
  const hidden = def.hidden?.(merged) ?? []
  const routes = routeChoices(project)
  const valueNames = workflowValueNames(project, workflowId)
  const entity = project.entities.find((e) => e.name === merged.entity)

  return (
    <div className="wf-config">
      <p>
        {def.label} <span className="hint">({node.id})</span>
      </p>
      {Object.entries(def.config)
        .filter(([name]) => !hidden.includes(name))
        .map(([name, propDef]) => (
          <div key={`${node.id}-${name}`} className={errors[name] ? 'prop prop-invalid' : 'prop'}>
            <label htmlFor={`prop-${name}`}>
              {name}
              {propDef.required && <span className="prop-required"> *</span>}
            </label>
            <PropControl
              name={name}
              def={propDef}
              value={merged[name]}
              entities={project.entities}
              entity={entity}
              routes={routes}
              invalid={Boolean(errors[name])}
              error={serverError(`${path}.${name}`) ?? errors[name]}
              validate={(value) => {
                const format = workflowPropError(node.type, name, propDef, value)
                if (format) return format
                const next = { ...merged, [name]: value }
                const error = def.validate?.(next)[name]
                if (error && error !== 'Bắt buộc') return error
              }}
              onChange={(value) => applyToProject((p) => updateNodeConfig(p, workflowId, node.id, { [name]: value }))}
            />
            {propDef.help && <span className="hint prop-help">{propDef.help}</span>}
            <ValueSuggestions
              node={node}
              prop={name}
              current={merged[name]}
              names={valueNames}
              onPick={(value) => applyToProject((p) => updateNodeConfig(p, workflowId, node.id, { [name]: value }))}
            />
          </div>
        ))}
      <button type="button" className="prop-delete" onClick={() => applyToProject((p) => removeNode(p, workflowId, node.id))}>
        Xóa node
      </button>
    </div>
  )
}
