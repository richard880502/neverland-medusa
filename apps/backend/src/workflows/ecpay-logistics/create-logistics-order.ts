import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { ECPAY_LOGISTICS } from "../../modules/ecpay-logistics"
import { loadLogisticsConfig } from "../../modules/ecpay-logistics/lib/config"
import type { C2cSubType } from "../../modules/ecpay-logistics/lib/constants"
import { LOGISTICS_TYPE_CVS } from "../../modules/ecpay-logistics/lib/constants"
import {
  buildCreateOrderParams,
  requestCreateLogisticsOrder,
} from "../../modules/ecpay-logistics/lib/ecpay-logistics-api"
import type { CheckMacValueVerification } from "../../modules/ecpay-logistics/lib/ecpay-logistics-api"
import { generateMerchantTradeNo } from "../../modules/ecpay-payment/lib/ecpay-aio"
import type EcpayLogisticsModuleService from "../../modules/ecpay-logistics/service"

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

/**
 * 呼叫綠界 /Express/Create 建立 C2C 物流訂單，並把結果存進資料庫。
 *
 * **這個 step 沒有補償**：物流單一旦在綠界那邊建立就是既成事實，要取消得另外
 * 呼叫 /Express/CancelC2COrder（需要 CVSPaymentNo + CVSValidationNo，尚未實作）。
 * 回滾成「沒有這張物流單」只會讓我們的資料與綠界不一致，反而更難處理。
 */
const createLogisticsOrderStep = createStep(
  "create-logistics-order",
  async (input: CreateEcpayLogisticsOrderInput, { container }) => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    const { config, missing } = await loadLogisticsConfig(container)

    if (missing.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `綠界物流設定不完整，缺少：${missing.join(", ")}`
      )
    }

    if (!config.notifyUrl) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "尚未設定物流狀態通知網址（ServerReplyURL），建單後將收不到任何貨態更新"
      )
    }

    // 沿用金流那支產號器：<=20 字元、英數、含隨機碼避免同毫秒撞號。
    // 前綴用 NLC 以便在綠界後台一眼分辨是物流單而不是金流單。
    const merchantTradeNo = generateMerchantTradeNo("NLC")

    const params = buildCreateOrderParams(
      {
        merchantId: config.merchantId,
        hashKey: config.hashKey,
        hashIv: config.hashIv,
        environment: config.environment,
        notifyUrl: config.notifyUrl,
        senderName: config.senderName,
        senderCellPhone: config.senderCellPhone,
        senderPhone: config.senderPhone,
      },
      {
        merchantTradeNo,
        logisticsSubType: input.logisticsSubType,
        goodsAmount: input.goodsAmount,
        goodsName: input.goodsName,
        isCollection: input.isCollection,
        collectionAmount: input.collectionAmount,
        receiverStoreId: input.receiverStoreId,
        receiverName: input.receiverName,
        receiverCellPhone: input.receiverCellPhone,
        receiverPhone: input.receiverPhone,
        receiverEmail: input.receiverEmail,
        tradeDesc: input.tradeDesc,
        remark: input.remark,
        returnStoreId: input.returnStoreId,
      }
    )

    const response = await requestCreateLogisticsOrder(
      config.environment,
      params,
      { hashKey: config.hashKey, hashIv: config.hashIv }
    )

    if (!response.success) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `綠界建單失敗：${response.errorMessage ?? response.raw}。` +
          "常見原因：綠界帳戶餘額不足、門市已關轉、或用了與申請類型不符的物流子類型。"
      )
    }

    const fields = response.fields

    if (response.checkMacValue !== "valid") {
      // 刻意不丟例外：物流單已經在綠界建立了，這裡放棄寫入只會讓我們永遠找不回
      // 這筆單。記成 error 讓人工檢查，資料照存。
      logger.error(
        `[ecpay-logistics] 建單回應的 CheckMacValue ${response.checkMacValue}，` +
          `資料仍會寫入以免遺失。MerchantTradeNo=${merchantTradeNo}｜` +
          `AllPayLogisticsID=${fields.AllPayLogisticsID ?? "-"}`
      )
    }

    const service =
      container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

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
      rawResponse: response.raw,
    })

    // 建單回應本身也是一次狀態變更，一併進 append-only 的紀錄表，
    // 之後看單一張物流單的狀態歷程時才不會缺第一筆。
    await service.appendStatusLog({
      merchantTradeNo,
      allPayLogisticsId: fields.AllPayLogisticsID,
      rtnCode: fields.RtnCode ?? "",
      rtnMsg: fields.RtnMsg,
      updateStatusDate: fields.UpdateStatusDate,
      source: "create",
      payload: fields,
    })

    logger.info(
      `[ecpay-logistics] 建單成功：${merchantTradeNo}｜` +
        `AllPayLogisticsID=${fields.AllPayLogisticsID ?? "-"}｜` +
        `寄貨編號=${fields.CVSPaymentNo ?? "-"}｜門市=${input.receiverStoreId}`
    )

    const result: CreateEcpayLogisticsOrderResult = {
      merchantTradeNo,
      allPayLogisticsId: fields.AllPayLogisticsID ?? "",
      cvsPaymentNo: fields.CVSPaymentNo ?? "",
      cvsValidationNo: fields.CVSValidationNo ?? "",
      rtnCode: fields.RtnCode ?? "",
      rtnMsg: fields.RtnMsg ?? "",
      checkMacValue: response.checkMacValue,
      recordId: record?.id as string | undefined,
    }

    return new StepResponse(result)
  }
)

export const createEcpayLogisticsOrderWorkflow = createWorkflow(
  "create-ecpay-logistics-order",
  (input: CreateEcpayLogisticsOrderInput) => {
    const result = createLogisticsOrderStep(input)
    return new WorkflowResponse(result)
  }
)
