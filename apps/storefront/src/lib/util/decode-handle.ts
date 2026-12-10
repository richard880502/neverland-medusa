/**
 * 網址裡的中文分類（例如「期間sale」）從 Next.js 的 params 拿到時還是
 * %E6%9C%9F… 編碼過的樣子；不解開的話送到 Medusa 會再被編碼一次而查不到。
 */
export function decodeHandleSegments(segments: string[]) {
  return segments.map((s) => {
    try {
      return decodeURIComponent(s)
    } catch {
      return s
    }
  })
}
