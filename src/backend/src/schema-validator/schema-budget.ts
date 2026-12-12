// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Giới hạn kích thước schema (số entity, field, trang, node...) để một schema khổng lồ không làm
// treo server.

import { isSafeKey, LIMITS, SCHEMA_BUDGET as budget } from './db-limits';
import { joinPath, type SchemaIssue } from './index';

/** Dừng sớm trước các bộ phân tích đệ quy, kể cả với thuộc tính lạ bị Zod bỏ qua. */
export function checkSchemaBudget(input: unknown): SchemaIssue | undefined {
  let values = 0;
  let units = 0;
  function visit(
    value: unknown,
    path: (string | number)[],
  ): SchemaIssue | undefined {
    const invalid = (message: string): SchemaIssue => ({
      path: joinPath(path),
      code: 'INVALID',
      message,
    });
    if (++values > budget.values) return invalid('Dự án có quá nhiều mục');
    if (path.length > budget.depth)
      return invalid('Dự án có quá nhiều cấp lồng nhau');
    if (typeof value === 'string') {
      units += value.length;
      if (value.includes('\0') || /\p{Cs}/u.test(value))
        return invalid('Có ký tự không hợp lệ');
      if (value.length > LIMITS.text)
        return invalid(`Tối đa ${LIMITS.text} ký tự`);
    } else if (typeof value === 'number') {
      if (!Number.isFinite(value)) return invalid('Hãy nhập số hữu hạn');
    } else if (value !== null && typeof value === 'object') {
      if (Array.isArray(value)) {
        if (value.length > budget.components)
          return invalid('Danh sách có quá nhiều mục');
        for (let i = 0; i < value.length; i++) {
          const issue = visit(value[i], [...path, i]);
          if (issue) return issue;
        }
      } else {
        const proto: unknown = Object.getPrototypeOf(value);
        if (proto !== null && Object.getPrototypeOf(proto) !== null)
          return invalid('Dữ liệu không hợp lệ');
        for (const key in value) {
          if (!Object.hasOwn(value, key)) continue;
          units += key.length;
          if (
            !isSafeKey(key) ||
            key.includes('\0') ||
            /\p{Cs}/u.test(key) ||
            key.length > budget.id
          )
            return {
              ...invalid('Tên thuộc tính không hợp lệ'),
              path: joinPath([...path, key.slice(0, budget.id)]),
            };
          const issue = visit((value as Record<string, unknown>)[key], [
            ...path,
            key,
          ]);
          if (issue) return issue;
        }
      }
    } else if (
      value !== null &&
      value !== undefined &&
      typeof value !== 'boolean'
    ) {
      return invalid('Dữ liệu không hợp lệ');
    }
    if (units > budget.bytes)
      return invalid('Dự án vượt quá dung lượng cho phép');
  }

  const issue = visit(input, []);
  if (issue) return issue;
  const encoded = JSON.stringify(input);
  if (encoded !== undefined && Buffer.byteLength(encoded) > budget.bytes)
    return {
      path: '',
      code: 'INVALID',
      message: 'Dự án vượt quá dung lượng cho phép',
    };
}
