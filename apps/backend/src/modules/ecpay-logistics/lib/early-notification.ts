/**
 * 狀態通知比物流單早到時的處理。
 *
 * 綠界收到建單請求後，會在回覆我們的同時就送出第一則狀態通知（RtnCode 300）。
 * 我們要等拿到建單回覆才把物流單寫進資料庫，所以這則通知有時會早個幾百毫秒到，
 * 當下查不到對應的物流單（2026-12-30 正式站訂單 9 實際發生）。
 *
 * 做法是多找幾次再下結論。通知端點是先回 `1|OK` 再處理
 * （api/ecpay/logistics/notify/route.ts），所以這裡等待不會讓綠界逾時重送。
 */

/** 每次重找之前等多久；加起來是最多願意等的時間（2.5 秒） */
export const EARLY_NOTIFICATION_RETRY_DELAYS_MS: readonly number[] = [
  300, 700, 1500,
]

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

/**
 * 先找一次，找不到就照 `delays` 等待後重找，找到就立刻回傳。
 * 全部找完都沒有才回 null。
 */
export async function lookupWithRetry<T>(
  lookup: () => Promise<T | null>,
  delays: readonly number[] = EARLY_NOTIFICATION_RETRY_DELAYS_MS,
  sleep: (ms: number) => Promise<void> = defaultSleep
): Promise<T | null> {
  const found = await lookup()

  if (found) {
    return found
  }

  for (const delay of delays) {
    await sleep(delay)

    const retried = await lookup()

    if (retried) {
      return retried
    }
  }

  return null
}
