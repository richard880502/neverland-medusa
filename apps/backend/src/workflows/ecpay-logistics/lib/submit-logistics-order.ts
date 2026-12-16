/**
 * 向綠界建立一張 C2C 物流單並存進資料庫。
 *
 * 結果分三種，因為後續處理不同：created 已建好；rejected 綠界明確拒絕，重送
 * 也沒用；failed 沒有得到答覆（連不上、逾時、限速），綠界那邊可能有建也可能
 * 沒建。只有用同一個 merchantTradeNo 重送 failed 才是安全的。
 */

import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { ECPAY_LOGISTICS } from "../../../modules/ecpay-logistics"
import { loadLogisticsConfig } from "../../../modules/ecpay-logistics/lib/config"
import type { C2cSubType } from "../../../modules/ecpay-logistics/lib/constants"
import { LOGISTICS_TYPE_CVS } from "../../../modules/ecpay-logistics/lib/constants"
import {
  isDuplicateTradeNoMessage,
  type CreateFailureKind,
} from "../../../modules/ecpay-logistics/lib/create-retry"
import {
  buildCreateOrderParams,
  buildQueryParams,
  requestCreateLogisticsOrder,
  requestQueryLogisticsTradeInfo,
} from "../../../modules/ecpay-logistics/lib/ecpay-logistics-api"
import type { CheckMacValueVerification } from "../../../modules/ecpay-logistics/lib/ecpay-logistics-api"
import type EcpayLogisticsModuleService from "../../../modules/ecpay-logistics/service"
import { generateMerchantTradeNo } from "../../../modules/ecpay-payment/lib/ecpay-aio"

export interface CreateEcpayLogisticsOrderInput {
  cartId?: string
  orderId?: string
  logisticsSubType: C2cSubType
  goodsAmount: number
  goodsName?: string
  receiverName: string
  receiverCellPhone: string
  receiverPhone?: string
  receiverEmail?: string
  receiverStoreId: string
  receiverStoreName?: string
  isCollection?: boolean
  collectionAmount?: number
  tradeDesc?: string
  remark?: string
  returnStoreId?: string
  /** 重送時要傳同一個編號；不傳就產生新的 */
  merchantTradeNo?: string
}

export interface CreateEcpayLogisticsOrderResult {
  merchantTradeNo: string
  allPayLogisticsId: string
  cvsPaymentNo: string
  cvsValidationNo: string
  rtnCode: string
  rtnMsg: string
  checkMacValue: CheckMacValueVerification
  recordId?: string
}

export type SubmitLogisticsOrderOutcome =
  | { status: "created"; result: CreateEcpayLogisticsOrderResult }
  | { status: "rejected"; message: string }
  | { status: "failed"; kind: CreateFailureKind; message: string }

type LoadedConfig = Awaited<ReturnType<typeof loadLogisticsConfig>>["config"]

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const isErrorOfType = (error: unknown, type: string): boolean =>
  (error as { type?: string } | null)?.type === type

/** 沿用金流的產號器，前綴 NLC 讓人在綠界後台一眼看出是物流單 */
export const newLogisticsTradeNo = (): string => generateMerchantTradeNo("NLC")

export async function submitLogisticsOrder(
  container: MedusaContainer,
  input: CreateEcpayLogisticsOrderInput
): Promise<SubmitLogisticsOrderOutcome> {
  const { config, missing } = await loadLogisticsConfig(container)

  if (missing.length) {
    return {
      status: "rejected",
      message: `綠界物流設定不完整，缺少：${missing.join(", ")}`,
    }
  }

  if (!config.notifyUrl) {
    return {
      status: "rejected",
      message:
        "尚未設定物流狀態通知網址（ServerReplyURL），建單後將收不到任何貨態更新",
    }
  }

  const merchantTradeNo = input.merchantTradeNo ?? newLogisticsTradeNo()

  try {
    const params = buildCreateOrderParams(
      { ...config, notifyUrl: config.notifyUrl },
      { ...input, merchantTradeNo }
    )
    const response = await requestCreateLogisticsOrder(
      config.environment,
      params,
      { hashKey: config.hashKey, hashIv: config.hashIv }
    )

    if (response.success) {
      return {
        status: "created",
        result: await saveLogisticsOrder(container, input, merchantTradeNo, {
          fields: response.fields,
          raw: response.raw,
          checkMacValue: response.checkMacValue,
          source: "create",
        }),
      }
    }

    // 這個編號是我們自己發的，綠界說用過了，就是上一次其實有建成、只是沒收到回覆
    if (
      input.merchantTradeNo &&
      isDuplicateTradeNoMessage(response.errorMessage)
    ) {
      return {
        status: "created",
        result: await adoptExistingOrder(container, input, config, merchantTradeNo),
      }
    }

    return {
      status: "rejected",
      message: `綠界建單失敗：${response.errorMessage ?? response.raw}`,
    }
  } catch (error) {
    if (isErrorOfType(error, MedusaError.Types.INVALID_DATA)) {
      return { status: "rejected", message: messageOf(error) }
    }

    return {
      status: "failed",
      kind: isErrorOfType(error, MedusaError.Types.NOT_ALLOWED)
        ? "rate_limited"
        : "network",
      message: messageOf(error),
    }
  }
}

