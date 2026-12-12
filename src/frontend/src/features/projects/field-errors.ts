// [CodeFlow · frontend Studio]
// Đổi lỗi từ backend (theo đường dẫn trong schema) thành lỗi hiện đúng ô tương ứng.

import { createContext, useContext } from 'react'
import type { ComponentNode, ProjectSchema } from '@codeflow/schema'

export const ProjectFieldErrors = createContext<Readonly<Record<string, string>>>({})

export function useProjectFieldErrors() {
  const errors = useContext(ProjectFieldErrors)
  return (path: string) => errors[path] ??
    Object.entries(errors).find(([key]) => key.startsWith(`${path}[`))?.[1]
}

export function componentPath(project: ProjectSchema, id: string): string | undefined {
  function find(nodes: ComponentNode[], base: string): string | undefined {
    for (const [index, node] of nodes.entries()) {
      const path = `${base}[${index}]`
      if (node.id === id) return path
      const child = node.children && find(node.children, `${path}.children`)
      if (child) return child
    }
  }
  for (const [index, page] of project.pages.entries()) {
    const result = find(page.components, `pages[${index}].components`)
    if (result) return result
  }
}
