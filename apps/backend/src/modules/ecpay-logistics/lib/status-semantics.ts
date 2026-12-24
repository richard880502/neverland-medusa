/**
 * 把綠界物流貨態代碼解讀成階段，給訂單進度、出貨通知信、以及 Medusa 出貨狀態
 * 的自動同步（workflows/ecpay-logistics/sync-order-fulfillment.ts）共用。
 *
 * 代碼對照只有一份，在 status-table.ts（來源與規則寫在那個檔案開頭）。
 *
 * ## 四個階段
 *
 *   shipped          賣家已把包裹交給超商（寄件門市收件、物流中心驗收）
 *   arrived          包裹到了取件門市，等客人來取
 *   picked_up        客人已取貨
 *   delivery_failed  客人沒取，包裹退回
 *
 * 前三個有先後順序；delivery_failed 是另一條路，見 isSemanticStageAdvance。
 */

import { findLogisticsStatus } from "./status-table"
import type { LogisticsSemanticStage } from "./status-table"

export type { LogisticsSemanticStage }

export function resolveLogisticsSemanticStage(
  logisticsSubType: string | null | undefined,
  rtnCode: string | null | undefined
): LogisticsSemanticStage | null {
  return findLogisticsStatus(logisticsSubType, rtnCode)?.stage ?? null
}

/** 綠界官方的貨態說明；主動查詢的回應不帶說明文字時用它補上。 */
export function describeLogisticsStatusCode(
  logisticsSubType: string | null | undefined,
  rtnCode: string | null | undefined
): string | null {
  return findLogisticsStatus(logisticsSubType, rtnCode)?.message ?? null
}

const STAGE_ORDER: Record<
  Exclude<LogisticsSemanticStage, "delivery_failed">,
  number
> = {
  shipped: 1,
  arrived: 2,
  picked_up: 3,
}

/**
 * 新收到的階段算不算「往前」。通知可能亂序抵達，已經是「已取貨」又收到較舊的
 * 「已到店」時不該往回跳。
 *
 * delivery_failed 不在順序裡：收到就直接蓋過去（退回比進度重要）；已經是
 * delivery_failed 之後又收到別的階段也接受，因為包裹可能重新配達。
 */
export function isSemanticStageAdvance(
  current: LogisticsSemanticStage | null,
  incoming: LogisticsSemanticStage
): boolean {
  if (incoming === "delivery_failed") {
    return true
  }
  if (!current || current === "delivery_failed") {
    return true
  }
  return STAGE_ORDER[incoming] >= STAGE_ORDER[current]
}

/** 包裹是否已經離開賣家手上（已寄出、已到店或已取貨）。 */
export function hasLeftSeller(stage: LogisticsSemanticStage | null): boolean {
  return stage === "shipped" || stage === "arrived" || stage === "picked_up"
}

/**
 * 還會不會再變。已取貨和退回是終點，定時重查不用再問綠界
 * （jobs/recheck-stale-logistics-orders.ts）。
 */
export function isFinalStage(stage: LogisticsSemanticStage | null): boolean {
  return stage === "picked_up" || stage === "delivery_failed"
}

/** 中文顯示字串，給訂單狀態查詢用。 */
export function describeLogisticsSemanticStage(
  stage: LogisticsSemanticStage | null
): string | null {
  switch (stage) {
    case "shipped":
      return "已寄出"
    case "arrived":
      return "已到店，可取貨"
    case "picked_up":
      return "已取件"
    case "delivery_failed":
      return "逾期未取，已退回"
    default:
      return null
  }
}
