// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Kiểm tra trước khi sinh: tên entity, field, trang không trùng mã sinh ra; liên kết bắt buộc
// không tạo vòng.

import type { ProjectSchema } from '@codeflow/schema';
import { camelCase, kebabCase, pascalCase } from '../generator/helpers/case';
import { nameForms } from '../generator/steps/normalize';
import { RESERVED_ENTITY_NAMES } from './component-registry';
import {
  entityRoutes,
  isSafeEntityName,
  LIMITS,
  normalizeRoute,
} from './db-limits';
import type { IssueSink } from './workflow-checks';

const PRISMA_MODELS = new Set([
  'String',
  'Boolean',
  'Int',
  'BigInt',
  'Float',
  'Decimal',
  'DateTime',
  'Json',
  'Bytes',
  'Unsupported',
  'Prisma',
  'PrismaClient',
  'Null',
  'True',
  'False',
  'Query',
  'Mutation',
  'Subscription',
]);
const SYSTEM_MODELS = new Set<string>(RESERVED_ENTITY_NAMES);
const SYSTEM_TABLES = ['users', 'refresh_tokens'];
const WINDOWS_NAMES = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Tên sau khi đổi kiểu chữ phải vẫn khác nhau trong Prisma, TS và thư mục sinh ra. */
export function checkGeneratedNames(schema: ProjectSchema, out: IssueSink) {
  const models = new Set<string>();
  const dirs = new Set<string>();
  const tables = new Set(SYSTEM_TABLES);
  const cols = new Map(
    schema.entities.map((entity) => [
      entity.name,
      new Set([
        'id',
        'createdat',
        'updatedat',
        'owner',
        'ownerid',
        ...entity.fields.flatMap((field) => [
          field.name.toLowerCase(),
          ...(field.type === 'ref' ? [`${field.name}Id`.toLowerCase()] : []),
        ]),
      ]),
    ]),
  );

  if (
    schema.meta.name.length <= LIMITS.projectName &&
    WINDOWS_NAMES.test(kebabCase(schema.meta.name))
  )
    out.error(
      'meta.name',
      'INVALID',
      'Tên dự án trùng tên dành riêng của hệ điều hành',
    );

  schema.entities.forEach((entity, i) => {
    const base = `entities[${i}]`;
    if (!isSafeEntityName(entity.name)) return;
    const forms = nameForms(entity.name);
    if (
      PRISMA_MODELS.has(forms.pascal) ||
      (SYSTEM_MODELS.has(forms.pascal) && forms.pascal !== entity.name) ||
      WINDOWS_NAMES.test(forms.kebab)
    ) {
      out.error(
        `${base}.name`,
        'INVALID',
        'Tên bảng này dành riêng cho hệ thống',
      );
    }
    if (
      !SYSTEM_MODELS.has(forms.pascal) &&
      !dirs.has(forms.kebab) &&
      (models.has(forms.pascal) || tables.has(forms.plural))
    )
      out.error(
        `${base}.name`,
        'DUPLICATE',
        'Tên bảng sinh ra bị trùng với bảng khác',
      );
    models.add(forms.pascal);
    dirs.add(forms.kebab);
    tables.add(forms.plural);
    entity.fields.forEach((field, j) => {
      if (
        field.type !== 'ref' ||
        !field.entity ||
        field.name.length > LIMITS.identifier
      )
        return;
      const used = cols.get(field.entity);
      if (!used) return;
      const reverse =
        `${camelCase(entity.name)}By${pascalCase(field.name)}`.toLowerCase();
      if (used.has(reverse))
        out.error(
          `${base}.fields[${j}].name`,
          'DUPLICATE',
          'Tên liên kết sinh ra trùng với một trường khác',
        );
      used.add(reverse);
    });
  });

  const routes = new Map(
    schema.entities.flatMap(({ name }) =>
      entityRoutes(name).map(
        (route) => [normalizeRoute(route), route] as const,
      ),
    ),
  );
  schema.pages.forEach(({ route }, i) => {
    const generated = routes.get(normalizeRoute(route));
    if (generated !== undefined && generated !== route)
      out.error(
        `pages[${i}].route`,
        'DUPLICATE',
        'Đường dẫn trùng với trang dữ liệu có sẵn',
      );
  });
}

/** Vòng liên kết bắt buộc khiến người dùng không tạo được bản ghi đầu tiên. */
export function checkRequiredRelations(schema: ProjectSchema, out: IssueSink) {
  const entities = new Map(
    schema.entities.map((entity) => [entity.name, entity]),
  );
  const visiting = new Set<string>();
  const done = new Set<string>();
  function visit(name: string) {
    const entity = entities.get(name);
    if (!entity || done.has(name)) return;
    visiting.add(name);
    entity.fields.forEach((field, j) => {
      if (
        field.type !== 'ref' ||
        !field.required ||
        !field.entity ||
        field.entity === name
      )
        return;
      if (visiting.has(field.entity)) {
        const i = schema.entities.indexOf(entity);
        out.error(
          `entities[${i}].fields[${j}].required`,
          'INVALID',
          'Bỏ bắt buộc ở ít nhất một liên kết trong vòng này',
        );
      } else {
        visit(field.entity);
      }
    });
    visiting.delete(name);
    done.add(name);
  }
  for (const name of entities.keys()) visit(name);
}
