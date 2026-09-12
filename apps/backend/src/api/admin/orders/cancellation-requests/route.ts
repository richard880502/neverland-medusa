/**
 * 列出「顧客提出過取消請求、還沒被處理」的訂單，給後台一個專屬的待處理
 * 清單頁面用（見 admin/routes/cancellation-requests/page.tsx）。
 *
 * 為什麼不能直接用 `/admin/orders?metadata[...]=...` 過濾：
 * `FilterableOrderProps`（@medusajs/types/dist/order/common.d.ts）只開放
 * `id`／`sales_channel_id`／`customer_id`／`region_id`／`created_at`／
 * `updated_at`／`status` 這幾個固定欄位，不支援對 `metadata`（取消請求時間
 * `cancellation_requested_at` 存在這裡，見
 * workflows/steps/request-order-cancellation.ts）做過濾——這個專案已經在
 * 別的地方（workflows/steps/lookup-order-for-transfer.ts、
 * workflows/ecpay/get-order-by-merchant-trade-no.ts）直接讀過這個型別
 * 定義確認過，不是猜的，一律採同一套「先用能過濾的欄位縮小候選集合、
 * 再在記憶體裡比對 metadata」的解法。
 *
 * 這裡沒有像上述兩個案例一樣的「當天／某個 ID 附近」這種可以縮小時間窗的
 * 天然依據——取消請求理論上可能發生在任何時間點的訂單上——所以改成「掃描
 * 所有非取消狀態的訂單，依建立時間新到舊分批查詢，直到收集滿一頁請求筆數
 * 或掃描筆數超過安全上限」，安全上限是為了不讓這支端點在訂單量變很大之後
 * 變成一次全表掃描；命中上限時記一筆 log，並在回應裡標記
 * `scan_limit_reached`，讓後台知道結果可能不完整（現階段這個商店訂單量
 * 很小，實務上幾乎不會碰到這個上限）。
 *
 * ## 為什麼 `total` 欄位要另外分開查，不能跟掃描一起要
 *
 * 實測發現：對 order 實體的 `query.graph()` 只要同時滿足「有
 * `pagination`（skip/take）」+「fields 裡包含 `total`」這兩個條件，就會
 * 讓 Medusa 內部（`@medusajs/order` 的 `OrderRepository.findAndCount` →
 * `loadShippingAdjustments`）丟出
 * `Shipping method version is required to load adjustments`，跟資料本身
 * 完全無關（刪光所有缺 shipping method 的訂單後一樣會炸，拿掉 `total`
 * 或拿掉 `pagination` 其中一個就正常）——這是這個版本 Medusa 批次計算
 * 訂單金額時的一個已知會炸的路徑。單筆 `retrieveOrder()` 要 `total`
 * 不會觸發（走的是不同的內部路徑），所以掃描階段的 fields 故意不要
 * `total`，比對出符合條件的訂單之後，只對這一小批命中的訂單另外個別
 * 查一次 `total`——命中筆數在正常使用情境下很少，這樣做的額外查詢成本
 * 可以忽略。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { BigNumber, ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

const SCAN_BATCH_SIZE = 200
const SCAN_LIMIT = 4000

type OrderCandidate = {
  id: string
  display_id: number | null
  email: string | null
  status: string
  currency_code: string
  created_at: string
  metadata: Record<string, unknown> | null
  customer?: { id: string; first_name?: string | null; last_name?: string | null } | null
}

type OrderCandidateWithTotal = OrderCandidate & { total: number }

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const orderModuleService = req.scope.resolve(Modules.ORDER)

  const matches: OrderCandidate[] = []
  let scanned = 0
  let scanLimitReached = false

  for (let offset = 0; offset < SCAN_LIMIT; offset += SCAN_BATCH_SIZE) {
    const { data: batch } = await query.graph({
      entity: "order",
      fields: [
        "id",
        "display_id",
        "email",
        "status",
        "currency_code",
        "created_at",
        "metadata",
        "customer.*",
      ],
      filters: { status: { $ne: "canceled" } },
      pagination: { skip: offset, take: SCAN_BATCH_SIZE, order: { created_at: "DESC" } },
    })

    scanned += batch.length

    for (const order of batch as OrderCandidate[]) {
      if (order.metadata?.cancellation_requested_at) {
        matches.push(order)
      }
    }

    if (batch.length < SCAN_BATCH_SIZE) {
      break // 已經掃到最後一批
    }

    if (offset + SCAN_BATCH_SIZE >= SCAN_LIMIT) {
      scanLimitReached = true
      logger.warn(
        `[admin/orders/cancellation-requests] 掃描筆數達到安全上限 ${SCAN_LIMIT}，` +
          `結果可能不完整。訂單量已經成長到需要重新設計這支查詢的規模了。`
      )
    }
  }

  matches.sort((a, b) => {
    const aTime = String(a.metadata?.cancellation_requested_at ?? "")
    const bTime = String(b.metadata?.cancellation_requested_at ?? "")
    return bTime.localeCompare(aTime)
  })

  const matchesWithTotal: OrderCandidateWithTotal[] = await Promise.all(
    matches.map(async (order) => {
      const { total } = await orderModuleService.retrieveOrder(order.id, {
        select: ["total"],
      })
      return { ...order, total: new BigNumber(total).numeric }
    })
  )

  res.json({
    orders: matchesWithTotal,
    count: matchesWithTotal.length,
    scanned,
    scan_limit_reached: scanLimitReached,
  })
}
