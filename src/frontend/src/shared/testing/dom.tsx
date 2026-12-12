// [CodeFlow · frontend Studio]
// Công cụ viết test giao diện (mount, gõ, bấm) cho frontend Studio; không có trong bản chạy thật.

import type { ReactNode } from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mounted: Root[] = []

export async function mount(element: ReactNode): Promise<HTMLElement> {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  mounted.push(root)
  await act(async () => root.render(element))
  return container
}

export async function unmountAll(): Promise<void> {
  await act(async () => mounted.splice(0).forEach((root) => root.unmount()))
  document.body.replaceChildren()
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

/** Gán giá trị cho control React quản lý rồi phát sự kiện để onChange chạy. */
export async function setValue(el: Control, value: string): Promise<void> {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
  Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value)
  await act(async () => {
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  })
}

export async function click(el: HTMLElement): Promise<void> {
  await act(async () => el.click())
}

export async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

export async function blur(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  })
}
