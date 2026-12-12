// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Đăng ký các helper Handlebars dùng trong template.

import { camelCase, kebabCase, pascalCase, plural } from './case';
import {
  columnName,
  dotenv,
  incomingRefs,
  json,
  prismaDefault,
  prismaField,
  refFields,
  usesOwnerScope,
  zodExpr,
} from './field';
import { pageComponents, pageJsx } from './jsx';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serverWorkflowCode, workflowCode } from './workflow';

/** Nội dung runtime workflow dùng chung (cùng file với `templates/frontend/src/workflows/runtime.ts.raw`), chép sang backend khi có hook. */
let runtimeSource: string | undefined;
const workflowRuntimeSource = (): string =>
  (runtimeSource ??= readFileSync(
    join(
      __dirname,
      '..',
      '..',
      'templates',
      'frontend',
      'src',
      'workflows',
      'runtime.ts.raw',
    ),
    'utf8',
  ));

export const helpers = {
  pascalCase,
  camelCase,
  kebabCase,
  plural,
  eq: (a: unknown, b: unknown) => a === b,
  /** `${NAME:-fallback}`; viết thẳng trong .hbs sẽ dính `}}}` của Handlebars */
  shellVar: (name: string, fallback: string) => `\${${name}:-${fallback}}`,
  /** Nối danh sách bằng dấu phẩy, ví dụ danh sách origin CORS */
  joinList: (list: unknown) => (Array.isArray(list) ? list.join(',') : ''),
  json,
  /** Escape ký tự Markdown/HTML để tên project không biến thành markup trong README */
  md: (value: unknown) =>
    String(value ?? '').replace(/[\\`*_[\]()<>!|&~]/g, '\\$&'),
  dotenv,
  zodExpr,
  prismaDefault,
  columnName,
  refFields,
  incomingRefs,
  usesOwnerScope,
  pageJsx,
  pageComponents,
  workflowCode,
  serverWorkflowCode,
  workflowRuntimeSource,
  /** Entity có hook phía server (dùng cho service sinh ra) */
  hasHooks: (entity: { hooks?: Record<string, string> }) =>
    Object.keys(entity.hooks ?? {}).length > 0,
};

export { prismaField };
export { camelCase, kebabCase, pascalCase, plural };
