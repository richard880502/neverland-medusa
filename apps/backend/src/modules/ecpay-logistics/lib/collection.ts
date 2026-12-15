/**
 * 解讀綠界 QueryLogisticsTradeInfo／V5 回傳的代收貨款欄位（純函式，方便測試）。
 *
 * 官方規格（https://developers.ecpay.com.tw/7418.md）：
 *   - CollectionAmount（Int）：代收金額，0 代表這筆訂單不須代收貨款。
 *   - CollectionChargeFee（Int）：代收金額手續費。
 *   - CollectionAllocateDate（String，yyyy/MM/dd）：撥款日期，空字串代表還沒撥款。
 *   - CollectionAllocateAmount（Int）：撥款金額。注意 0 不代表「已撥 0 元」：
 *     當 CollectionAmount 不等於 0 而 CollectionAllocateDate 是空的，就是尚未撥款。
 *
 * 綠界所有欄位都是字串，所以全部先走 parseInteger，讀不出數字就當「沒有這個資訊」，
 * 不自己猜。
 */

export type CollectionState = "none" | "pending" | "allocated"

export interface LogisticsCollection {
  state: CollectionState
  amount: number
  chargeFee: number | null
  allocateDate: string | null
  allocateAmount: number | null
}

/** 字串轉整數：undefined、空字串、只有空白、非數字都回傳 null */
function parseInteger(value: string | undefined): number | null {
  if (value === undefined) {
    return null
  }

  const trimmed = value.trim()
  if (trimmed === "") {
    return null
  }

  const parsed = Number(trimmed)
  if (!Number.isInteger(parsed)) {
    return null
  }

  return parsed
}

export function parseLogisticsCollection(
  fields: Record<string, string | undefined>
): LogisticsCollection | null {
  const amount = parseInteger(fields.CollectionAmount)

  // 連代收金額都讀不出來：綠界沒說清楚，不猜。
  if (amount === null) {
    return null
  }

  // 代收金額 0（或負數）：這筆訂單根本不須代收貨款。
  if (amount <= 0) {
    return {
      state: "none",
      amount: 0,
      chargeFee: null,
      allocateDate: null,
      allocateAmount: null,
    }
  }

  const chargeFee = parseInteger(fields.CollectionChargeFee)
  const allocateDate = (fields.CollectionAllocateDate ?? "").trim()

  // 有代收但沒有撥款日期：即使 CollectionAllocateAmount 寫著 0，也還沒撥款。
  if (allocateDate === "") {
    return {
      state: "pending",
      amount,
      chargeFee,
      allocateDate: null,
      allocateAmount: null,
    }
  }

  return {
    state: "allocated",
    amount,
    chargeFee,
    allocateDate,
    allocateAmount: parseInteger(fields.CollectionAllocateAmount),
  }
}
