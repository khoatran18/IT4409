// [CodeFlow · package dùng chung (frontend + backend Studio)]
// Định nghĩa Project Schema bằng Zod: entity, field, role, quyền, trang, component, workflow,
// theme, middleware. Đây là hợp đồng chung; mọi thứ Studio lưu và bộ sinh code đọc đều theo hình
// dạng này.

import { z } from 'zod';

export const DATABASES = ['postgres', 'mysql'] as const;
export const FIELD_TYPES = ['string', 'text', 'number', 'boolean', 'date', 'enum', 'ref'] as const;

const identifier = z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/, 'Chỉ gồm chữ, số, dấu gạch dưới; bắt đầu bằng chữ');

const fieldShape = z.object({
  name: identifier,
  type: z.enum(FIELD_TYPES),
  required: z.boolean().optional(),
  unique: z.boolean().optional(),
  default: z.union([z.string(), z.number(), z.boolean()]).optional(),
  options: z.array(z.string()).optional(),
  /** Chỉ dùng khi type = 'ref': tên entity đích (quan hệ nhiều-một) */
  entity: identifier.optional(),
});

export const fieldSchema = fieldShape.refine((f) => f.type !== 'ref' || f.entity !== undefined, {
  message: 'Field ref cần khai báo entity đích',
  path: ['entity'],
});

/**
 * Sự kiện của entity chạy một workflow phía server (UserApp backend) sau khi thao tác ghi thành công:
 * `afterCreate`, `afterUpdate`, `afterDelete`. Workflow chỉ được dùng node chạy được trên server (xem `SERVER_NODE_TYPES`).
 */
export const ENTITY_HOOKS = ['afterCreate', 'afterUpdate', 'afterDelete'] as const;

/** Node workflow chạy được phía server; Navigate, Show message, Confirm và Delay chỉ có nghĩa ở trình duyệt. */
export const SERVER_NODE_TYPES = ['callApi', 'condition', 'setVariable', 'forEach'] as const;

export const entitySchema = z.object({
  name: identifier,
  ownerOnly: z.boolean().default(false),
  /** Field dùng làm nhãn khi entity này được tham chiếu; mặc định field string đầu tiên */
  displayField: z.string().optional(),
  /** sự kiện -> id workflow chạy phía server */
  hooks: z.record(z.string(), z.string()).optional(),
  fields: z.array(fieldSchema),
});

// "CRUD" hoặc tập con theo đúng thứ tự, ví dụ "R", "CR", "CRUD"
const permissionString = z.string().regex(/^C?R?U?D?$/, 'Chỉ gồm các ký tự C, R, U, D theo thứ tự');

export interface ComponentNode {
  id: string;
  type: string;
  props: Record<string, unknown>;
  events?: Record<string, string>;
  children?: ComponentNode[];
}

export const componentSchema: z.ZodType<ComponentNode> = z.lazy(() =>
  z.object({
    id: z.string().min(1),
    type: z.string().min(1),
    props: z.record(z.string(), z.unknown()).default({}),
    events: z.record(z.string(), z.string()).optional(),
    children: z.array(componentSchema).optional(),
  }),
) as z.ZodType<ComponentNode>;

/** Sự kiện của trang: `onLoad` chạy workflow mỗi khi người dùng mở trang. */
export const PAGE_EVENTS = ['onLoad'] as const;

export const pageSchema = z.object({
  id: z.string().min(1),
  route: z.string().startsWith('/'),
  title: z.string().min(1),
  requireRole: z.array(z.string()).default([]),
  /** sự kiện của trang -> id workflow */
  events: z.record(z.string(), z.string()).optional(),
  components: z.array(componentSchema).default([]),
});

export const WORKFLOW_NODE_TYPES = [
  'callApi',
  'condition',
  'navigate',
  'showMessage',
  'confirm',
  'setVariable',
  'delay',
  'forEach',
] as const;

