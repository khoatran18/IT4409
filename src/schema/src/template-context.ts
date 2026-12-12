// [CodeFlow · package dùng chung (frontend + backend Studio)]
// Kiểu dữ liệu đưa vào template Handlebars khi sinh code (tên entity ở nhiều dạng, field, quan hệ,
// trang, deploy...). Chỉ là kiểu, không có logic.

import type { Database, FieldType, ProjectSchema, ResolvedMiddleware, Theme } from './project-schema';

/**
 * Hợp đồng giữa generator (A) và template (A viết BE, B viết FE).
 * Template chỉ được đọc những gì có trong TemplateContext.
 */

export interface NameForms {
  /** Student */
  pascal: string;
  /** student */
  camel: string;
  /** student (kebab-case: order-item) */
  kebab: string;
  /** students */
  plural: string;
  /** students (kebab-case số nhiều: order-items), dùng làm đường dẫn API */
  pluralKebab: string;
}

export interface FieldContext {
  name: string;
  type: FieldType;
  required: boolean;
  unique: boolean;
  options: string[];
  default?: string | number | boolean;
  /** Chỉ có khi type = 'ref' */
  ref?: RefContext;
}

/** Entity đích của một field ref; `idName` là cột khóa ngoại (vd customerId) */
export interface RefContext extends NameForms {
  name: string;
  displayField: string;
  idName: string;
}

export interface EntityContext extends NameForms {
  name: string;
  ownerOnly: boolean;
  /** Field làm nhãn khi được tham chiếu (đã điền mặc định) */
  displayField: string;
  fields: FieldContext[];
  /** Quyền theo role, ví dụ { admin: 'CRUD', user: 'R' } */
  permissions: Record<string, string>;
  /** Hook phía server: sự kiện -> id workflow, ví dụ { afterCreate: 'wf2' } (rỗng nếu không có) */
  hooks: Record<string, string>;
}

export interface PageContext {
  id: string;
  route: string;
  title: string;
  /** Tên component React sinh ra, ví dụ StudentsPage */
  componentName: string;
  requireRole: string[];
  /** sự kiện của trang -> id workflow, ví dụ { onLoad: 'wf1' } */
  events: Record<string, string>;
}

export interface TemplateContext {
  project: { name: string; kebabName: string; version: number };
  db: { id: Database };
  auth: { allowSelfRegister: boolean };
  /** Giao diện chung (đã điền mặc định) */
  theme: Theme;
  /** Cấu hình middleware (đã điền mặc định) */
  middleware: ResolvedMiddleware;
  roles: string[];
  entities: EntityContext[];
  /** Mọi hook của mọi entity, để template sinh bảng hook và chỉ sinh file khi có hook */
  hooks: { entity: string; event: string; workflow: string }[];
  pages: PageContext[];
  /** Schema đã normalize, dùng khi template cần duyệt cây component/workflow */
  schema: ProjectSchema;
}
