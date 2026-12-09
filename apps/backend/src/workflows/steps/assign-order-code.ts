/**
 * 產生並保存「對外顯示用」的訂單編號。
 *
 * 背景：`order.display_id` 是資料庫自增序列，依序遞增——會洩漏目前訂單量，
 * 而且依序編號很容易被亂猜去查到別人的訂單（尤其之後如果有訪客訂單查詢
 * 功能）。跟使用者確認後，改成訂單成立時額外產生一組「日期 + 隨機碼」、
 * 猜不出規律的編號存進 `metadata.order_code`，前台/信件一律顯示這個，
 * `display_id` 只留 Medusa 後台內部看（同時顯示兩者，見
 * admin/widgets/order-external-code.tsx）。
 *
 * 2026-09-08：同一組編號額外寫進 `custom_display_id`。這個欄位本身不是
 * 給後台顯示用的（後台畫面只認 display_id，custom_display_id 沒有對應
 * UI），但 Medusa 內建的 order module DML 把它標成 `.searchable()`——
 * 後台訂單列表最上面那個搜尋框做的是跨 searchable 欄位的 ILIKE 全文檢索
 * （見 @medusajs/utils 的 mikro-orm-free-text-search-filter），`metadata`
 * 是 jsonb 欄位、天生不在這個名單裡，客服拿著客人回報的 order_code 沒辦法
 * 直接在後台搜尋框查到訂單。寫進這個閒置但可搜尋的欄位，不用碰
 * `/admin/orders` 的核心路由、也不用管它預設的分頁/欄位形狀，客服就能直接
 * 貼 order_code 進搜尋框查到訂單。
 *
 * ⚠️ `custom_display_id` 在資料庫層有唯一值限制（見 @medusajs/order 的
 * order model：`IDX_order_custom_display_id`，`unique: true`）——跟
 * `metadata.order_code` 完全不同，後者從來沒有唯一性要求，32^6 組合本來
 * 就假設「幾乎不會撞號」就夠了。現在多了一個硬性資料庫限制，理論上極低
 * 機率的撞號會直接讓這次更新丟例外，如果不處理，會讓一張訂單的
 * 「產生對外編號」這一步失敗——這比「搜尋不到訂單」嚴重得多，所以這裡
 * 加了撞號重試（最多 5 次），真的連續撞號到用完重試次數，寧可放棄寫
 * `custom_display_id`（訂單還是有 `metadata.order_code` 可用，只是後台
 * 搜尋不到），也不要讓訂單建立流程被這個錦上添花的功能卡死。
 * `UpdateOrderDTO` 的型別定義沒有開放 `custom_display_id`（`OrderDTO` 讀
 * 得到、寫入介面卻沒收，應該是 @medusajs/types 的疏漏——資料庫欄位跟
 * 官方 export-orders 等內建功能都真的有在用這個欄位），所以用 `as`
 * 補一個型別斷言，不是繞過真正的資料驗證。
 */

import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { IOrderModuleService, UpdateOrderDTO } from "@medusajs/framework/types"

/**
 * 排除容易看錯／唸錯的字元：0/O、1/I/L。客服跟客人在電話或訊息裡核對
 * 編號時不會抄錯。
 */
// exported so lookup-order-for-transfer.ts can validate a user-submitted
// code against the exact same alphabet/length without maintaining a second
// copy that could drift out of sync with the generator.
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
export const CODE_LENGTH = 6

function generateOrderCode(createdAt: Date): string {
  const datePart = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(createdAt)
    .replace(/-/g, "")

  const randomPart = Array.from({ length: CODE_LENGTH }, () =>
    CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  ).join("")

  return `NL${datePart}-${randomPart}`
}

/**
 * 判斷是否為 `custom_display_id` 那個唯一索引撞號，而不是其他真正該往上
 * 丟的錯誤。不特別 import MikroORM 的 `UniqueConstraintViolationException`
 * 直接 instanceof 判斷——這一層呼叫路徑（order module service）不保證
 * 錯誤沒有被包裝過，比對訊息字串（含 Postgres unique_violation 的
 * SQLSTATE 23505、索引名稱、標準英文措辭）比較不怕中間多包了幾層。
 */
function isCustomDisplayIdCollision(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return (
    /custom_display_id/i.test(message) &&
    (/23505/.test(message) ||
      /unique/i.test(message) ||
      /duplicate/i.test(message))
  )
}

type AssignOrderCodeInput = {
  orderId: string
}

/**
 * 冪等：同一張訂單重複觸發（例如事件重送）不會換號——已經有 order_code
 * 就直接回傳現有值，不重新產生，否則客人可能在確認頁跟信件裡看到兩組
 * 不一樣的編號。
 */
export const assignOrderCodeStep = createStep(
  "assign-order-code",
  async (input: AssignOrderCodeInput, { container }) => {
    const orderModuleService = container.resolve<IOrderModuleService>(Modules.ORDER)
    const order = await orderModuleService.retrieveOrder(input.orderId, {
      select: ["id", "created_at", "metadata"],
    })

    const existingCode = order.metadata?.order_code as string | undefined
    if (existingCode) {
      return new StepResponse(existingCode)
    }

    const createdAt = new Date(order.created_at as unknown as string)
    const maxAttempts = 5

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const orderCode = generateOrderCode(createdAt)

      try {
        await orderModuleService.updateOrders(input.orderId, {
          metadata: { ...order.metadata, order_code: orderCode },
          custom_display_id: orderCode,
        } as UpdateOrderDTO)

        return new StepResponse(orderCode)
      } catch (error) {
        if (!isCustomDisplayIdCollision(error) || attempt === maxAttempts) {
          if (!isCustomDisplayIdCollision(error)) {
            throw error
          }
          // 用完重試次數還在撞號：極端情況下寧可放棄 custom_display_id，
          // 也不要讓訂單卡在「連對外編號都產生不出來」。metadata.order_code
          // 沒有唯一性限制，一定寫得進去。
          const fallbackCode = generateOrderCode(createdAt)
          await orderModuleService.updateOrders(input.orderId, {
            metadata: { ...order.metadata, order_code: fallbackCode },
          })
          return new StepResponse(fallbackCode)
        }
      }
    }

    // 型別上不可達（迴圈一定會在 maxAttempts 內 return），純粹讓 TS 安心。
    throw new Error("assign-order-code: unreachable")
  }
)
