import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { ECPAY_LOGISTICS } from "../../modules/ecpay-logistics"
import {
  isDuplicateStatusNotification,
  shouldAdvanceCurrentStatus,
} from "../../modules/ecpay-logistics/lib/status"
import type { StatusNotificationLike } from "../../modules/ecpay-logistics/lib/status"
import {
  isSemanticStageAdvance,
  resolveLogisticsSemanticStage,
} from "../../modules/ecpay-logistics/lib/status-semantics"
import type EcpayLogisticsModuleService from "../../modules/ecpay-logistics/service"
import { sendCvsArrivedEmailWorkflow } from "./send-cvs-arrived-email"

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
 * 這裡**不解讀狀態碼的語意**，只原樣保存。原因見
 * modules/ecpay-logistics/lib/status.ts 開頭（官方文件對 2067 的說法自相矛盾，
 * 需先向綠界確認）。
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

    let order = input.merchantTradeNo
      ? await service.findOrderByTradeNo(input.merchantTradeNo)
      : null

    if (!order && input.allPayLogisticsId) {
      order = await service.findOrderByAllPayLogisticsId(input.allPayLogisticsId)
    }

    const merchantTradeNo =
      (order?.merchant_trade_no as string | undefined) ?? input.merchantTradeNo

    if (!order) {
      // 找不到對應物流單也要留紀錄：可能是資料庫還沒寫入就先收到通知，
      // 也可能是別的環境的單被送到這裡。丟掉資料會讓事後完全無從追查。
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

    if (advanced) {
      await service.setCurrentStatus(order.id as string, {
        rtnCode: input.rtnCode,
        rtnMsg: input.rtnMsg,
        updateStatusDate: input.updateStatusDate,
        allPayLogisticsId: input.allPayLogisticsId,
        cvsPaymentNo: input.cvsPaymentNo,
        cvsValidationNo: input.cvsValidationNo,
      })
    }

    // 語意狀態解讀——見 lib/status-semantics.ts 開頭記錄的已知風險
    // （使用者已知情並明確要求建置）。獨立於上面的 `advanced`（那是
    // 「原始代碼要不要覆寫成目前狀態」的時間序判斷），這裡是「語意上
    // 算不算往前推進」，兩者判斷依據不同，刻意分開。
    const semanticStage = resolveLogisticsSemanticStage(input.rtnCode)

    if (semanticStage) {
      const currentStage =
        (order.semantic_stage as
          | "arrived"
          | "picked_up"
          | "delivery_failed"
          | null) ?? null

      if (isSemanticStageAdvance(currentStage, semanticStage)) {
        await service.setSemanticStage(order.id as string, semanticStage)

        const alreadyNotified = Boolean(order.shipped_email_sent_at)
        const orderId = order.order_id as string | null

        if (semanticStage === "arrived" && !alreadyNotified && orderId) {
          try {
            await sendCvsArrivedEmailWorkflow(container).run({
              input: {
                orderId,
                cvsPaymentNo:
                  input.cvsPaymentNo ?? (order.cvs_payment_no as string | null),
              },
            })
            await service.markShippedEmailSent(order.id as string, new Date())
          } catch (error) {
            // 通知信寄失敗不該讓狀態通知本身回報失敗——物流狀態已經記錄
            // 成功了，這裡只記 log，跟這個專案其他通知信失敗處理方式一致。
            logger.error(
              `[ecpay-logistics] 已到店出貨通知信寄送失敗（物流單 ${order.id}｜訂單 ${orderId}）：` +
                `${error instanceof Error ? error.message : String(error)}`
            )
          }
        }
      }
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
