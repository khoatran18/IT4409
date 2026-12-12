// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Giới hạn dữ liệu theo DB (độ dài tên, chuỗi, text, năm), tên dành riêng, route dành riêng, quy
// tắc route entity. Một nguồn duy nhất cho mọi lớp kiểm tra.

import { type Entity, type Field, type ProjectSchema } from '@codeflow/schema';
import { kebabCase, plural } from '../generator/helpers/case';
import { RESERVED_ENTITY_NAMES } from './component-registry';

/**
 * Ràng buộc theo cơ sở dữ liệu và mã sinh ra, kiểm tra cả trên bản nháp.
 */
export const LIMITS = {
  /** Tên project; kebab-case của nó thành tên database và compose project (PostgreSQL cắt ở 63 ký tự) */
  projectName: 60,
  /** Tên entity và field: thành tên bảng/cột (PostgreSQL 63, MySQL 64), còn chừa chỗ cho hậu tố số nhiều và `Id` */
  identifier: 50,
  /** VARCHAR(255) của MySQL và `.max(255)` của schema Zod sinh ra */
  string: 255,
  /** `.max(65535)` của schema Zod sinh ra; MySQL dùng MEDIUMTEXT nên còn dư */
  text: 65535,
  enumOptions: 100,
  pageTitle: 100,
  pageRoute: 200,
  /** Năm nhỏ nhất và lớn nhất mà cả PostgreSQL lẫn MySQL (DATETIME: 1000 đến 9999) lưu được */
  yearMin: 1000,
  yearMax: 9999,
} as const;

/** Tên field trùng thuộc tính có sẵn của mọi object JS làm hỏng bảng tra cứu theo tên field */
export const PROTOTYPE_FIELD_NAMES = [
  'constructor',
  'prototype',
  '__proto__',
  'toString',
  'valueOf',
  'hasOwnProperty',
] as const;

/** Segment `/api/<segment>` và thư mục module đã có sẵn trong app sinh ra */
const RESERVED_SEGMENTS = new Set(['auth', 'users', 'health']);

/** Route cố định của app sinh ra; page tùy biến không được dùng */
export const RESERVED_ROUTES = [
  '/login',
  '/register',
  '/users',
  '/account/password',
] as const;

const ROUTE_PATTERN = /^\/[A-Za-z0-9_\-/:.]*$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface LimitIssue {
  path: string;
  code: 'REQUIRED' | 'UNKNOWN_REF' | 'DUPLICATE' | 'INVALID';
  message: string;
}

export function isValidIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (year < LIMITS.yearMin || year > LIMITS.yearMax) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function checkField(field: Field, path: string): LimitIssue[] {
  const issues: LimitIssue[] = [];
  const add = (p: string, code: LimitIssue['code'], message: string) =>
    issues.push({ path: p, code, message });

  if (field.name.length > LIMITS.identifier) {
    add(
      `${path}.name`,
      'INVALID',
      `Tên field tối đa ${LIMITS.identifier} ký tự`,
    );
  }
  if (!isSafeKey(field.name)) {
    add(
      `${path}.name`,
      'INVALID',
      `Tên field "${field.name}" trùng thuộc tính có sẵn của JavaScript`,
    );
  }
  if (field.type === 'boolean' && field.unique) {
    add(`${path}.unique`, 'INVALID', 'Field boolean không thể unique');
  }

  const def = field.default;
  if (def !== undefined) {
    if (
      field.type === 'string' &&
      typeof def === 'string' &&
      def.length > LIMITS.string
    ) {
      add(
        `${path}.default`,
        'INVALID',
        `Giá trị mặc định tối đa ${LIMITS.string} ký tự`,
      );
    }
    if (
      field.type === 'text' &&
      typeof def === 'string' &&
      def.length > LIMITS.text
    ) {
      add(
        `${path}.default`,
        'INVALID',
        `Giá trị mặc định tối đa ${LIMITS.text} ký tự`,
      );
    }
    if (
      field.type === 'number' &&
      typeof def === 'number' &&
      !Number.isFinite(def)
    ) {
      add(`${path}.default`, 'INVALID', 'Giá trị mặc định phải là số hữu hạn');
    }
  }
  if (field.options !== undefined) {
    const options = field.options ?? [];
    if (options.length > LIMITS.enumOptions) {
      add(
        `${path}.options`,
        'INVALID',
        `Tối đa ${LIMITS.enumOptions} lựa chọn`,
      );
    }
    options.forEach((option, i) => {
      if (option.length > LIMITS.string) {
        add(
          `${path}.options[${i}]`,
          'INVALID',
          `Lựa chọn tối đa ${LIMITS.string} ký tự`,
        );
      }
    });
  }
  return issues;
}

