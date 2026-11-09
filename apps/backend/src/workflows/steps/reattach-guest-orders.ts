/**
 * 訪客訂單自動歸戶：把「跟這個已驗證會員信箱相同、但掛在訪客身分底下」
 * 的訂單，過戶到這個會員自己的顧客資料上，並清掉用完的訪客空殼。
 *
 * ## 安全性前提
 *
 * 這個 step 只會在 Email 驗證通過（見
 * workflows/steps/confirm-customer-email-verification.ts）之後被觸發，
 * 而 Email 驗證本身就是在證明「這個人真的掌控這個信箱」——這正是判斷
 * 該不該過戶訂單唯一需要的安全門檻。跟 Medusa 官方的「訂單移轉」流程
 * （逐筆訂單各自寄一次確認信）比，差別只在於這裡用「會員信箱本身已經
 * 驗證過」取代「每一筆訂單各自確認一次」，安全等級是一樣的，只是換一種
 * 已經存在的驗證方式，不是新的信任假設。
 *
 * ## Medusa 不會自動合併顧客紀錄，這裡也不去合併
 *
 * 訪客結帳建立的顧客（`has_account=false`）跟後來真的註冊的顧客
 * （`has_account=true`）在 Medusa 裡永遠是兩筆獨立的紀錄，即使 email
 * 完全相同——這是 Medusa 本來的行為，不是 bug（已經直接查證過）。這裡
 * 因此不去「合併」兩筆顧客紀錄，只是把訪客那筆底下的**訂單**過戶到會員
 * 這筆顧客名下（`order.customer_id` 改指），訪客那筆顧客紀錄本身在過戶
 * 完之後直接刪除（軟刪除），避免後台 Customers 列表留著一筆看起來像
 * 同一個人、實際上已經沒用的空紀錄。
 */

import type { ICustomerModuleService, IOrderModuleService, Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

export type ReattachGuestOrdersInput = {
  customerId: string
  email: string
}

export type ReattachGuestOrdersResult = {
  reattached_order_count: number
  removed_guest_customer_count: number
}

export const reattachGuestOrdersStep = createStep(
  "reattach-guest-orders",
  async (input: ReattachGuestOrdersInput, { container }) => {
    const customerModuleService = container.resolve<ICustomerModuleService>(Modules.CUSTOMER)
    const orderModuleService = container.resolve<IOrderModuleService>(Modules.ORDER)
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

    const guestCustomers = await customerModuleService.listCustomers({
      email: input.email,
      has_account: false,
    })

    let reattachedOrderCount = 0
    let removedGuestCustomerCount = 0

    for (const guestCustomer of guestCustomers) {
      const guestOrders = await orderModuleService.listOrders(
        { customer_id: guestCustomer.id },
        { select: ["id"] }
      )

      if (guestOrders.length > 0) {
        await orderModuleService.updateOrders(
          { customer_id: guestCustomer.id },
          { customer_id: input.customerId }
        )
        reattachedOrderCount += guestOrders.length
      }

      // 訂單過戶完、或這個訪客顧客本來就沒有任何訂單（單純棄單留下的
      // 空殼），都一起清掉——email 已經驗證過、確定歸戶給這個會員了，
      // 這筆訪客紀錄不會再有其他用途。
      await customerModuleService.deleteCustomers(guestCustomer.id)
      removedGuestCustomerCount += 1
    }

    logger.info(
      `[reattach-guest-orders] email=${input.email} 歸戶到 customer=${input.customerId}：` +
        `過戶 ${reattachedOrderCount} 筆訂單、清除 ${removedGuestCustomerCount} 筆訪客顧客紀錄`
    )

    // 沒有補償：這是根據「Email 已驗證」這個既成事實做的資料整併，
    // 回滾只會讓訂單又變回歸屬不明的訪客身分，不會比較安全。
    return new StepResponse({
      reattached_order_count: reattachedOrderCount,
      removed_guest_customer_count: removedGuestCustomerCount,
    })
  }
)
