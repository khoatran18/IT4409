import { inventorySample, schoolAdminSample, type ProjectSchema } from '@codeflow/schema'
import { describe, expect, it } from 'vitest'
import {
  addPage,
  createPageFromEntity,
  movePage,
  pluralKebab,
  removePage,
  renamePage,
  groupableField,
  setPageEvent,
  setRequireRole,
  setRoute,
  entityRouteWarning,
  validateRoute,
} from './page-operations'

const school = (): ProjectSchema => structuredClone(schoolAdminSample)
const inventory = (): ProjectSchema => structuredClone(inventorySample)

describe('addPage / renamePage', () => {
  it('thêm page với id và route không trùng', () => {
    const first = addPage(school())
    expect(first.id).toBe('p2')
    const second = addPage(first.project)
    expect(second.id).toBe('p3')
    expect(second.project.pages.map((p) => p.route)).toEqual(['/students', '/trang-2', '/trang-3'])
  })

  it('đổi tên trim khoảng trắng, từ chối tên rỗng', () => {
    expect(renamePage(school(), 'p1', '  Sinh viên  ').project.pages[0].title).toBe('Sinh viên')
    const rejected = renamePage(school(), 'p1', '   ')
    expect(rejected.error).toBeDefined()
    expect(rejected.project.pages[0].title).toBe('Sinh viên')
  })
})

describe('removePage', () => {
  it('từ chối xóa page cuối cùng', () => {
    const project = school()
    const result = removePage(project, 'p1')
    expect(result.error).toBeDefined()
    expect(result.project).toBe(project)
  })

  it('xóa page và đếm tham chiếu navigate còn trỏ tới route đã xóa', () => {
    const project = inventory()
    const result = removePage(project, 'new-product')
    expect(result.project.pages.map((p) => p.id)).toEqual(['products', 'dashboard', 'quick-add'])
    expect(result.dangling).toBe(1)
  })
})

describe('entityRouteWarning', () => {
  it('cảnh báo khi route trùng trang tự sinh của entity, kể cả khác tên tham số', () => {
    const project = inventory()
    for (const route of ['/products', '/products/new', '/products/:id', '/products/:productId/edit']) {
      expect(entityRouteWarning(project, route)).toMatch(/không hiện/)
    }
    expect(entityRouteWarning(project, '/inventory')).toBeNull()
  })
})

describe('setRoute / validateRoute', () => {
  it('route phải bắt đầu bằng "/", không có khoảng trắng và không trùng', () => {
    const project = inventory()
    expect(validateRoute(project, 'products')).toMatch(/bắt đầu/)
    expect(validateRoute(project, '/a b')).toMatch(/khoảng trắng/)
    expect(validateRoute(project, '/inventory/new-product')).toMatch(/đã được dùng/)
    expect(validateRoute(project, '/inventory', 'products')).toBeNull()
    expect(setRoute(project, 'new-product', '/inventory').error).toBeDefined()
  })

  it('đổi route cập nhật node navigate trỏ tới route cũ', () => {
    const result = setRoute(inventory(), 'new-product', '/inventory/add')
    expect(result.error).toBeUndefined()
    expect(result.project.pages[1].route).toBe('/inventory/add')
    expect(result.project.workflows[0].nodes[0].config.to).toBe('/inventory/add')
  })
})

describe('setRequireRole / movePage', () => {
  it('chỉ giữ role có trong schema, theo thứ tự của roles', () => {
    const result = setRequireRole(inventory(), 'products', ['manager', 'ghost', 'admin'])
    expect(result.project.pages[0].requireRole).toEqual(['admin', 'manager'])
  })

  it('đổi thứ tự menu; ở biên thì không đổi', () => {
    const project = inventory()
    expect(movePage(project, 'products', 'down').pages.map((p) => p.id)).toEqual(['new-product', 'products', 'dashboard', 'quick-add'])
    expect(movePage(project, 'products', 'up')).toBe(project)
    expect(movePage(project, 'quick-add', 'down')).toBe(project)
  })
})

describe('createPageFromEntity', () => {
  it('List: Heading + Table(đủ cột) + nút Thêm gắn workflow navigate sang /new', () => {
    const result = createPageFromEntity(inventory(), 'Category', 'list')
    const page = result.project.pages.at(-1)!
    expect(page.route).toBe('/categories')
    expect(page.components.map((c) => c.type)).toEqual(['Heading', 'Table', 'Button'])
    expect(page.components[1].props).toMatchObject({ entity: 'Category', columns: ['title'], pageSize: 10 })
    const wfId = page.components[2].events?.onClick
    const wf = result.project.workflows.find((w) => w.id === wfId)
    expect(wf?.nodes[0]).toMatchObject({ type: 'navigate', config: { to: '/categories/new' } })
  })

  it('id component và workflow không trùng với cái đã có', () => {
    const project = school()
    const { project: next } = createPageFromEntity(project, 'Student', 'list')
    const ids = next.pages.flatMap((p) => p.components.map((c) => c.id))
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(next.workflows.map((w) => w.id)).size).toBe(next.workflows.length)
  })

  it('route đã có thì thêm hậu tố', () => {
    const result = createPageFromEntity(school(), 'Student', 'list')
    expect(result.project.pages.at(-1)!.route).toBe('/students-2')
  })

  it('Form: Heading + Form(entity, create)', () => {
    const result = createPageFromEntity(school(), 'Student', 'form')
    const page = result.project.pages.at(-1)!
    expect(page.route).toBe('/students/new')
    expect(page.components.map((c) => c.type)).toEqual(['Heading', 'Form'])
    expect(page.components[1].props).toMatchObject({ entity: 'Student', mode: 'create' })
  })

  it('entity không tồn tại thì báo lỗi', () => {
    const project = school()
    const result = createPageFromEntity(project, 'Nope', 'list')
    expect(result.error).toBeDefined()
    expect(result.project).toBe(project)
  })
})

