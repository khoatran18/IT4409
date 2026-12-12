import { describe, expect, it } from 'vitest'
import { IDENTIFIER_PATTERN, ROUTE_PATTERN, stripDiacritics, toIdentifier } from './identifier'

describe('toIdentifier', () => {
  it('bỏ dấu tiếng Việt và viết hoa chữ đầu các từ sau', () => {
    expect(toIdentifier('Sản phẩm')).toBe('SanPham')
    expect(toIdentifier('giá bán')).toBe('giaBan')
    expect(toIdentifier('Đơn vị tính')).toBe('DonViTinh')
    expect(toIdentifier('Người dùng')).toBe('NguoiDung')
  })
  it('bỏ ký tự lạ, thêm tiền tố khi bắt đầu bằng số, rỗng khi không còn gì', () => {
    expect(toIdentifier('a-b c!')).toBe('aBC')
    expect(toIdentifier('2024 báo cáo')).toBe('x2024BaoCao')
    expect(toIdentifier('***')).toBe('')
    expect(toIdentifier('')).toBe('')
  })
  it('kết quả luôn là tên hợp lệ', () => {
    for (const text of ['Sản phẩm', 'Ấ ế ổ', '1', '_x', 'Tên (mới)', 'ǅ']) {
      const out = toIdentifier(text)
      if (out) expect(out).toMatch(IDENTIFIER_PATTERN)
    }
  })
})

describe('stripDiacritics / ROUTE_PATTERN', () => {
  it('đ và dấu tổ hợp', () => {
    expect(stripDiacritics('Đường đi')).toBe('Duong di')
  })
  it('route chỉ ký tự an toàn', () => {
    expect(ROUTE_PATTERN.test('/bao-cao/:id')).toBe(true)
    expect(ROUTE_PATTERN.test('/báo-cáo')).toBe(false)
    expect(ROUTE_PATTERN.test('/a b')).toBe(false)
  })
})