/** Nhánh ra của node: condition/confirm dùng true/false, forEach dùng body (mỗi phần tử) và done (sau vòng lặp). */
export const WORKFLOW_BRANCHES = ['true', 'false', 'body', 'done'] as const;

export const workflowNodeSchema = z.object({
  id: z.string().min(1),
  type: z.enum(WORKFLOW_NODE_TYPES),
  config: z.record(z.string(), z.unknown()).default({}),
});

export const workflowEdgeSchema = z.object({
  from: z.string(),
  to: z.string(),
  // nhánh của node có nhiều đầu ra (condition, confirm, forEach)
  branch: z.enum(WORKFLOW_BRANCHES).optional(),
});

export const workflowSchema = z.object({
  id: z.string().min(1),
  nodes: z.array(workflowNodeSchema),
  edges: z.array(workflowEdgeSchema).default([]),
});

/** Giao diện chung của app sinh ra: màu nhấn (hex) và độ bo góc (px). */
export const themeSchema = z.object({
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Màu phải dạng #rrggbb'),
  radius: z.number().int().min(0).max(16),
});

export type Theme = z.infer<typeof themeSchema>;

export const DEFAULT_THEME: Theme = { accent: '#2563eb', radius: 6 };

/** Theme đầy đủ: giá trị thiếu hoặc sai lấy mặc định (project cũ không có `theme`). */
export function resolveTheme(theme: Partial<Theme> | undefined): Theme {
  const parsed = themeSchema.partial().safeParse(theme ?? {});
  return { ...DEFAULT_THEME, ...(parsed.success ? parsed.data : {}) };
}

const ttlString = z.string().regex(/^\d+[smhd]$/, 'Dạng 15m, 12h, 7d');
/** Origin của frontend, ví dụ https://app.example.com hoặc http://localhost:8080 (không có dấu / cuối, không có ký tự đại diện) */
const originString = z.string().regex(/^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/, 'Dạng https://ten-mien[:cổng], không có / cuối');

/** Middleware của app sinh ra mà user được bật/tắt hoặc chỉnh; authenticate, authorize, validate, errorHandler luôn bật. */
export const middlewareSchema = z.object({
  logger: z.object({ enabled: z.boolean() }).partial(),
  rateLimit: z
    .object({
      enabled: z.boolean(),
      perMinute: z.number().int().min(10).max(100000),
      loginPerMinute: z.number().int().min(1).max(1000),
    })
    .partial(),
  securityHeaders: z.object({ enabled: z.boolean() }).partial(),
  cors: z.object({ enabled: z.boolean(), origins: z.array(originString).max(10) }).partial(),
  loginLockout: z
    .object({
      enabled: z.boolean(),
      maxAttempts: z.number().int().min(3).max(20),
      lockMinutes: z.number().int().min(1).max(1440),
    })
    .partial(),
  session: z.object({ accessTtl: ttlString, refreshTtl: ttlString }).partial(),
});

export type MiddlewareSettings = z.infer<typeof middlewareSchema>;

export interface ResolvedMiddleware {
  logger: { enabled: boolean };
  rateLimit: { enabled: boolean; perMinute: number; loginPerMinute: number };
  securityHeaders: { enabled: boolean };
  cors: { enabled: boolean; origins: string[] };
  loginLockout: { enabled: boolean; maxAttempts: number; lockMinutes: number };
  session: { accessTtl: string; refreshTtl: string };
}

export const DEFAULT_MIDDLEWARE: ResolvedMiddleware = {
  logger: { enabled: true },
  rateLimit: { enabled: true, perMinute: 100, loginPerMinute: 10 },
  securityHeaders: { enabled: true },
  cors: { enabled: false, origins: [] },
  loginLockout: { enabled: true, maxAttempts: 5, lockMinutes: 15 },
  session: { accessTtl: '15m', refreshTtl: '7d' },
};

