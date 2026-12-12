// [CodeFlow · package dùng chung (frontend + backend Studio)]
// Luật kiểm tra prop của từng component (Table, Form, Input...) dùng chung: frontend kiểm tra khi
// gõ, backend kiểm tra lúc lưu và Generate để hai bên không lệch nhau.

/** Các giới hạn cột do Studio cung cấp từ cùng bảng giới hạn dữ liệu. */
export interface PropLimits {
  string: number;
  identifier: number;
  enumOptions: number;
}

type PropRule =
  | { type: "string"; maxLength: "string" | "identifier"; identifier?: true }
  | { type: "number"; min: number; max: number; integer?: true }
  | { type: "boolean" }
  | { type: "enum"; options: readonly string[] }
  | { type: "list"; item: PropRule };

export const IDENTIFIER_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;
const label = { type: "string", maxLength: "string" } as const;
const identifier = {
  type: "string",
  maxLength: "identifier",
  identifier: true,
} as const;
const bool = { type: "boolean" } as const;
const choices = (...options: string[]): PropRule => ({ type: "enum", options });
const list = (item: PropRule): PropRule => ({ type: "list", item });
const integer = (min: number, max: number): PropRule => ({
  type: "number",
  min,
  max,
  integer: true,
});
const layout = {
  gap: { type: "number", min: 0, max: 1000 },
  align: choices("start", "center", "end", "stretch"),
} as const;
export const STAT_METRICS = ["count", "sum", "avg", "min", "max"] as const;
export const CHART_TYPES = ["bar", "pie", "line"] as const;
const stats = {
  entity: identifier,
  metric: choices(...STAT_METRICS),
  field: identifier,
  filterField: identifier,
  filterValue: label,
};

export const COMPONENT_PROP_RULES: Readonly<
  Record<string, Readonly<Record<string, PropRule>>>
> = {
  Text: {
    content: label,
    size: choices("sm", "md", "lg"),
    weight: choices("normal", "bold"),
  },
  Heading: { text: label, level: integer(1, 6) },
  Button: {
    text: label,
    variant: choices("primary", "secondary"),
    disabled: bool,
  },
  Input: {
    label,
    placeholder: label,
    type: choices("text", "number", "password", "email"),
    bindField: identifier,
  },
  Select: {
    label,
    options: list(label),
    entity: identifier,
    bindField: identifier,
  },
  Checkbox: { label, bindField: identifier },
  Container: { ...layout, direction: choices("column", "row"), wrap: bool },
  Grid: { ...layout, columns: integer(1, 4) },
  Card: { title: label },
  Table: {
    entity: identifier,
    columns: list(identifier),
    pageSize: integer(1, 100),
    actions: list(choices("edit", "delete")),
    filterFields: list(identifier),
  },
  Form: {
    entity: identifier,
    mode: choices("create", "edit"),
    submitText: label,
  },
  Stat: { ...stats, label },
  Chart: {
    ...stats,
    title: label,
    groupBy: identifier,
    chartType: choices(...CHART_TYPES),
  },
};

export interface ComponentPropIssue {
  path: string;
  message: string;
}

/** Bỏ qua prop chưa điền nếu component có thể được lưu dưới dạng bản nháp. */
export function validateComponentProps(
  type: string,
  props: Readonly<Record<string, unknown>>,
  limits: PropLimits,
): ComponentPropIssue[] {
  if (!Object.hasOwn(COMPONENT_PROP_RULES, type)) return [];
  const rules = COMPONENT_PROP_RULES[type];
  const issues: ComponentPropIssue[] = [];

  function check(rule: PropRule, value: unknown, path: string, item = false) {
    const error = (message: string) => issues.push({ path, message });
    switch (rule.type) {
      case "string":
        if (typeof value !== "string") error("Hãy nhập chữ");
        else if (value.length > limits[rule.maxLength])
          error(`Tối đa ${limits[rule.maxLength]} ký tự`);
        else if (value.includes("\0")) error("Có ký tự không hợp lệ");
        else if (item && !value.trim()) error("Không được để trống");
        else if (
          rule.identifier &&
          value !== "" &&
          !IDENTIFIER_PATTERN.test(value)
        )
          error("Dùng chữ không dấu, số hoặc _, bắt đầu bằng chữ");
        break;
      case "number":
        if (
          typeof value !== "number" ||
          !Number.isFinite(value) ||
          (rule.integer && !Number.isInteger(value)) ||
          value < rule.min ||
          value > rule.max
        )
          error(
            `Nhập ${rule.integer ? "số nguyên" : "số"} từ ${rule.min} đến ${rule.max}`,
          );
        break;
      case "boolean":
        if (typeof value !== "boolean") error("Chọn bật hoặc tắt");
        break;
      case "enum":
        if (typeof value !== "string" || !rule.options.includes(value))
          error(`Chọn một trong các giá trị: ${rule.options.join(", ")}`);
        break;
      case "list":
        if (!Array.isArray(value)) error("Hãy nhập danh sách");
        else if (value.length > limits.enumOptions)
          error(`Tối đa ${limits.enumOptions} mục`);
        else {
          const seen = new Set<unknown>();
          value.forEach((entry: unknown, i) => {
            const at = `${path}[${i}]`;
            check(rule.item, entry, at, true);
            if (seen.has(entry))
              issues.push({ path: at, message: "Mục này bị trùng" });
            seen.add(entry);
          });
        }
    }
  }

  for (const [key, value] of Object.entries(props)) {
    if (!Object.hasOwn(rules, key))
      issues.push({ path: key, message: "Thuộc tính không được hỗ trợ" });
    else if (value !== undefined) check(rules[key], value, key);
  }
  return issues;
}
