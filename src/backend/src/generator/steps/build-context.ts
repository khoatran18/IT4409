// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Bước 3: dựng dữ liệu cho template: tên entity ở nhiều dạng, field và quan hệ, tên component cho
// mỗi trang, hook, thông tin deploy, DB, theme.

import {
  resolveMiddleware,
  resolveTheme,
  type PageContext,
  type ProjectSchema,
  type TemplateContext,
} from '@codeflow/schema';
import { z } from 'zod';
import { dbProfiles, type DbEnv } from '../db-profiles';
import { kebabCase, pascalCase } from '../helpers/case';
import { UNSAFE_DOTENV_CHARS } from '../helpers/field';
import {
  SchemaValidationError,
  type DeployContext,
  type DeployOptions,
  type ValidationIssue,
} from '../types';
import type { NormalizedProject } from './normalize';

export type RenderContext = TemplateContext & { deploy: DeployContext };

/** Tên đã được App.tsx của app sinh ra import sẵn; component của page tùy biến không được trùng */
const BUILT_IN_COMPONENT_NAMES = [
  'LoginPage',
  'RegisterPage',
  'UsersPage',
  'ChangePasswordPage',
] as const;

/** Tên component duy nhất: hai route như `/a-b` và `/a/b` cùng ra `ABPage` thì cái sau thành `AB2Page` */
function pageComponentName(route: string, id: string, used: Set<string>): string {
  const base = pascalCase(route) || pascalCase(id);
  let name = `${base}Page`;
  for (let n = 2; used.has(name); n += 1) name = `${base}${n}Page`;
  used.add(name);
  return name;
}

/** Field làm nhãn của entity: `displayField` khai báo, nếu không thì field string đầu tiên, cuối cùng là id */
function displayFieldOf(entity: ProjectSchema['entities'][number]): string {
  return (
    entity.displayField ??
    entity.fields.find((f) => f.type === 'string')?.name ??
    'id'
  );
}

function packages(map: Record<string, string>) {
  return Object.entries(map).map(([name, version]) => ({ name, version }));
}

function buildDeploy(
  database: ProjectSchema['meta']['database'],
  projectName: string,
  options: DeployOptions,
): DeployContext {
  const email =
    typeof options.admin.email === 'string'
      ? options.admin.email.trim().toLowerCase()
      : '';
  const password = options.admin.password;
  const issues: ValidationIssue[] = [];
  if (
    email.length > 254 ||
    UNSAFE_DOTENV_CHARS.test(email) ||
    /\p{Cs}/u.test(email) ||
    !z.email().safeParse(email).success
  ) {
    issues.push({
      path: 'adminEmail',
      code: 'INVALID',
      message: 'Email quản trị không hợp lệ',
    });
  }
  if (
    typeof password !== 'string' ||
    Buffer.byteLength(password) < 8 ||
    Buffer.byteLength(password) > 72 ||
    UNSAFE_DOTENV_CHARS.test(password) ||
    /\p{Cs}/u.test(password)
  ) {
    issues.push({
      path: 'adminPassword',
      code: 'INVALID',
      message:
        'Mật khẩu cần từ 8 đến 72 byte và không chứa dấu nháy đơn, dấu gạch chéo ngược hay ký tự điều khiển',
    });
  }
  if (issues.length > 0) throw new SchemaValidationError(issues);
  const profile = dbProfiles[database];
  const composeEnv: DbEnv = {
    host: 'db',
    port: String(profile.defaultPort),
    name: `\${DB_NAME:-${projectName}}`,
    user: '${DB_USER:-app}',
    password: '${DB_PASSWORD}',
  };
  const localEnv: DbEnv = {
    host: 'localhost',
    port: String(profile.defaultPort),
    name: projectName,
    user: 'app',
    password: 'app',
  };
  return {
    ...options,
    admin: { email, password },
    db: {
      id: profile.id,
      prismaProvider: profile.prismaProvider,
      image: profile.image,
      port: profile.defaultPort,
      service: profile.composeService({
        ...composeEnv,
        password: '${DB_PASSWORD:?đặt DB_PASSWORD trong .env}',
      }),
      composeUrl: profile.databaseUrl(composeEnv),
      localUrl: profile.databaseUrl(localEnv),
      env: Object.entries(profile.envDefaults).map(([key, value]) => ({
        key,
        value,
      })),
      driver: {
        ...profile.driver,
        dependencies: packages(profile.driver.dependencies),
        devDependencies: packages(profile.driver.devDependencies),
      },
    },
  };
}

export function buildContext(
  { schema, names }: NormalizedProject,
  deploy: DeployOptions,
): RenderContext {
  const usedComponentNames = new Set<string>(BUILT_IN_COMPONENT_NAMES);
  const pages: PageContext[] = schema.pages.map((page) => ({
    id: page.id,
    route: page.route,
    title: page.title,
    componentName: pageComponentName(page.route, page.id, usedComponentNames),
    requireRole: page.requireRole,
    events: page.events ?? {},
  }));

  const kebabName = kebabCase(schema.meta.name) || 'app';
  const entityByName = new Map(schema.entities.map((e) => [e.name, e]));

  return {
    project: {
      name: schema.meta.name,
      kebabName,
      version: schema.meta.version,
    },
    db: { id: schema.meta.database },
    auth: { allowSelfRegister: schema.auth.allowSelfRegister },
    theme: resolveTheme(schema.theme),
    middleware: resolveMiddleware(schema.middleware),
    roles: schema.roles,
    entities: schema.entities.map((entity) => ({
      ...names[entity.name],
      name: entity.name,
      ownerOnly: entity.ownerOnly,
      displayField: displayFieldOf(entity),
      fields: entity.fields.map((field) => {
        const target = field.entity
          ? entityByName.get(field.entity)
          : undefined;
        return {
          name: field.name,
          type: field.type,
          required: field.required ?? false,
          unique: field.unique ?? false,
          options: field.options ?? [],
          ...(field.default !== undefined ? { default: field.default } : {}),
          ...(field.type === 'ref' && target
            ? {
                ref: {
                  ...names[target.name],
                  name: target.name,
                  displayField: displayFieldOf(target),
                  idName: `${field.name}Id`,
                },
              }
            : {}),
        };
      }),
      permissions: schema.permissions[entity.name] ?? {},
      hooks: entity.hooks ?? {},
    })),
    hooks: schema.entities.flatMap((entity) =>
      Object.entries(entity.hooks ?? {}).map(([event, workflow]) => ({
        entity: entity.name,
        event,
        workflow,
      })),
    ),
    pages,
    schema,
    deploy: buildDeploy(schema.meta.database, kebabName, deploy),
  };
}
