// @vitest-environment jsdom
import { createEmptyProject } from '@codeflow/schema'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { themeOf, useSchemaStore } from '../../core/schema-store'
import { click, mount, setValue, unmountAll } from '../../shared/testing/dom'
import { ThemeTab } from './ThemeTab'

const project = () => useSchemaStore.getState().project
const byLabel = <T extends HTMLElement>(root: HTMLElement, label: string) => root.querySelector<T>(`[aria-label="${label}"]`)!

describe('ThemeTab', () => {
  beforeEach(() => useSchemaStore.getState().load(createEmptyProject('Demo')))
  afterEach(unmountAll)

  it('chọn bộ màu có sẵn', async () => {
    const root = await mount(<ThemeTab />)
    await click([...root.querySelectorAll('.theme-preset')].find((b) => b.textContent === 'Ember (cam)') as HTMLElement)
    expect(themeOf(project()).accent).toBe('#c4501b')
  })

  it('gõ mã màu: sai thì báo lỗi và không lưu, đúng thì lưu', async () => {
    const root = await mount(<ThemeTab />)
    await setValue(byLabel(root, 'Mã màu nhấn'), '#12')
    expect(root.textContent).toContain('#rrggbb')
    expect(project().theme).toBeUndefined()
    await setValue(byLabel(root, 'Mã màu nhấn'), '#6d28d9')
    expect(themeOf(project()).accent).toBe('#6d28d9')
  })

  it('đổi bo góc và về mặc định', async () => {
    const root = await mount(<ThemeTab />)
    await setValue(byLabel(root, 'Độ bo góc'), '12')
    expect(themeOf(project()).radius).toBe(12)
    await click([...root.querySelectorAll('button')].find((b) => b.textContent?.includes('Về mặc định')) as HTMLElement)
    expect(project().theme).toBeUndefined()
  })
})