describe('pluralKebab', () => {
  it.each([
    ['Student', 'students'],
    ['Category', 'categories'],
    ['OrderItem', 'order-items'],
    ['Box', 'boxes'],
    ['Person', 'people'],
  ])('%s -> %s', (name, expected) => expect(pluralKebab(name)).toBe(expected))
})

describe('setPageEvent', () => {
  const withWorkflow = (): ProjectSchema => ({ ...school(), workflows: [{ id: 'wf1', nodes: [], edges: [] }] })

  it('gắn onLoad vào trang rồi gỡ thì xóa hẳn khóa events', () => {
    const attached = setPageEvent(withWorkflow(), 'p1', 'onLoad', 'wf1')
    expect(attached.error).toBeUndefined()
    expect(attached.project.pages[0].events).toEqual({ onLoad: 'wf1' })
    const detached = setPageEvent(attached.project, 'p1', 'onLoad', undefined)
    expect(detached.project.pages[0].events).toBeUndefined()
    expect('events' in detached.project.pages[0]).toBe(false)
  })

  it('từ chối trang hoặc workflow không tồn tại', () => {
    expect(setPageEvent(withWorkflow(), 'zz', 'onLoad', 'wf1').error).toMatch(/trang/)
    expect(setPageEvent(withWorkflow(), 'p1', 'onLoad', 'wf9').error).toMatch(/wf9/)
  })

  it('không đổi project gốc', () => {
    const base = withWorkflow()
    setPageEvent(base, 'p1', 'onLoad', 'wf1')
    expect(base.pages[0].events).toBeUndefined()
  })
})

describe('createPageFromEntity: Dashboard', () => {
  it('Stat đếm + Stat tổng cho tối đa 2 field số + Chart theo field phân loại', () => {
    const result = createPageFromEntity(inventory(), 'Product', 'dashboard')
    expect(result.error).toBeUndefined()
    const page = result.project.pages.at(-1)!
    expect(page.route).toBe('/dashboard-products')
    expect(page.title).toBe('Dashboard Product')
    const [heading, stats, ...charts] = page.components
    expect(heading).toMatchObject({ type: 'Heading', props: { text: 'Dashboard Product' } })
    expect(stats.type).toBe('Container')
    expect(stats.children![0]).toMatchObject({ type: 'Stat', props: { entity: 'Product', metric: 'count' } })
    expect(stats.children!.slice(1).map((c) => c.props.field)).toEqual(['price', 'quantity'])
    expect(charts[0]).toMatchObject({ type: 'Chart', props: { entity: 'Product', groupBy: 'category', metric: 'count', chartType: 'bar' } })
    expect(charts[1]).toMatchObject({ type: 'Chart', props: { groupBy: 'category', metric: 'sum', field: 'price', chartType: 'pie' } })
  })

  it('id component không trùng nhau và không trùng với page khác', () => {
    const base = inventory()
    const first = createPageFromEntity(base, 'Product', 'dashboard').project
    const second = createPageFromEntity(first, 'Product', 'dashboard').project
    const ids: string[] = []
    const walk = (nodes: typeof base.pages[number]['components']) => nodes.forEach((n) => (ids.push(n.id), walk(n.children ?? [])))
    second.pages.forEach((p) => walk(p.components))
    expect(new Set(ids).size).toBe(ids.length)
    expect(second.pages.map((p) => p.route).filter((r) => r.startsWith('/dashboard'))).toEqual(['/dashboard', '/dashboard-products', '/dashboard-products-2'])
  })

  it('entity không có field phân loại thì chỉ có thẻ Stat, không có Chart', () => {
    const project: ProjectSchema = { ...school(), entities: [{ name: 'Metric', ownerOnly: false, fields: [{ name: 'value', type: 'number' }] }] }
    const page = createPageFromEntity(project, 'Metric', 'dashboard').project.pages.at(-1)!
    expect(page.components.map((c) => c.type)).toEqual(['Heading', 'Container'])
  })

  it('groupableField ưu tiên enum, rồi ref, boolean, string, date', () => {
    const entity = (types: string[]) => ({ name: 'E', ownerOnly: false, fields: types.map((t, i) => ({ name: `f${i}`, type: t as 'string', ...(t === 'ref' ? { entity: 'X' } : {}) })) })
    expect(groupableField(entity(['string', 'enum']))).toBe('f1')
    expect(groupableField(entity(['date', 'string', 'ref']))).toBe('f2')
    expect(groupableField(entity(['number', 'text']))).toBeUndefined()
  })
})
