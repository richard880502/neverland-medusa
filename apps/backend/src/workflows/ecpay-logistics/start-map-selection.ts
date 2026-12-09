import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"

import { ECPAY_LOGISTICS } from "../../modules/ecpay-logistics"
import { loadLogisticsConfig } from "../../modules/ecpay-logistics/lib/config"
import {
  buildMapParams,
  mapEndpoint,
} from "../../modules/ecpay-logistics/lib/ecpay-logistics-api"
import type EcpayLogisticsModuleService from "../../modules/ecpay-logistics/service"

export interface StartMapSelectionInput {
  cartId: string
  logisticsSubType: string
  /** 0 = PC、1 = Mobile。依 User-Agent 判斷後傳入 */
  device?: 0 | 1
  /** 選店完成後導回的前台網址，呼叫端須先用 safeStorefrontReturnUrl 驗證 */
  returnUrl?: string
}

export interface StartMapSelectionResult {
  endpoint: string
  params: Record<string, string>
  nonce: string
  merchantTradeNo: string
  expiresAt: string
}

/**
 * 發一組一次性短碼並組出導轉電子地圖所需的參數。
 *
 * 短碼是這條流程的核心：ExtraData 只有 20 字元，放不下 27 字元的 cart id，
 * 所以帶出去的是短碼，回來時再查回 cart（見 modules/ecpay-logistics/lib/nonce.ts）。
 */
const startMapSelectionStep = createStep(
  "start-map-selection",
  async (input: StartMapSelectionInput, { container }) => {
    const { config, missing } = await loadLogisticsConfig(container)

    if (missing.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `綠界物流設定不完整，缺少：${missing.join(", ")}。請到後台「綠界物流」設定頁填寫（物流帳號與金流帳號不同）。`
      )
    }

    const service =
      container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

    const issued = await service.issueMapNonce({
      cartId: input.cartId,
      logisticsSubType: input.logisticsSubType,
      returnUrl: input.returnUrl,
    })

    const params = buildMapParams(
      {
        merchantId: config.merchantId,
        hashKey: config.hashKey,
        hashIv: config.hashIv,
        environment: config.environment,
        mapReplyUrl: config.mapReplyUrl,
      },
      {
        merchantTradeNo: issued.merchantTradeNo,
        logisticsSubType: input.logisticsSubType,
        extraData: issued.nonce,
        device: input.device,
      }
    )

    const result: StartMapSelectionResult = {
      endpoint: mapEndpoint(config.environment),
      params,
      nonce: issued.nonce,
      merchantTradeNo: issued.merchantTradeNo,
      expiresAt: issued.expiresAt.toISOString(),
    }

    return new StepResponse(result, issued.nonce)
  },
  async (nonce: string | undefined, { container }) => {
    if (!nonce) {
      return
    }

    // 參數組裝失敗時把短碼收回，避免資料表留下一堆永遠不會被使用的紀錄
    const service =
      container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)
    await service.deleteEcpayLogisticsMapNonces([nonce])
  }
)

export const startEcpayMapSelectionWorkflow = createWorkflow(
  "start-ecpay-map-selection",
  (input: StartMapSelectionInput) => {
    const result = startMapSelectionStep(input)
    return new WorkflowResponse(result)
  }
)
