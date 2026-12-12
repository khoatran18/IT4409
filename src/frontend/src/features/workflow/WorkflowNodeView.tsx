// [CodeFlow · frontend Studio]
// Cách vẽ một node trên sơ đồ workflow (icon, tóm tắt, điểm nối, lỗi).

import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { getNode } from '../../core/registry'
import { NodeIcon } from './NodeIcon'

export interface WorkflowNodeData extends Record<string, unknown> {
  type: string
  summary: string
  order?: number
  errors: string[]
}

export type WorkflowFlowNode = Node<WorkflowNodeData, 'workflow'>

export function WorkflowNodeView({ id, data, selected }: NodeProps<WorkflowFlowNode>) {
  const def = getNode(data.type)
  const branches = def?.branches ?? []
  const classes = [
    'wf-node',
    selected ? 'wf-node-selected' : '',
    data.errors.length > 0 ? 'wf-node-invalid' : '',
    branches.length > 0 ? 'wf-node-branching' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <div className={classes} data-node-id={id} data-node-type={data.type} title={data.errors.join('\n')}>
      <Handle type="target" position={Position.Left} />
      <div className="wf-node-title">
        {data.order !== undefined && <span className="wf-node-order">{data.order}</span>}
        <NodeIcon type={data.type} />
        {def?.label ?? data.type}
      </div>
      <div className="wf-node-summary">{data.summary}</div>
      {branches.length > 0 ? (
        branches.map((branch, i) => {
          const top = `${((i + 1) / (branches.length + 1)) * 100}%`
          return (
            <span key={branch}>
              <Handle type="source" position={Position.Right} id={branch} style={{ top }} />
              <span className={`wf-branch wf-branch-${branch}`} style={{ top }}>
                {def?.branchLabels?.[branch] ?? branch}
              </span>
            </span>
          )
        })
      ) : (
        <Handle type="source" position={Position.Right} />
      )}
    </div>
  )
}
