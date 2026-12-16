/**
 * 把任何形狀的錯誤轉成可讀的一行字。
 *
 * 需要這個是因為 Medusa workflow 失敗時丟出的常常不是 Error 實例，
 * 而是 `{ errors: [{ error }] }` 這類結構，用 String() 只會得到 "[object Object]"，
 * 對半夜要人工對帳的人完全沒有幫助。
 */
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }

  if (error && typeof error === "object") {
    const withErrors = error as { errors?: Array<{ error?: unknown; message?: string }> }

    if (Array.isArray(withErrors.errors) && withErrors.errors.length) {
      return withErrors.errors
        .map((entry) => {
          const inner = entry?.error
          if (inner instanceof Error) return inner.message
          if (typeof entry?.message === "string") return entry.message
          return JSON.stringify(inner ?? entry)
        })
        .join("; ")
    }

    try {
      return JSON.stringify(error)
    } catch {
      return Object.prototype.toString.call(error)
    }
  }

  return String(error)
}
