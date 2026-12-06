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
import { workflowCode } from './workflow';

export const helpers = {
  pascalCase,
  camelCase,
  kebabCase,
  plural,
  eq: (a: unknown, b: unknown) => a === b,
  /** `${NAME:-fallback}`; viết thẳng trong .hbs sẽ dính `}}}` của Handlebars */
  shellVar: (name: string, fallback: string) => `\${${name}:-${fallback}}`,
  json,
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
};

export { prismaField };
export { camelCase, kebabCase, pascalCase, plural };