function checkEntityNames(entities: Entity[]): LimitIssue[] {
  const issues: LimitIssue[] = [];
  const plurals = new Map<string, string>();
  const dirs = new Set<string>();
  entities.forEach((entity, i) => {
    const path = `entities[${i}].name`;
    if (entity.name.length > LIMITS.identifier) {
      issues.push({
        path,
        code: 'INVALID',
        message: `Tên entity tối đa ${LIMITS.identifier} ký tự`,
      });
      return;
    }
    const dir = kebabCase(entity.name);
    // Tên dành riêng (User, RefreshToken) và tên trùng kiểu chữ đã được checkEntities báo
    const reported =
      (RESERVED_ENTITY_NAMES as readonly string[]).includes(entity.name) ||
      dirs.has(dir);
    dirs.add(dir);
    if (reported) return;
    if (!isSafeEntityName(entity.name)) {
      issues.push({
        path,
        code: 'INVALID',
        message: 'Tên bảng này dành riêng cho hệ thống',
      });
      return;
    }
    const route = kebabCase(plural(entity.name));
    for (const segment of [dir, route]) {
      if (RESERVED_SEGMENTS.has(segment)) {
        issues.push({
          path,
          code: 'INVALID',
          message: `Tên entity "${entity.name}" trùng module hoặc route có sẵn của ứng dụng (${segment})`,
        });
        break;
      }
    }
    const other = plurals.get(route);
    if (other !== undefined && other !== entity.name) {
      issues.push({
        path,
        code: 'DUPLICATE',
        message: `Entity "${entity.name}" trùng route /api/${route} với "${other}"`,
      });
    }
    plurals.set(route, entity.name);
  });
  return issues;
}

/** Mọi kiểm tra giới hạn theo database và theo code sinh ra, trả về danh sách lỗi. */
export function checkDbLimits(schema: ProjectSchema): LimitIssue[] {
  const issues: LimitIssue[] = [];
  const name = schema.meta.name;

  if (name.length > LIMITS.projectName) {
    issues.push({
      path: 'meta.name',
      code: 'INVALID',
      message: `Tên project tối đa ${LIMITS.projectName} ký tự`,
    });
  }

  issues.push(...checkEntityNames(schema.entities));
  schema.entities.forEach((entity, i) =>
    entity.fields.forEach((field, j) =>
      issues.push(...checkField(field, `entities[${i}].fields[${j}]`)),
    ),
  );

  schema.pages.forEach((page, i) => {
    const base = `pages[${i}]`;
    if (page.title.length > LIMITS.pageTitle) {
      issues.push({
        path: `${base}.title`,
        code: 'INVALID',
        message: `Tiêu đề trang tối đa ${LIMITS.pageTitle} ký tự`,
      });
    }
    if (!isPageRoute(page.route)) {
      issues.push({
        path: `${base}.route`,
        code: 'INVALID',
        message: `Route chỉ gồm chữ, số, - _ / : . và tối đa ${LIMITS.pageRoute} ký tự`,
      });
    }
    if (
      (RESERVED_ROUTES as readonly string[]).includes(page.route.toLowerCase())
    ) {
      issues.push({
        path: `${base}.route`,
        code: 'INVALID',
        message: `Route "${page.route}" dành riêng cho ứng dụng (đăng nhập, đăng ký, tài khoản)`,
      });
    }
  });
  return issues;
}

/** Giới hạn công việc trước khi Zod duyệt cây hoặc generator tạo mã. */
export const SCHEMA_BUDGET = {
  bytes: 100 * 1024,
  depth: 48,
  values: 20_000,
  entities: 50,
  fields: 100,
  pages: 100,
  roles: 50,
  components: 1000,
  componentDepth: 16,
  workflows: 100,
  nodes: 100,
  edges: 200,
  id: 64,
} as const;

export const isSafeKey = (key: string): boolean =>
  key !== 'prototype' && !Object.hasOwn(Object.prototype, key);

export function isPageRoute(route: string): boolean {
  return (
    route.length <= LIMITS.pageRoute &&
    ROUTE_PATTERN.test(route) &&
    route[0] === '/' &&
    (route === '/' ||
      route
        .slice(1)
        .split('/')
        .every(
          (part) =>
            part !== '.' &&
            part !== '..' &&
            /^(?:[A-Za-z0-9_.-]+|:[A-Za-z_][A-Za-z0-9_-]*)$/.test(part),
        ))
  );
}

export function normalizeRoute(route: string): string {
  return route.toLowerCase().replace(/:[^/]+/g, ':');
}

export function isSafeEntityName(name: string): boolean {
  if (name.length > LIMITS.identifier) return false;
  // Bộ chia số nhiều tra từ cuối trong object của generator.
  const lastWord = /[A-Za-z]+$/.exec(name)?.[0].toLowerCase() ?? '';
  return isSafeKey(name) && isSafeKey(kebabCase(name)) && isSafeKey(lastWord);
}

export function entityRoutes(name: string): string[] {
  if (!isSafeEntityName(name)) return [];
  const base = '/' + kebabCase(plural(name));
  return [base, base + '/new', base + '/:id', base + '/:id/edit'];
}

/** Giá trị tĩnh trong cấu hình lọc và ánh xạ dùng cùng định dạng với trường của ứng dụng. */
export function acceptsFieldText(
  type: Field['type'],
  value: string,
  options?: readonly string[],
): boolean {
  switch (type) {
    case 'number':
      return (
        /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) &&
        Number.isFinite(Number(value))
      );
    case 'boolean':
      return value === 'true' || value === 'false';
    case 'date':
      return isValidIsoDate(value);
    case 'enum':
      return !options?.length || options.includes(value);
    case 'ref':
      return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
    case 'string':
    case 'text':
      return value.length <= LIMITS[type];
  }
}
