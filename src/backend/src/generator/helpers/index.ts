import type { FieldType } from '@codeflow/schema';
import { camelCase, kebabCase, pascalCase, plural } from './case';
import { json, prismaDefault, zodExpr } from './field';
import { pageComponents, pageJsx } from './jsx';
import { workflowCode } from './workflow';

const PRISMA_TYPES: Record<FieldType, string> = {
  string: 'String',
  text: 'String',
  number: 'Float',
  boolean: 'Boolean',
  date: 'DateTime',
  enum: 'String',
  ref: 'String',
};

export const helpers = {
  pascalCase,
  camelCase,
  kebabCase,
  plural,
  eq: (a: unknown, b: unknown) => a === b,
  /** `${NAME:-fallback}`; viết thẳng trong .hbs sẽ dính `}}}` của Handlebars */
  shellVar: (name: string, fallback: string) => `\${${name}:-${fallback}}`,
  prismaType: (type: FieldType) => PRISMA_TYPES[type],
  json,
  zodExpr,
  prismaDefault,
  pageJsx,
  pageComponents,
  workflowCode,
};

export { camelCase, kebabCase, pascalCase, plural };