/** 上一次已經建成、但我們沒收到回覆的物流單：查回來存檔 */
async function adoptExistingOrder(
  container: MedusaContainer,
  input: CreateEcpayLogisticsOrderInput,
  config: LoadedConfig,
  merchantTradeNo: string
): Promise<CreateEcpayLogisticsOrderResult> {
  const { fields, raw, checkMacValue } = await requestQueryLogisticsTradeInfo(
    config.environment,
    buildQueryParams(config, { merchantTradeNo }),
    { hashKey: config.hashKey, hashIv: config.hashIv }
  )

  if (checkMacValue !== "valid" || !fields.AllPayLogisticsID) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "綠界說這張物流單已經建過，但查詢結果無法確認，稍後會再查一次"
    )
  }

  return saveLogisticsOrder(container, input, merchantTradeNo, {
    // 查詢回應的狀態欄位叫 LogisticsStatus，建單回應叫 RtnCode
    fields: { ...fields, RtnCode: fields.LogisticsStatus },
    raw,
    checkMacValue,
    source: "query",
  })
}

async function saveLogisticsOrder(
  container: MedusaContainer,
  input: CreateEcpayLogisticsOrderInput,
  merchantTradeNo: string,
  response: {
    fields: Record<string, string>
    raw: string
    checkMacValue: CheckMacValueVerification
    source: "create" | "query"
  }
): Promise<CreateEcpayLogisticsOrderResult> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const service =
    container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)
  const { fields, raw, checkMacValue, source } = response

  if (checkMacValue !== "valid") {
    // 刻意不丟例外：物流單已經在綠界建立了，放棄寫入只會讓我們找不回這筆單
    logger.error(
      `[ecpay-logistics] 建單回應的 CheckMacValue ${checkMacValue}，` +
        `資料仍會寫入以免遺失。MerchantTradeNo=${merchantTradeNo}｜` +
        `AllPayLogisticsID=${fields.AllPayLogisticsID ?? "-"}`
    )
  }

  const record = await service.recordCreatedOrder({
    merchantTradeNo,
    cartId: input.cartId,
    orderId: input.orderId,
    logisticsType: LOGISTICS_TYPE_CVS,
    logisticsSubType: input.logisticsSubType,
    receiverStoreId: input.receiverStoreId,
    receiverStoreName: input.receiverStoreName,
    goodsAmount: input.goodsAmount,
    allPayLogisticsId: fields.AllPayLogisticsID,
    cvsPaymentNo: fields.CVSPaymentNo,
    cvsValidationNo: fields.CVSValidationNo,
    rtnCode: fields.RtnCode,
    rtnMsg: fields.RtnMsg,
    updateStatusDate: fields.UpdateStatusDate,
    rawResponse: raw,
  })

  // 建單回應本身也是一次狀態變更，一併進 append-only 的紀錄表，
  // 之後看單一張物流單的狀態歷程時才不會缺第一筆。
  await service.appendStatusLog({
    merchantTradeNo,
    allPayLogisticsId: fields.AllPayLogisticsID,
    rtnCode: fields.RtnCode ?? "",
    rtnMsg: fields.RtnMsg,
    updateStatusDate: fields.UpdateStatusDate,
    source,
    payload: fields,
  })

  logger.info(
    `[ecpay-logistics] ${source === "query" ? "找回先前已建成的物流單" : "建單成功"}：` +
      `${merchantTradeNo}｜AllPayLogisticsID=${fields.AllPayLogisticsID ?? "-"}｜` +
      `寄貨編號=${fields.CVSPaymentNo ?? "-"}｜門市=${input.receiverStoreId}`
  )

  return {
    merchantTradeNo,
    allPayLogisticsId: fields.AllPayLogisticsID ?? "",
    cvsPaymentNo: fields.CVSPaymentNo ?? "",
    cvsValidationNo: fields.CVSValidationNo ?? "",
    rtnCode: fields.RtnCode ?? "",
    rtnMsg: fields.RtnMsg ?? "",
    checkMacValue,
    recordId: record?.id as string | undefined,
  }
}
