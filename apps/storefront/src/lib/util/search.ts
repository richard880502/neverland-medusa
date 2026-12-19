// 商品搜尋的規則集中在這裡：搜尋頁（/search）和浮動搜尋視窗共用。
// 說明見 docs/storefront-search.md。

/** 關鍵字最多保留幾個字 */
export const SEARCH_QUERY_MAX_LENGTH = 200

/** 一次最多顯示幾件商品（搜尋頁和浮動視窗相同） */
export const SEARCH_RESULT_LIMIT = 24

/** 浮動視窗停止打字多久（毫秒）後才開始搜尋 */
export const SEARCH_DEBOUNCE_MS = 300

/** 整理關鍵字：取第一個值、去掉前後空白、限制長度。沒有關鍵字時回傳空字串。 */
export const normalizeSearchQuery = (q?: string | string[] | null): string =>
  (Array.isArray(q) ? q[0] : q)?.trim().slice(0, SEARCH_QUERY_MAX_LENGTH) ?? ""
