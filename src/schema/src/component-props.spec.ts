import { describe, expect, it } from "vitest";
import {
  validateComponentProps,
  projectDraftSchema,
  projectSchema,
} from "./index";

// Giá trị giả để kiểm tra helper dùng đúng giới hạn do bên gọi cung cấp.
const limits = { string: 3, identifier: 5, enumOptions: 2 };

describe("luật prop dùng chung", () => {
  it("kiểm tra cấp tiêu đề theo đúng khoảng số nguyên", () => {
    for (const level of ["êf", "4", 4.4, 0, 7, null, 2 ** 40]) {
      expect(validateComponentProps("Heading", { level }, limits)).toEqual([
        { path: "level", message: "Nhập số nguyên từ 1 đến 6" },
      ]);
    }
    for (const level of [1, 2, 3, 4, 5, 6])
      expect(validateComponentProps("Heading", { level }, limits)).toEqual([]);
  });

  it("trả đường dẫn đến phần tử danh sách và bỏ qua giá trị chưa có", () => {
    expect(
      validateComponentProps(
        "Table",
        { entity: undefined, columns: ["id", "mã"] },
        limits,
      ),
    ).toEqual([
      {
        path: "columns[1]",
        message: "Dùng chữ không dấu, số hoặc _, bắt đầu bằng chữ",
      },
    ]);
    expect(
      validateComponentProps("Select", { options: ["á😀", "🚀"] }, limits),
    ).toEqual([]);
    expect(
      validateComponentProps("Select", { options: ["á😀x"] }, limits)[0].path,
    ).toBe("options[0]");
    expect(
      validateComponentProps("Select", { options: ["A", "B", "C"] }, limits)[0]
        .path,
    ).toBe("options");
  });

  it("chấp nhận liên kết chưa chọn đích trong bản nháp và chặn khóa lạ", () => {
    const schema = {
      meta: { name: "Kho" },
      entities: [{ name: "Item", fields: [{ name: "category", type: "ref" }] }],
    };
    expect(projectDraftSchema.safeParse(schema).success).toBe(true);
    expect(projectSchema.safeParse(schema).success).toBe(false);
    expect(
      projectDraftSchema.safeParse({
        ...schema,
        theme: { accent: "#000000", admin: true },
      }).success,
    ).toBe(false);
  });
});
