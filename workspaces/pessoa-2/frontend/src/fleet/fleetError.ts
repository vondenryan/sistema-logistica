import { ApiError, formatApiError } from '../api'

export function formatFleetError(error: unknown, conflictMessage?: string): string {
  if (error instanceof ApiError && error.status === 409 && error.code === 'CONFLICT' && conflictMessage !== undefined) {
    return conflictMessage
  }
  return formatApiError(error)
}