/** Cấu hình middleware đầy đủ: mục thiếu hoặc không hợp lệ dùng mặc định (project cũ không có `middleware`). */
export function resolveMiddleware(input: unknown): ResolvedMiddleware {
  const resolved = structuredClone(DEFAULT_MIDDLEWARE);
  const record = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  for (const key of Object.keys(resolved) as (keyof ResolvedMiddleware)[]) {
    const parsed = middlewareSchema.shape[key].safeParse(record[key] ?? {});
    if (parsed.success) Object.assign(resolved[key], parsed.data);
  }
  return resolved;
}

export const projectSchema = z.object({
  meta: z.object({
    name: z.string().min(1),
    version: z.number().int().default(1),
    database: z.enum(DATABASES).default('postgres'),
  }),
  entities: z.array(entitySchema).default([]),
  // luôn chứa admin và user
  roles: z.array(z.string()).default(['admin', 'user']),
  theme: themeSchema.partial().optional(),
  middleware: middlewareSchema.partial().optional(),
  auth: z.object({ allowSelfRegister: z.boolean().default(false) }).default({ allowSelfRegister: false }),
  // permissions[entity][role] = "CRUD" | ...
  permissions: z.record(z.string(), z.record(z.string(), permissionString)).default({}),
  pages: z.array(pageSchema).default([]),
  workflows: z.array(workflowSchema).default([]),
});

export type Database = (typeof DATABASES)[number];
export type FieldType = (typeof FIELD_TYPES)[number];
export type Field = z.infer<typeof fieldSchema>;
export type Entity = z.infer<typeof entitySchema>;
export type Page = z.infer<typeof pageSchema>;
export type WorkflowNode = z.infer<typeof workflowNodeSchema>;
export type WorkflowEdge = z.infer<typeof workflowEdgeSchema>;
export type Workflow = z.infer<typeof workflowSchema>;
export type ProjectSchema = z.infer<typeof projectSchema>;

export function createEmptyProject(name: string): ProjectSchema {
  return projectSchema.parse({ meta: { name } });
}

const draftComponent: z.ZodType<ComponentNode> = z.lazy(() =>
  z.strictObject({
    id: z.string().min(1),
    type: z.string().min(1),
    props: z.record(z.string(), z.unknown()).default({}),
    events: z.record(z.string(), z.string()).optional(),
    children: z.array(draftComponent).optional(),
  }),
);

/** Schema của API lưu bản nháp. Ref có thể chưa được chọn đích khi đang thiết kế. */
export const projectDraftSchema = projectSchema.strict().extend({
  meta: projectSchema.shape.meta.strict(),
  entities: z
    .array(
      entitySchema.strict().extend({
        fields: z.array(fieldShape.strict().extend({
          entity: z.union([identifier, z.literal('')]).optional(),
        })),
      }),
    )
    .default([]),
  pages: z
    .array(
      pageSchema.strict().extend({
        components: z.array(draftComponent).default([]),
      }),
    )
    .default([]),
  workflows: z
    .array(
      workflowSchema.strict().extend({
        nodes: z.array(workflowNodeSchema.strict()),
        edges: z.array(workflowEdgeSchema.strict()).default([]),
      }),
    )
    .default([]),
  auth: z
    .object({ allowSelfRegister: z.boolean().default(false) })
    .strict()
    .default({ allowSelfRegister: false }),
  theme: themeSchema.partial().strict().optional(),
  middleware: middlewareSchema
    .partial()
    .strict()
    .extend({
      logger: middlewareSchema.shape.logger.strict().optional(),
      rateLimit: middlewareSchema.shape.rateLimit.strict().optional(),
      securityHeaders: middlewareSchema.shape.securityHeaders
        .strict()
        .optional(),
      cors: middlewareSchema.shape.cors.strict().optional(),
      loginLockout: middlewareSchema.shape.loginLockout.strict().optional(),
      session: middlewareSchema.shape.session.strict().optional(),
    })
    .optional(),
});
