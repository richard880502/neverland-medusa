/**
 * 單一段的動態網址參數（例如 [handle]）遇到中文時，Next 會把還沒解碼的
 * 「%E9%89%9A…」交給頁面，直接拿去查 Medusa 會查不到而變成 404。
 * 先解碼一次；本來就是解碼過的字或有不合法的 % 時，原樣回傳。
 */
export function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
