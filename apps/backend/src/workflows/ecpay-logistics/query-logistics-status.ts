/**
 * 主動查詢一張物流單目前在綠界那邊的真實狀態（`/Helper/QueryLogisticsTradeInfo/V5`）。
 *
 * ## 為什麼需要這個
 *
 * 在這之前，物流單的狀態完全依賴綠界被動送來的通知（notify）。官方文件本身
 * 就提醒：通知如果沒收到 `1|OK`，會重試「約每 2 小時、每日最多 4 次，
 * 從貨態更新日起維持三天」——過了這個視窗綠界就不會再送。一旦真的漏收
 * （網路問題、我們自己的處理曾經出錯……），這張物流單的狀態就會永遠卡在
 * 舊的代碼，沒有任何補救方式，客人跟管理人員都只能看著一個過期的狀態。
 * 這支 workflow 就是官方建議的補救手段：需要的時候主動問一次。
 *
 * ## 重用 record-status-notification 的理由
 *
 * 「查到一筆狀態之後該怎麼處理」（判重、要不要推進、語意狀態解讀、
 * 已到店通知信)跟被動收到 webhook 時完全是同一套邏輯——查詢跟通知都是
 * 「綠界告訴我們這張物流單現在的真實狀態」，只是取得的管道不同。分開寫
 * 兩份等於哪天狀態碼對照表要改，兩個地方都要記得改，這裡直接呼叫
 * recordEcpayLogisticsStatusWorkflow，用 `source: "query"` 標記來源即可。
 *
 * ## 查詢回應跟通知回應的欄位不完全一樣
 *
 * 直接向官方即時文件（https://developers.ecpay.com.tw/7418.md）查證過：
 * 查詢回應用 `LogisticsStatus`（不是通知用的 `RtnCode`），而且**沒有**
 * `RtnMsg`／`UpdateStatusDate` 這兩個通知回應才有的欄位。沒有更新時間不是
 * 問題——`shouldAdvanceCurrentStatus()` 本來就把「沒有時間」視為「一律可
 * 推進」（見 lib/status.ts 的說明），主動查詢的資料本來就該當作最新事實。
 */

import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { loadLogisticsConfig } from "../../modules/ecpay-logistics/lib/config"
import {
  buildQueryParams,
  requestQueryLogisticsTradeInfo,
} from "../../modules/ecpay-logistics/lib/ecpay-logistics-api"
import { recordEcpayLogisticsStatusWorkflow } from "./record-status-notification"

export interface QueryLogisticsStatusInput {
  /** AllPayLogisticsID 與 MerchantTradeNo 至少要有一個，優先用 AllPayLogisticsID */
  merchantTradeNo?: string
  allPayLogisticsId?: string
}

export interface QueryLogisticsStatusResult {
  success: boolean
  /** 人類可讀的結果說明，給後台 widget 直接顯示 */
  message: string
  /** 只有 success 時才有意義：這次查到的狀態是不是比原本記錄的還新 */
  advanced?: boolean
}

const queryLogisticsStatusStep = createStep(
  "query-logistics-status",
  async (
    input: QueryLogisticsStatusInput,
    { container }
  ): Promise<StepResponse<QueryLogisticsStatusResult>> => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

    if (!input.merchantTradeNo && !input.allPayLogisticsId) {
      return new StepResponse({
        success: false,
        message: "缺少 MerchantTradeNo 或 AllPayLogisticsID，無法查詢。",
      })
    }

    const { config, missing } = await loadLogisticsConfig(container)

    if (missing.length) {
      return new StepResponse({
        success: false,
        message: `尚未設定綠界物流金鑰（缺少：${missing.join("、")}），無法查詢。`,
      })
    }

    const params = buildQueryParams(config, {
      merchantTradeNo: input.merchantTradeNo,
      allPayLogisticsId: input.allPayLogisticsId,
    })

    let queried: Awaited<ReturnType<typeof requestQueryLogisticsTradeInfo>>
    try {
      queried = await requestQueryLogisticsTradeInfo(config.environment, params, {
        hashKey: config.hashKey,
        hashIv: config.hashIv,
      })
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      logger.error(`[ecpay-logistics] 主動查詢物流狀態失敗：${detail}`)
      return new StepResponse({ success: false, message: `查詢失敗：${detail}` })
    }

    if (queried.checkMacValue !== "valid") {
      logger.error(
        `[ecpay-logistics] 主動查詢物流狀態的回應驗簽失敗（${queried.checkMacValue}），` +
          "不採信這筆資料，避免處理偽造/損毀的回應。"
      )
      return new StepResponse({
        success: false,
        message: "綠界回應的檢查碼驗證失敗，為安全起見不採用這筆查詢結果。",
      })
    }

    const fields = queried.fields
    const merchantTradeNo = fields.MerchantTradeNo || input.merchantTradeNo || ""
    const rtnCode = fields.LogisticsStatus

    if (!merchantTradeNo || !rtnCode) {
      return new StepResponse({
        success: false,
        message:
          "綠界查無這筆物流單的資料——可能是編號有誤，或這筆訂單從未真正建單成功。",
      })
    }

    const { result: recorded } = await recordEcpayLogisticsStatusWorkflow(
      container
    ).run({
      input: {
        merchantTradeNo,
        allPayLogisticsId: fields.AllPayLogisticsID || input.allPayLogisticsId,
        rtnCode,
        cvsPaymentNo: fields.CVSPaymentNo,
        cvsValidationNo: fields.CVSValidationNo,
        payload: fields,
        source: "query",
      },
    })

    return new StepResponse({
      success: true,
      message: recorded.advanced
        ? "查詢成功，狀態已更新。"
        : "查詢成功，狀態跟目前記錄相同，沒有變化。",
      advanced: recorded.advanced,
    })
  }
)

export const queryLogisticsStatusWorkflow = createWorkflow(
  "query-ecpay-logistics-status",
  (input: QueryLogisticsStatusInput) => {
    const result = queryLogisticsStatusStep(input)
    return new WorkflowResponse(result)
  }
)
