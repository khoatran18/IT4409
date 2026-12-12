// [CodeFlow · frontend Studio]
// Tải file về máy: lấy tên file từ header phản hồi và lưu blob (dùng khi tải zip).

/** Tên file trong `Content-Disposition: attachment; filename="..."`, undefined nếu header thiếu hoặc không đọc được. */
export function filenameFromDisposition(header: string | undefined): string | undefined {
  const match = header && /filename="?([^";]+)"?/i.exec(header)
  return match ? match[1] : undefined
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
