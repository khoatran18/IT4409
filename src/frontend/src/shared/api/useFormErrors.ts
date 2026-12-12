// [CodeFlow · frontend Studio]
// Hook gom lỗi theo từng ô của form (lỗi từ backend và lỗi khi gõ).

import { useState } from 'react'
import { clearFieldApiError, fieldApiError, getApiError, type ApiErrorBody } from './errors'

export function useFormErrors() {
  const [failure, setFailure] = useState<ApiErrorBody | null>(null)
  return {
    set: (error: unknown) => setFailure(getApiError(error)),
    clear: (field?: string) => setFailure((current) => field ? clearFieldApiError(current, field) : null),
    field: (name: string) => fieldApiError(failure, name),
    general: (...fields: string[]) => {
      if (failure && (!failure.details?.length || failure.details.some((issue) => !fields.includes(issue.path)))) {
        return failure.message
      }
    },
  }
}
