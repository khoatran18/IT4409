// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { click, flush, mount, unmountAll } from '../../shared/testing/dom'
import { codeApi } from './api'
import { CodeTab } from './CodeTab'

describe('CodeTab', () => {
  beforeEach(() => vi.restoreAllMocks())
  afterEach(unmountAll)

  it('liệt kê file, mặc định mở README.md, bấm file khác thì đổi nội dung (chỉ đọc)', async () => {
    vi.spyOn(codeApi, 'files').mockResolvedValue([
      { path: '.env.example', content: 'JWT_SECRET=x' },
      { path: 'README.md', content: '# Hướng dẫn' },
    ])
    const root = await mount(<CodeTab projectId="p1" dirty={false} />)
    await flush()
    expect(root.querySelectorAll('.code-tab__files li')).toHaveLength(2)
    expect(root.querySelector('pre')?.textContent).toBe('# Hướng dẫn')
    expect(root.querySelector('textarea')).toBeNull()

    await click([...root.querySelectorAll('button')].find((b) => b.textContent === '.env.example')!)
    expect(root.querySelector('pre')?.textContent).toBe('JWT_SECRET=x')
    expect(root.querySelector('h3')?.textContent).toBe('.env.example')
  })

  it('nhắc khi có thay đổi chưa lưu', async () => {
    vi.spyOn(codeApi, 'files').mockResolvedValue([])
    const root = await mount(<CodeTab projectId="p1" dirty />)
    await flush()
    expect(root.textContent).toContain('Có thay đổi chưa lưu')
  })

  it('schema không hợp lệ thì hiện lỗi 422 kèm chi tiết', async () => {
    vi.spyOn(codeApi, 'files').mockRejectedValue(
      Object.assign(new Error('422'), {
        isAxiosError: true,
        response: {
          status: 422,
          data: { error: { code: 'VALIDATION_ERROR', message: 'Schema không hợp lệ', details: [{ path: 'pages[0].components[0].props.entity', message: 'Chưa chọn entity' }] } },
        },
      }),
    )
    const root = await mount(<CodeTab projectId="p1" dirty={false} />)
    await flush()
    const alert = root.querySelector('[role="alert"]')?.textContent
    expect(alert).toContain('Schema không hợp lệ')
    expect(alert).toContain('pages[0].components[0].props.entity: Chưa chọn entity')
    expect(root.querySelector('pre')).toBeNull()
  })
})
