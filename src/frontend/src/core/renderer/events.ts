// [CodeFlow · frontend Studio]
// Kiểm tra một trang có hiện với role đang xem trong preview hay không (requireRole).

export function isVisibleTo(requireRole: string[], role: string): boolean {
  return requireRole.length === 0 || requireRole.includes(role)
}
