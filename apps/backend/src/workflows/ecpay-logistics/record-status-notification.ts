import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { ECPAY_LOGISTICS } from "../../modules/ecpay-logistics"
import { lookupWithRetry } from "../../modules/ecpay-logistics/lib/early-notification"
import {
  isDuplicateStatusNotification,
  shouldAdvanceCurrentStatus,
} from "../../modules/ecpay-logistics/lib/status"
import type { StatusNotificationLike } from "../../modules/ecpay-logistics/lib/status"
import {
  describeLogisticsStatusCode,
  isSemanticStageAdvance,
  resolveLogisticsSemanticStage,
} from "../../modules/ecpay-logistics/lib/status-semantics"
import type { LogisticsSemanticStage } from "../../modules/ecpay-logistics/lib/status-semantics"
import type EcpayLogisticsModuleService from "../../modules/ecpay-logistics/service"
import { syncOrderFulfillmentWorkflow } from "./sync-order-fulfillment"

export interface RecordStatusNotificationInput {
  merchantTradeNo: string
  allPayLogisticsId?: string
  rtnCode: string
  rtnMsg?: string
  updateStatusDate?: string
  cvsPaymentNo?: string
  cvsValidationNo?: string
  /** 綠界送來的完整原始欄位，原樣存進紀錄表供日後稽核 */
  payload: Record<string, unknown>
  /**
   * 這筆狀態是怎麼來的——被動收到的 webhook（"notify"，預設值,向下相容
   * 既有呼叫端)，還是 2026-09-22 新增的主動查詢（"query"，見
   * workflows/ecpay-logistics/query-logistics-status.ts)。純粹是稽核
   * 紀錄用的標籤，不影響下面判斷「要不要推進目前狀態」的邏輯——兩種來源
   * 都是綠界自己的真實資料，判斷基準相同。
   */
  source?: "notify" | "query"
}

export interface RecordStatusNotificationResult {
  /** 是否找到對應的物流單 */
  matched: boolean
  /** 是否為已處理過的重複通知（綠界沒收到 1|OK 會重送） */
  duplicate: boolean
  /** 是否把這筆狀態寫成物流單的目前狀態 */
  advanced: boolean
}

/**
 * 把一筆物流狀態通知寫進紀錄表，必要時更新物流單的目前狀態。
 *
 * 冪等的定義在這裡是「同一張物流單 + 同一個狀態碼 + 同一個更新時間」只處理一次。
 * 不能只用狀態碼判重：7-ELEVEN C2C 二次進店會重新發送狀態通知，同一個代碼會在
 * 不同時間合法地出現第二次，那是兩個真實事件。
 *
 * 記錄之後，代碼認得的話會更新物流單的階段（lib/status-semantics.ts），再讓 Medusa
 * 訂單的出貨狀態跟上（sync-order-fulfillment.ts）。
 */
