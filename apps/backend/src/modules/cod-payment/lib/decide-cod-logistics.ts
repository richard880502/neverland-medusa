/**
 * order.placed 時「要不要替貨到付款訂單建代收物流單」的決策（純函式）。
 *
 * 預付（pp_ecpay_ecpay）訂單的物流單由 api/ecpay/callback/route.ts 在付款
 * 完成後建立，這裡看到非 COD 訂單一律略過，所以兩條路徑對同一張訂單
 * 互斥；再加上 alreadyCreatedId 檢查，重送事件也不會重複建單。
 */

import {
  resolveLogisticsOrderInput,
  type LogisticsOrderContext,
  type ResolvedLogisticsOrderInput,
} from "../../ecpay-logistics/lib/resolve-order-input"

export type CodLogisticsDecision =
  | { action: "skip"; reason: "not_cod" | "already_created" }
  | { action: "error"; reason: string }
  | {
      action: "create"
      input: ResolvedLogisticsOrderInput & {
        isCollection: true
        collectionAmount: number
      }
    }

export function decideCodLogistics(args: {
  isCod: boolean
  context: ({ alreadyCreatedId: string | null } & LogisticsOrderContext) | null
}): CodLogisticsDecision {
  if (!args.isCod) {
    return { action: "skip", reason: "not_cod" }
  }

  if (!args.context) {
    return { action: "error", reason: "查不到訂單物流上下文" }
  }

  if (args.context.alreadyCreatedId) {
    return { action: "skip", reason: "already_created" }
  }

  const resolved = resolveLogisticsOrderInput(args.context)

  if (resolved.status === "not_applicable") {
    return {
      action: "error",
      reason: "貨到付款訂單沒有超商選店資料，無法建立代收物流單",
    }
  }

  if (resolved.status === "invalid") {
    return { action: "error", reason: resolved.reason }
  }

  return {
    action: "create",
    input: {
      ...resolved.input,
      isCollection: true,
      // 整數 TWD；UNIMARTC2C 另規定必須等於 GoodsAmount，兩者同源
      collectionAmount: resolved.input.goodsAmount,
    },
  }
}
