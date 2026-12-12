// [CodeFlow · frontend Studio]
// Tab Design: ghép Thiết kế (Palette, Canvas, Thuộc tính, Trang), Workflow và Xem trước, có kéo
// thả.

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { schoolAdminSample } from '@codeflow/schema'
import { MousePointer2, Workflow, Eye, FlaskConical } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSchemaStore } from '../../core/schema-store'
import { WorkflowEditor } from '../workflow'
import { Canvas } from './canvas/Canvas'
import type { DropData } from './canvas/drag'
import type { NodeDragData } from './canvas/NodeView'
import { PagesPanel } from './pages/PagesPanel'
import { Palette, type PaletteDragData } from './palette/Palette'
import { PreviewPane } from './preview/PreviewPane'
import { Properties } from './properties/Properties'
import './EditorPage.css'

/** Với các vùng thả lồng nhau, chọn vùng nhỏ nhất chứa con trỏ (khe chèn hoặc Container trong cùng). */
const innermostWithin: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  const area = (id: string | number) => {
    const rect = args.droppableRects.get(id)
    return rect ? rect.width * rect.height : Infinity
  }
  return hits.sort((a, b) => area(a.id) - area(b.id))
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  )
}

export function EditorPage() {
  const pages = useSchemaStore((s) => s.project.pages)
  const add = useSchemaStore((s) => s.add)
  const move = useSchemaStore((s) => s.move)
  const load = useSchemaStore((s) => s.load)
  const [chosenPageId, setChosenPageId] = useState<string>()
  const [mode, setMode] = useState<'design' | 'workflow' | 'preview'>('design')
  const [workflowId, setWorkflowId] = useState<string>()
  const [dragLabel, setDragLabel] = useState<string>()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const page = pages.find((p) => p.id === chosenPageId) ?? pages[0]

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (mode !== 'design') return
      if ((e.key !== 'Delete' && e.key !== 'Backspace') || isTyping(e.target)) return
      const { selectedId, remove } = useSchemaStore.getState()
      if (!selectedId) return
      e.preventDefault()
      remove(selectedId)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [mode])

  function openWorkflow(id: string) {
    setWorkflowId(id)
    setMode('workflow')
  }

  function handleDragStart({ active }: DragStartEvent) {
    setDragLabel((active.data.current as { label?: string } | undefined)?.label)
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setDragLabel(undefined)
    const target = over?.data.current as DropData | undefined
    if (!target || !page) return
    const dragged = active.data.current as Partial<PaletteDragData & NodeDragData> | undefined
    const index = target.index ?? Infinity
    if (dragged?.componentType) add(page.id, target.parentId, dragged.componentType, target.index)
    else if (dragged?.nodeId) move(dragged.nodeId, page.id, target.parentId, index)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={innermostWithin}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setDragLabel(undefined)}
    >
      <div className="editor-shell">
        <div className="editor-toolbar">
          <button type="button" aria-pressed={mode === 'design'} onClick={() => setMode('design')}>
            <MousePointer2 size={15} aria-hidden />
            Thiết kế
          </button>
          <button type="button" aria-pressed={mode === 'workflow'} onClick={() => setMode('workflow')}>
            <Workflow size={15} aria-hidden />
            Workflow
          </button>
          <button type="button" aria-pressed={mode === 'preview'} onClick={() => setMode('preview')}>
            <Eye size={15} aria-hidden />
            Xem trước
          </button>
          {import.meta.env.DEV && (
            <button type="button" onClick={() => load(structuredClone(schoolAdminSample))}>
              <FlaskConical size={15} aria-hidden />
              Nạp schema mẫu
            </button>
          )}
        </div>
        <div className={mode === 'design' ? 'editor' : 'editor editor-preview'}>
          {mode === 'design' && (
            <div className="editor-side">
              <PagesPanel pageId={page?.id} onSelect={setChosenPageId} onOpenWorkflow={openWorkflow} />
              <Palette />
            </div>
          )}
          <div className="editor-main">
            {mode === 'preview' ? (
              <div className="canvas">
                <PreviewPane pageId={page?.id} />
              </div>
            ) : mode === 'workflow' ? (
              <WorkflowEditor workflowId={workflowId} onSelectWorkflow={setWorkflowId} />
            ) : page ? (
              <Canvas pageId={page.id} />
            ) : (
              <p className="hint">Project chưa có trang nào</p>
            )}
          </div>
          {mode === 'design' && <Properties onOpenWorkflow={openWorkflow} />}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>{dragLabel ? <div className="drag-chip">{dragLabel}</div> : null}</DragOverlay>
    </DndContext>
  )
}
