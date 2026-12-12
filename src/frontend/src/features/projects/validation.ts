// [CodeFlow · frontend Studio]
// Kiểm tra toàn bộ project phía Studio trước khi lưu hoặc Generate, gom lỗi theo tab để chỉ cho
// người dùng chỗ cần sửa.

import { COMPONENT_PROP_RULES, parseMapping, projectDraftSchema, validateComponentProps, type ComponentNode, type ProjectSchema } from '@codeflow/schema'
import { configErrors, get, getNode, missingRequired } from '../../core/registry'
import { workflowPropError } from '../../core/registry/prop-validation'
import { middlewareIssues, pageTitleError, pluralKebab, roleNameError, routeChoices, stripDiacritics, validateRoute, validOrigin } from '../../core/schema-store'
import { LIMITS, nameError } from '../../shared/validation'
import { validateEntities } from '../data/validation'

interface Issue {
  path: string
  message: string
}

const blank = (value: unknown) => value === undefined || value === null ||
  (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && value.length === 0)

export function validateStudioProject(project: ProjectSchema, generate = false): Issue[] {
  const issues: Issue[] = []
  const seen = new Set<string>()
  const add = (path: string, message?: string | null) => {
    if (!message || seen.has(path)) return
    seen.add(path)
    issues.push({ path, message })
  }
  for (const issue of validateEntities(project)) {
    if (generate || !issue.incomplete) add(issue.path, issue.message)
  }

  const shape = projectDraftSchema.safeParse(project)
  if (!shape.success) {
    for (const issue of shape.error.issues) {
      const path = issue.path.map((part, index) => typeof part === 'number' ? `[${part}]` : `${index ? '.' : ''}${String(part)}`).join('')
      add(path, 'Dữ liệu không đúng định dạng')
    }
  }

  add('meta.name', nameError(project.meta.name, LIMITS.projectName))
  if (generate) {
    const slug = stripDiacritics(project.meta.name)
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .split(/[^A-Za-z0-9]+/).filter(Boolean).join('-').toLowerCase()
    // Tên chỉ gồm giá trị đặc biệt có thể bị đọc thành số hoặc boolean trong YAML của Docker Compose.
    if (!slug || /^(?:[0-9]+(?:e-?[0-9]+)?|0x[0-9a-f]+|0o[0-7]+|0b[01]+|true|false|null)$/.test(slug)) {
      add('meta.name', 'Tên dự án cần có chữ và dùng được làm tên ứng dụng')
    }
  }

  const roles = new Set<string>()
  project.roles.forEach((role, index) => {
    add(`roles[${index}]`, roleNameError(project, role, role))
    if (roles.has(role)) add(`roles[${index}]`, 'Tên role bị trùng')
    roles.add(role)
  })

  const entityNames = new Set(project.entities.map((entity) => entity.name))
  const workflows = new Set(project.workflows.map((workflow) => workflow.id))
  const usedWorkflows = new Set<string>()
  const routes = [
    '/', ...routeChoices(project), '/login', '/users', '/account/password',
    ...(project.auth.allowSelfRegister ? ['/register'] : []),
    ...project.entities.flatMap(({ name }) => [`/${pluralKebab(name)}/:id`, `/${pluralKebab(name)}/:id/edit`]),
  ]
  const matchesRoute = (value: string) => !value.includes(':') && routes.some((route) => {
    const target = value.toLowerCase().split('/')
    const parts = route.toLowerCase().split('/')
    return target.length === parts.length && parts.every((part, i) => part.startsWith(':') ? Boolean(target[i]) : part === target[i])
  })
  const checkEvents = (events: Record<string, string> | undefined, path: string) => {
    for (const [event, id] of Object.entries(events ?? {})) {
      if (workflows.has(id)) usedWorkflows.add(id)
      else add(`${path}.events.${event}`, 'Workflow đã chọn không còn tồn tại')
    }
  }
  const checkComponents = (nodes: ComponentNode[], path: string, route: string) => {
    nodes.forEach((node, index) => {
      const at = `${path}[${index}]`
      if (!Object.hasOwn(COMPONENT_PROP_RULES, node.type)) add(`${at}.type`, 'Thành phần này không được hỗ trợ')
      for (const issue of validateComponentProps(node.type, node.props, LIMITS)) add(`${at}.props.${issue.path}`, issue.message)
      if (generate) {
        for (const name of missingRequired(node)) add(`${at}.props.${name}`, 'Cần điền mục này')
        if (node.type === 'Select' && blank(node.props.entity) && blank(node.props.options)) {
          add(`${at}.props.options`, 'Nhập lựa chọn hoặc chọn entity')
        }
        if ((node.type === 'Stat' || node.type === 'Chart') &&
            !blank(node.props.metric) && node.props.metric !== 'count' && blank(node.props.field)) {
          add(`${at}.props.field`, 'Chọn field để tính thống kê')
        }
        if (node.type === 'Stat' || node.type === 'Chart') {
          const { filterField, filterValue } = node.props
          if (blank(filterField) !== blank(filterValue)) {
            add(`${at}.props.${blank(filterField) ? 'filterField' : 'filterValue'}`, 'Chọn trường lọc và nhập giá trị')
          }
        }
        if (node.type === 'Form' && node.props.mode === 'edit' && !route.split('/').includes(':id')) {
          add(`${at}.props.mode`, 'Trang sửa cần có :id trong đường dẫn')
        }
        for (const [name, prop] of Object.entries(get(node.type)?.props ?? {})) {
          if (prop.type === 'entityRef' && !blank(node.props[name]) && !entityNames.has(String(node.props[name]))) {
            add(`${at}.props.${name}`, 'Entity đã chọn không còn tồn tại')
          }
        }
        checkEvents(node.events, at)
      }
      if (node.children) checkComponents(node.children, `${at}.children`, route)
    })
  }

  project.pages.forEach((page, index) => {
    const path = `pages[${index}]`
    add(`${path}.title`, pageTitleError(page.title))
    add(`${path}.route`, validateRoute(project, page.route, page.id))
    if (generate) {
      checkEvents(page.events, path)
      if (index === 0 && page.route.split('/').some((part) => part.startsWith(':'))) {
        add(`${path}.route`, 'Đặt một trang có đường dẫn cố định ở đầu danh sách')
      }
      if (page.requireRole.some((role) => !roles.has(role))) add(`${path}.requireRole`, 'Role đã chọn không còn tồn tại')
    }
    checkComponents(page.components, `${path}.components`, page.route)
  })

  if (generate) project.entities.forEach((entity, index) => checkEvents(entity.hooks, `entities[${index}]`))

  project.workflows.forEach((workflow, index) => {
    if (generate) {
      if (usedWorkflows.has(workflow.id) && workflow.nodes.length === 0) {
        add(`workflows[${index}].nodes`, 'Thêm ít nhất một bước cho workflow đang dùng')
      }
      const ids = new Set(workflow.nodes.map((node) => node.id))
      workflow.edges.forEach((edge, edgeIndex) => {
        if (!ids.has(edge.from) || !ids.has(edge.to)) add(`workflows[${index}].edges[${edgeIndex}]`, 'Bước được nối không còn tồn tại')
      })
    }
    workflow.nodes.forEach((node, nodeIndex) => {
      const at = `workflows[${index}].nodes[${nodeIndex}].config`
      for (const [name, value] of Object.entries(node.config)) {
        const prop = getNode(node.type)?.config[name]
        add(`${at}.${name}`, prop ? workflowPropError(node.type, name, prop, value) : 'Mục cấu hình không được hỗ trợ')
      }
      for (const [name, message] of Object.entries(configErrors(node.type, node.config))) {
        if (generate || message !== 'Bắt buộc') add(`${at}.${name}`, message)
      }
      if (generate && (node.type === 'confirm' || node.type === 'showMessage') && blank(node.config.text)) {
        add(`${at}.text`, 'Nhập nội dung thông báo')
      }
      if (generate && node.type === 'callApi') {
        const { entity, payload } = node.config
        const selected = project.entities.find((item) => item.name === entity)
        if (!blank(entity) && !selected) add(`${at}.entity`, 'Entity đã chọn không còn tồn tại')
        if (Array.isArray(payload)) {
          const keys = parseMapping(payload).map(([key]) => key)
          if (selected && keys.some((key) => !selected.fields.some((field) => key === (field.type === 'ref' ? `${field.name}Id` : field.name)))) {
            add(`${at}.payload`, 'Dữ liệu gửi đi có field không tồn tại')
          }
          if (new Set(keys).size !== keys.length) add(`${at}.payload`, 'Dữ liệu gửi đi có field bị trùng')
        }
      }
      if (generate && node.type === 'navigate' && !blank(node.config.to) && !matchesRoute(String(node.config.to))) {
        add(`${at}.to`, 'Đường dẫn đã chọn không còn tồn tại')
      }
    })
  })

  const origins = project.middleware?.cors?.origins ?? []
  origins.forEach((origin, index) => {
    if (!validOrigin(origin) || origins.indexOf(origin) !== index) {
      add(`middleware.cors.origins[${index}]`, 'Địa chỉ web không hợp lệ hoặc bị trùng')
    }
  })

  if (generate) for (const message of middlewareIssues(project)) add('middleware.cors.origins', message)
  return issues
}

