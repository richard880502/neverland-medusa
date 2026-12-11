/**
 * 向綠界取消一張 7-ELEVEN C2C 物流單（`/Express/CancelC2COrder`）。
 *
 * ## 為什麼需要這個
 *
 * 2026-12-11 之前，物流單只會建立、不會取消：後台把訂單取消了，綠界那邊的
 * 物流單仍然掛著「訂單處理中」，只能登入綠界廠商後台手動取消。12/10 的兩筆
 * 測試訂單就是這樣留下兩張沒人處理的物流單。
 *
 * ## 兩個入口
 *
 *   1. 後台訂單頁「綠界物流資訊」區塊的「取消物流單」按鈕
 *      （POST /admin/ecpay-logistics/orders/cancel）
 *   2. 訂單被取消時自動取消（subscribers/order-canceled-logistics.ts）
 *
 * ## 取消之後
 *
 * 成功就標記 canceled_at、寫一筆 source="cancel" 的狀態紀錄，再主動查詢一次
 * 綠界的實際狀態（測試站實測取消後是 9999），讓畫面上的物流狀態跟著更新。
 * 查詢失敗不影響取消結果——取消已經成功了，狀態晚點由定時排程補上也行。
 *
 * 綠界回「訂單已取消」時（有人先在綠界後台取消了），一樣標記 canceled_at，
 * 讓我們的紀錄跟綠界一致。
 */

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
  checkCancelEligibility,
  isAlreadyCanceledMessage,
} from "../../modules/ecpay-logistics/lib/cancel"
import type { CancellableOrderLike } from "../../modules/ecpay-logistics/lib/cancel"
import { loadLogisticsConfig } from "../../modules/ecpay-logistics/lib/config"
import {
  buildCancelOrderParams,
  requestCancelLogisticsOrder,
} from "../../modules/ecpay-logistics/lib/ecpay-logistics-api"
import type EcpayLogisticsModuleService from "../../modules/ecpay-logistics/service"
import { queryLogisticsStatusWorkflow } from "./query-logistics-status"

export interface CancelLogisticsOrderInput {
  merchantTradeNo: string
  /** 誰觸發的（後台使用者 id，或 "order.canceled"），寫進狀態紀錄備查 */
  triggeredBy?: string
}

export interface CancelLogisticsOrderResult {
  success: boolean
  /** 人類可讀的結果說明，給後台 widget 直接顯示 */
  message: string
}

type LogisticsOrderRow = CancellableOrderLike & {
  id: string
  merchant_trade_no: string
}

const cancelLogisticsOrderStep = createStep(
  "cancel-logistics-order",
  async (
    input: CancelLogisticsOrderInput,
    { container }
  ): Promise<StepResponse<CancelLogisticsOrderResult>> => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    const service =
      container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

    if (!input.merchantTradeNo) {
      return new StepResponse({
        success: false,
        message: "缺少 MerchantTradeNo，無法取消。",
      })
    }

    const order = (await service.findOrderByTradeNo(
      input.merchantTradeNo
    )) as LogisticsOrderRow | null

    if (!order) {
      return new StepResponse({
        success: false,
        message: `找不到物流單 ${input.merchantTradeNo}。`,
      })
    }

    const eligibility = checkCancelEligibility(order)
    if (!eligibility.ok) {
      return new StepResponse({ success: false, message: eligibility.reason })
    }

    const { config, missing } = await loadLogisticsConfig(container)
    if (missing.length) {
      return new StepResponse({
        success: false,
        message: `尚未設定綠界物流金鑰（缺少：${missing.join("、")}），無法取消。`,
      })
    }

    const allPayLogisticsId = order.all_pay_logistics_id as string
    const params = buildCancelOrderParams(config, {
      logisticsSubType: order.logistics_sub_type as string,
      allPayLogisticsId,
      cvsPaymentNo: order.cvs_payment_no as string,
      cvsValidationNo: order.cvs_validation_no as string,
    })

    let called: Awaited<ReturnType<typeof requestCancelLogisticsOrder>>
    try {
      called = await requestCancelLogisticsOrder(config.environment, params)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      logger.error(
        `[ecpay-logistics] 取消物流單失敗：${order.merchant_trade_no}｜${detail}`
      )
      return new StepResponse({ success: false, message: `取消失敗：${detail}` })
    }

    const alreadyCanceled =
      !called.success && isAlreadyCanceledMessage(called.errorMessage)

    // 成功、失敗都留一筆紀錄：這張表是出貨爭議時唯一的稽核軌跡。
    await service.appendStatusLog({
      merchantTradeNo: order.merchant_trade_no,
      allPayLogisticsId,
      rtnCode: called.success ? "CANCEL_OK" : "CANCEL_FAILED",
      rtnMsg: called.success ? "已向綠界取消物流單" : called.errorMessage ?? null,
      source: "cancel",
      payload: {
        raw: called.raw,
        http_status: called.httpStatus,
        triggered_by: input.triggeredBy ?? null,
      },
    })

    if (!called.success && !alreadyCanceled) {
      logger.warn(
        `[ecpay-logistics] 綠界拒絕取消物流單：${order.merchant_trade_no}｜` +
          `AllPayLogisticsID=${allPayLogisticsId}｜${called.errorMessage}`
      )
      return new StepResponse({
        success: false,
        message: `綠界拒絕取消：${called.errorMessage}`,
      })
    }

    await service.markCanceled(order.id, new Date())
    logger.info(
      `[ecpay-logistics] 物流單已取消：${order.merchant_trade_no}｜` +
        `AllPayLogisticsID=${allPayLogisticsId}｜觸發=${input.triggeredBy ?? "-"}` +
        (alreadyCanceled ? "｜綠界那邊原本就已取消" : "")
    )

    // 取消後查一次綠界的實際狀態，讓畫面上的物流狀態跟著更新。
    try {
      await queryLogisticsStatusWorkflow(container).run({
        input: {
          merchantTradeNo: order.merchant_trade_no,
          allPayLogisticsId,
        },
      })
    } catch (error) {
      logger.warn(
        `[ecpay-logistics] 取消後查詢狀態失敗（不影響取消結果）：` +
          `${order.merchant_trade_no}｜${
            error instanceof Error ? error.message : String(error)
          }`
      )
    }

    return new StepResponse({
      success: true,
      message: alreadyCanceled
        ? "綠界那邊這張物流單原本就已經取消，已同步標記為取消。"
        : "已向綠界取消物流單。",
    })
  }
)

export const cancelEcpayLogisticsOrderWorkflow = createWorkflow(
  "cancel-ecpay-logistics-order",
  (input: CancelLogisticsOrderInput) => {
    const result = cancelLogisticsOrderStep(input)
    return new WorkflowResponse(result)
  }
)