const recordStatusNotificationStep = createStep(
  "record-status-notification",
  async (input: RecordStatusNotificationInput, { container }) => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    const service =
      container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

    const incoming: StatusNotificationLike = {
      all_pay_logistics_id: input.allPayLogisticsId ?? null,
      rtn_code: input.rtnCode,
      update_status_date: input.updateStatusDate ?? null,
    }

    const findOrder = async () => {
      const byTradeNo = input.merchantTradeNo
        ? await service.findOrderByTradeNo(input.merchantTradeNo)
        : null

      if (byTradeNo || !input.allPayLogisticsId) {
        return byTradeNo
      }

      return service.findOrderByAllPayLogisticsId(input.allPayLogisticsId)
    }

    // 綠界的第一則通知可能比我們存好物流單還早到，被動收到的通知多找幾次
    // （lib/early-notification.ts）。主動查詢是從已存在的物流單出發，不用等。
    const order =
      (input.source ?? "notify") === "notify"
        ? await lookupWithRetry(findOrder)
        : await findOrder()

    const merchantTradeNo =
      (order?.merchant_trade_no as string | undefined) ?? input.merchantTradeNo

    if (!order) {
      // 等過之後還是找不到也要留紀錄：可能是建單回覆特別慢，也可能是別的
      // 環境的單被送到這裡。丟掉資料會讓事後完全無從追查。
      await service.appendStatusLog({
        merchantTradeNo,
        allPayLogisticsId: input.allPayLogisticsId,
        rtnCode: input.rtnCode,
        rtnMsg: input.rtnMsg,
        updateStatusDate: input.updateStatusDate,
        source: input.source ?? "notify",
        payload: input.payload,
      })

      logger.warn(
        `[ecpay-logistics] 收到找不到對應物流單的狀態通知，已記錄但未更新：` +
          `MerchantTradeNo=${input.merchantTradeNo}｜AllPayLogisticsID=${input.allPayLogisticsId ?? "-"}｜RtnCode=${input.rtnCode}`
      )

      return new StepResponse<RecordStatusNotificationResult>({
        matched: false,
        duplicate: false,
        advanced: false,
      })
    }

    const existingLogs = (await service.listStatusLogs(
      merchantTradeNo
    )) as unknown as StatusNotificationLike[]

    if (isDuplicateStatusNotification(existingLogs, incoming)) {
      logger.info(
        `[ecpay-logistics] 重複的狀態通知，已略過：${merchantTradeNo}｜RtnCode=${input.rtnCode}｜${input.updateStatusDate ?? "-"}`
      )

      return new StepResponse<RecordStatusNotificationResult>({
        matched: true,
        duplicate: true,
        advanced: false,
      })
    }

    await service.appendStatusLog({
      merchantTradeNo,
      allPayLogisticsId: input.allPayLogisticsId,
      rtnCode: input.rtnCode,
      rtnMsg: input.rtnMsg,
      updateStatusDate: input.updateStatusDate,
      source: input.source ?? "notify",
      payload: input.payload,
    })

    const advanced = shouldAdvanceCurrentStatus(
      {
        current_rtn_code: order.current_rtn_code as string | null,
        last_status_at: order.last_status_at as string | null,
      },
      incoming
    )

    const subType = order.logistics_sub_type as string | null

    if (advanced) {
      await service.setCurrentStatus(order.id as string, {
        rtnCode: input.rtnCode,
        // 主動查詢的回應沒有說明文字，用官方代碼表補上，後台才看得到狀態
        rtnMsg:
          input.rtnMsg ?? describeLogisticsStatusCode(subType, input.rtnCode),
        updateStatusDate: input.updateStatusDate,
        allPayLogisticsId: input.allPayLogisticsId,
        cvsPaymentNo: input.cvsPaymentNo,
        cvsValidationNo: input.cvsValidationNo,
      })
    }

    // 階段和上面的 `advanced` 分開判斷：`advanced` 只看時間先後，階段看的是
    // 這個代碼代表進度走到哪。認不得的代碼不改階段。
    const stage = resolveLogisticsSemanticStage(subType, input.rtnCode)
    const currentStage =
      (order.semantic_stage as LogisticsSemanticStage | null) ?? null

    if (stage && isSemanticStageAdvance(currentStage, stage)) {
      await service.setSemanticStage(order.id as string, stage)

      // 失敗不會丟出來（裡面自己記錄並提醒），貨態的記錄不受影響
      await syncOrderFulfillmentWorkflow(container).run({
        input: { logisticsOrderId: order.id as string },
      })
    }

    logger.info(
      `[ecpay-logistics] 狀態通知已記錄：${merchantTradeNo}｜RtnCode=${input.rtnCode}｜` +
        `RtnMsg=${input.rtnMsg ?? "-"}｜${advanced ? "已更新目前狀態" : "較舊的狀態，只記錄"}`
    )

    return new StepResponse<RecordStatusNotificationResult>({
      matched: true,
      duplicate: false,
      advanced,
    })
  }
)

export const recordEcpayLogisticsStatusWorkflow = createWorkflow(
  "record-ecpay-logistics-status",
  (input: RecordStatusNotificationInput) => {
    const result = recordStatusNotificationStep(input)
    return new WorkflowResponse(result)
  }
)