const FIELD_NAMES: Record<string, string> = {
  name: 'Tên', type: 'Kiểu', title: 'Tên trang', route: 'Đường dẫn', entity: 'Entity',
  default: 'Mặc định', options: 'Lựa chọn', required: 'Bắt buộc', displayField: 'Nhãn hiển thị',
  adminEmail: 'Email admin', adminPassword: 'Mật khẩu admin', origins: 'Địa chỉ cho phép',
  accent: 'Mã màu', radius: 'Bo góc', field: 'Field', props: 'Thuộc tính', config: 'Cấu hình',
  level: 'Cấp tiêu đề', columns: 'Cột', pageSize: 'Số dòng mỗi trang', gap: 'Khoảng cách',
  text: 'Nội dung', label: 'Nhãn', to: 'Trang đích', ms: 'Thời gian chờ', payload: 'Dữ liệu gửi đi',
  filterField: 'Trường lọc', filterValue: 'Giá trị lọc',
}

export function normalizeIssuePath(path: string): string {
  return path.replace(/^schema(?:\.|$)/, '').replace(/\.(\d+)(?=\.|$)/g, '[$1]')
}

export function issueLocation(project: ProjectSchema, path: string): string {
  const [root, ...parts] = normalizeIssuePath(path).match(/[^.[\]]+/g) ?? []
  const [index, section, item] = parts
  const label = FIELD_NAMES[parts.at(-1) ?? root ?? ''] ?? ''
  switch (root) {
    case 'entities': {
      const entity = project.entities[Number(index)]
      return ['Data', entity?.name || `Entity ${Number(index) + 1 || ''}`.trim(),
        section === 'fields' && item !== undefined ? `Field thứ ${Number(item) + 1}` : '', label].filter(Boolean).join(' › ')
    }
    case 'pages': {
      const page = project.pages[Number(index)]
      let nodes: ComponentNode[] | undefined = page?.components
      let node: ComponentNode | undefined
      for (let i = 1; i < parts.length - 1; i++) {
        if (parts[i] === 'components' || parts[i] === 'children') {
          node = nodes?.[Number(parts[++i])]
          nodes = node?.children
        }
      }
      const name = parts.at(-1)
      return ['Design', page?.title, node ? get(node.type)?.label ?? node.type : '', label || (node && name && get(node.type)?.props[name] ? name : '')]
        .filter(Boolean).join(' › ')
    }
    case 'workflows': {
      const workflow = project.workflows[Number(index)]
      const node = workflow?.nodes[Number(item)]
      return ['Design', 'Workflow', workflow?.id, node && getNode(node.type)?.label, label].filter(Boolean).join(' › ')
    }
    case 'roles': return ['Roles', project.roles[Number(index)]].filter(Boolean).join(' › ')
    case 'permissions': return 'Roles › Quyền theo entity'
    case 'middleware': return ['Bảo mật', label].filter(Boolean).join(' › ')
    case 'theme': return ['Giao diện', label].filter(Boolean).join(' › ')
    case 'meta': return 'Tên project'
    default: return label || 'Dự án'
  }
}

export function issueTab(path: string): string {
  const root = normalizeIssuePath(path).split(/[.[]/)[0]
  switch (root) {
    case 'pages':
    case 'workflows': return 'design'
    case 'roles':
    case 'permissions': return 'roles'
    case 'theme': return 'theme'
    case 'middleware': return 'security'
    default: return 'data'
  }
}
