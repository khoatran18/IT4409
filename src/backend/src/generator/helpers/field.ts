import type { EntityContext, FieldContext, FieldType } from '@codeflow/schema';
import { pascalCase } from './case';

/** Chuỗi literal hợp lệ trong TS, JSON và Prisma, kể cả khi giá trị có dấu nháy hay xuống dòng */
export const json = (value: unknown): string => JSON.stringify(value);

const MAX_LENGTH = { string: 255, text: 65535 } as const;

/** Biểu thức Zod cho một field, dùng ở template schema của entity */
export function zodExpr(field: FieldContext): string {
  let expr: string;
  switch (field.type) {
    case 'string':
    case 'text':
      expr = `z.string()${field.required ? '.min(1)' : ''}.max(${MAX_LENGTH[field.type]})`;
      break;
    case 'number':
      expr = 'z.number()';
      break;
    case 'boolean':
      expr = 'z.boolean()';
      break;
    case 'date':
      // Chỉ nhận YYYY-MM-DD hoặc ISO datetime; không coerce null/số về 1970, và giới hạn năm theo DB (1000 đến 9999)
      expr =
        "z.union([z.iso.date(), z.iso.datetime({ offset: true })]).transform((value) => new Date(value)).refine((d) => d.getUTCFullYear() >= 1000 && d.getUTCFullYear() <= 9999, 'Năm phải từ 1000 đến 9999')";
      break;
    case 'enum':
      expr = `z.enum([${field.options.map(json).join(', ')}])`;
      break;
    case 'ref':
      expr = 'z.string().min(1)';
      break;
  }
  if (field.default !== undefined && field.type !== 'date') {
    return `${expr}.default(${json(field.default)})${field.required ? '' : '.nullable()'}`;
  }
  return field.required ? expr : `${expr}.nullish()`;
}

/** ` @default(...)` cho Prisma, rỗng nếu field không có default dùng được */
export function prismaDefault(field: FieldContext): string {
  if (field.default === undefined || field.type === 'date') return '';
  return ` @default(${json(field.default)})`;
}

/** Kiểu Prisma của field: `typeMap` có thể kèm attribute (`String @db.Text`) nên dấu `?` chèn sau kiểu */
export function prismaField(
  typeMap: Record<FieldType, string>,
  field: FieldContext,
): string {
  const [type, ...attributes] = typeMap[field.type].split(' ');
  return [`${type}${field.required ? '' : '?'}`, ...attributes].join(' ');
}

/** Chuỗi các ký tự không thể đưa vào file .env một cách an toàn (xem dotenv) */
export const UNSAFE_DOTENV_CHARS = /['\\\p{Cc}]/u;

/**
 * Giá trị trong file .env của docker compose: nháy đơn nên `$` và `#` được giữ nguyên.
 * Compose không có cách escape `\` cuối chuỗi nên từ chối `'`, `\` và ký tự điều khiển thay vì sinh file sai.
 */
export function dotenv(value: string): string {
  if (UNSAFE_DOTENV_CHARS.test(value))
    throw new Error('Giá trị chứa ký tự không dùng được trong file .env');
  return `'${value}'`;
}

/** Tên cột của field trong Prisma: field ref lưu ở cột khóa ngoại `<tên>Id` */
export function columnName(field: FieldContext): string {
  return field.ref?.idName ?? field.name;
}

/** Dữ liệu Handlebars gốc mà helper truy cập được qua `options.data.root` */
interface HelperOptions {
  data: { root: { entities: EntityContext[] } };
}

export interface RefLink {
  field: FieldContext;
  /** Entity chứa field ref */
  source: EntityContext;
  target: EntityContext;
  /** Tên quan hệ Prisma, duy nhất cho mỗi field ref */
  relation: string;
  /** Tên field quan hệ ngược ở entity đích */
  reverse: string;
}

function allRefLinks({ data }: HelperOptions): RefLink[] {
  const { entities } = data.root;
  const byName = new Map(entities.map((e) => [e.name, e]));
  return entities.flatMap((source) =>
    source.fields.flatMap((field) => {
      const target = field.ref && byName.get(field.ref.name);
      return target
        ? [
            {
              field,
              source,
              target,
              relation: `${source.pascal}_${field.name}`,
              reverse: `${source.camel}By${pascalCase(field.name)}`,
            },
          ]
        : [];
    }),
  );
}

/** Các field ref của một entity kèm entity đích */
export function refFields(entity: EntityContext, options: HelperOptions) {
  return allRefLinks(options).filter((link) => link.source === entity);
}

/** Các field ref ở entity khác (kể cả chính nó) đang trỏ tới entity này */
export function incomingRefs(entity: EntityContext, options: HelperOptions) {
  return allRefLinks(options).filter((link) => link.target === entity);
}

/** Entity cần lọc theo chủ sở hữu: chính nó hoặc đích của một field ref là ownerOnly */
export function usesOwnerScope(entity: EntityContext, options: HelperOptions) {
  return (
    entity.ownerOnly ||
    refFields(entity, options).some((link) => link.target.ownerOnly)
  );
}
