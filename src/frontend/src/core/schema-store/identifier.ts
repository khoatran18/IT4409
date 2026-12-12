// [CodeFlow · frontend Studio]
// Chuẩn hóa tên người dùng gõ (bỏ dấu tiếng Việt) thành mã hợp lệ cho entity, field, role, và mẫu
// kiểm tra route.

/** Bỏ dấu tiếng Việt (và mọi dấu tổ hợp khác), đ thành d. */
export function stripDiacritics(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
}

export const IDENTIFIER_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/

/**
 * Đổi chữ người dùng gõ thành tên kỹ thuật hợp lệ: bỏ dấu, bỏ ký tự lạ, viết hoa chữ đầu mỗi từ sau từ đầu.
 * "Sản phẩm" thành `SanPham`, "giá bán" thành `giaBan`. Trả về '' nếu không còn chữ hay số nào.
 */
export function toIdentifier(text: string): string {
  const words = stripDiacritics(text)
    .split(/[^A-Za-z0-9_]+/)
    .filter(Boolean)
  if (words.length === 0) return ''
  const name = words.map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1))).join('')
  return /^[A-Za-z]/.test(name) ? name : `x${name}`
}

/** Route chỉ gồm ký tự an toàn; khớp ràng buộc của validator phía server. */
export const ROUTE_PATTERN = /^\/[A-Za-z0-9_\-/:.]*$/
