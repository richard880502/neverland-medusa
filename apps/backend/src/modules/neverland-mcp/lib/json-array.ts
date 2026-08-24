/**
 * Medusa 的 DML `model.json()` 欄位在型別上固定是 `Record<string, unknown>`
 * （見 node_modules/@medusajs/utils/dist/dml/properties/json.d.ts），即使
 * 實際存進去、讀出來的內容是陣列（scopes、redirect_uris、requested_scopes
 * 等）也一樣——執行期沒有任何差別，純粹是 TS 型別跟實際用途不匹配。這兩個
 * function 只是把那個已知的落差集中成一個有名字的轉換，不要在十幾個呼叫點
 * 各自重複 `as unknown as ...`。
 */
export function toJsonArray<T>(value: T[]): Record<string, unknown> {
  return value as unknown as Record<string, unknown>
}

export function fromJsonArray<T>(
  value: Record<string, unknown> | null | undefined
): T[] {
  return (value ?? []) as unknown as T[]
}
