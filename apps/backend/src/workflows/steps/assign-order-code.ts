/**
 * 產生並保存「對外顯示用」的訂單編號。
 *
 * 背景：`order.display_id` 是資料庫自增序列，依序遞增——會洩漏目前訂單量，
 * 而且依序編號很容易被亂猜去查到別人的訂單（尤其之後如果有訪客訂單查詢
 * 功能）。跟使用者確認後，改成訂單成立時額外產生一組「日期 + 隨機碼」、
 * 猜不出規律的編號存進 `metadata.order_code`，前台/信件一律顯示這個，
 * `display_id` 只留 Medusa 後台內部看（同時顯示兩者，見
 * admin/widgets/order-external-code.tsx）。
 */

import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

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
    const orderModuleService = container.resolve(Modules.ORDER)
    const order = await orderModuleService.retrieveOrder(input.orderId, {
      select: ["id", "created_at", "metadata"],
    })

    const existingCode = order.metadata?.order_code as string | undefined
    if (existingCode) {
      return new StepResponse(existingCode)
    }

    const orderCode = generateOrderCode(new Date(order.created_at as unknown as string))

    await orderModuleService.updateOrders(input.orderId, {
      metadata: { ...order.metadata, order_code: orderCode },
    })

    return new StepResponse(orderCode)
  }
)
