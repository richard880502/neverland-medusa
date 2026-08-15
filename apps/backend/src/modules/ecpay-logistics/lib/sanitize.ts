/**
 * 送往綠界物流 API 的欄位消毒與驗證。
 *
 * 綠界對物流欄位的限制比金流嚴格，而且違規時的錯誤訊息很難對應回欄位
 * （常見的只有一句「參數錯誤」）。在送出前擋下來，錯誤訊息才有辦法給人看。
 *
 * 注意：這裡的禁用字元清單是**物流**的（官方 8809.md），與金流的
 * truncateItemName 規則不同，不要互相套用。
 */

/**
 * GoodsName 不得包含的符號（官方 8809.md 逐字列出）：
 * ^ ' ` ! @ # % & * + " < > | _ [ ]
 * 另外綠界 CDN 會擋含 shell 特殊字元的輸入（; | 反引號），也在這個清單內。
 */
const GOODS_NAME_FORBIDDEN = /[\^'`!@#%&*+"<>|_[\];]/g

/** 姓名不可含表情符號（官方 8809.md：不可帶入不符合姓名規則的文字） */
const PICTOGRAPHIC = /\p{Extended_Pictographic}/gu

export const GOODS_NAME_MAX_LENGTH = 50
export const PERSON_NAME_MAX_LENGTH = 10

/**
 * 依「字元」而非位元組截斷，避免把中文字切一半 —— 切壞的 UTF-8 會讓綠界端
 * 算出的 CheckMacValue 與我們不同，變成無聲的建單失敗。
 */
function truncateByChar(input: string, maxChars: number): string {
  const chars = Array.from(input)
  return chars.length <= maxChars ? input : chars.slice(0, maxChars).join("")
}

/** 清掉禁用符號、壓掉多餘空白、截到 50 字元 */
export function sanitizeGoodsName(
  input: string,
  maxChars: number = GOODS_NAME_MAX_LENGTH
): string {
  const cleaned = input
    .replace(GOODS_NAME_FORBIDDEN, " ")
    .replace(PICTOGRAPHIC, "")
    .replace(/\s+/g, " ")
    .trim()

  return truncateByChar(cleaned, maxChars)
}

/** 清掉表情符號與前後空白、截到 10 字元 */
export function sanitizePersonName(
  input: string,
  maxChars: number = PERSON_NAME_MAX_LENGTH
): string {
  const cleaned = input.replace(PICTOGRAPHIC, "").replace(/\s+/g, " ").trim()
  return truncateByChar(cleaned, maxChars)
}

/**
 * 手機號碼規則：只允許數字、10 碼、必須 09 開頭。
 * C2C 的 SenderCellPhone 與所有情況的 ReceiverCellPhone 都必填且需符合這條。
 */
export function isValidCellPhone(input: string | undefined | null): boolean {
  return typeof input === "string" && /^09\d{8}$/.test(input)
}

/** 市話允許數字與 ()-# 這幾個符號（官方 8809.md） */
export function sanitizePhone(input: string): string {
  return input.replace(/[^\d()\-#]/g, "")
}

/**
 * 門市代碼。
 *
 * **刻意不截斷**：電子地圖回傳的 CVSStoreID 宣告是 String(9)，但建單的
 * ReceiverStoreID 宣告是 String(6)。目前無法確定 9 只是欄位上限（實際回傳
 * 就是 6 碼），還是真的會回傳超過 6 碼而需要截取。盲目截前 6 碼的風險是
 * 把貨寄到錯誤的門市，比建單失敗嚴重得多。
 *
 * TODO(待綠界確認)：確認 7-ELEVEN / 全家 C2C 實際回傳的 CVSStoreID 長度後，
 * 再決定要不要截斷。在那之前超過 6 碼會擋下建單並要求人工處理。
 */
export const RECEIVER_STORE_ID_MAX_LENGTH = 6

export function normalizeStoreId(input: string): string {
  return input.trim()
}
