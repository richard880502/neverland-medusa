import { MedusaService } from "@medusajs/framework/utils"

import EcpayLogisticsAttempt from "./models/logistics-attempt"
import EcpayLogisticsMapNonce from "./models/map-nonce"
import EcpayLogisticsOrder from "./models/logistics-order"
import EcpayLogisticsStatusLog from "./models/logistics-status-log"
import type { MapNonceLike } from "./lib/nonce"
import {
  MAP_NONCE_TTL_MS,
  buildMapMerchantTradeNo,
  generateMapNonce,
  mapNonceExpiry,
} from "./lib/nonce"

export interface IssueMapNonceInput {
  cartId: string
  logisticsSubType: string
  /** 已驗證過的前台導回網址 */
  returnUrl?: string
  ttlMs?: number
  now?: Date
}

export interface IssuedMapNonce {
  nonce: string
  merchantTradeNo: string
  expiresAt: Date
}

export interface RecordCreatedOrderInput {
  merchantTradeNo: string
  cartId?: string | null
  orderId?: string | null
  logisticsType: string
  logisticsSubType: string
  receiverStoreId: string
  receiverStoreName?: string | null
  goodsAmount: number
  allPayLogisticsId?: string | null
  cvsPaymentNo?: string | null
  cvsValidationNo?: string | null
  rtnCode?: string | null
  rtnMsg?: string | null
  updateStatusDate?: string | null
  rawResponse?: string | null
}

export interface AppendStatusLogInput {
  merchantTradeNo: string
  allPayLogisticsId?: string | null
  rtnCode: string
  rtnMsg?: string | null
  updateStatusDate?: string | null
  source: "create" | "notify" | "query" | "cancel"
  payload?: Record<string, unknown> | null
}

/**
 * 綠界物流資料的讀寫服務。
 *
 * 這一層只做資料存取，所有業務判斷（短碼是否可用、狀態要不要推進、是不是
 * 重複通知）都放在 lib/ 的純函式與 workflows 裡 —— 純函式才測得動，
 * 而專案規範也要求業務邏輯放 workflows。
 *
 * 狀態紀錄表是 append-only，所以這裡只提供 appendStatusLog，
 * 刻意不包裝更新或刪除。
 */
class EcpayLogisticsModuleService extends MedusaService({
  EcpayLogisticsOrder,
  EcpayLogisticsStatusLog,
  EcpayLogisticsMapNonce,
  EcpayLogisticsAttempt,
}) {
  /** 發一組選店短碼（同時決定要送給綠界的 MerchantTradeNo） */
  async issueMapNonce(input: IssueMapNonceInput): Promise<IssuedMapNonce> {
    const now = input.now ?? new Date()
    const nonce = generateMapNonce()
    const merchantTradeNo = buildMapMerchantTradeNo(nonce)
    const expiresAt = mapNonceExpiry(now, input.ttlMs ?? MAP_NONCE_TTL_MS)

    await this.createEcpayLogisticsMapNonces([
      {
        nonce,
        cart_id: input.cartId,
        logistics_sub_type: input.logisticsSubType,
        merchant_trade_no: merchantTradeNo,
        return_url: input.returnUrl ?? null,
        expires_at: expiresAt,
        consumed_at: null,
      },
    ])

    return { nonce, merchantTradeNo, expiresAt }
  }

  async retrieveMapNonce(nonce: string): Promise<MapNonceLike | null> {
    const rows = (await this.listEcpayLogisticsMapNonces({
      nonce,
    })) as unknown as MapNonceLike[]

    return rows[0] ?? null
  }

  /** 標記短碼已使用。單次使用是這個機制的安全前提，不可省略 */
  async markMapNonceConsumed(nonce: string, now: Date = new Date()): Promise<void> {
    await this.updateEcpayLogisticsMapNonces({
      selector: { nonce },
      data: { consumed_at: now },
    })
  }

  async findOrderByTradeNo(
    merchantTradeNo: string
  ): Promise<Record<string, unknown> | null> {
    const rows = (await this.listEcpayLogisticsOrders({
      merchant_trade_no: merchantTradeNo,
    })) as unknown as Record<string, unknown>[]

    return rows[0] ?? null
  }

  async findOrderByAllPayLogisticsId(
    allPayLogisticsId: string
  ): Promise<Record<string, unknown> | null> {
    const rows = (await this.listEcpayLogisticsOrders({
      all_pay_logistics_id: allPayLogisticsId,
    })) as unknown as Record<string, unknown>[]

    return rows[0] ?? null
  }

  /** 建單成功後寫入物流單 */
  async recordCreatedOrder(
    input: RecordCreatedOrderInput
  ): Promise<Record<string, unknown>> {
    const created = await this.createEcpayLogisticsOrders([
      {
        merchant_trade_no: input.merchantTradeNo,
        cart_id: input.cartId ?? null,
        order_id: input.orderId ?? null,
        logistics_type: input.logisticsType,
        logistics_sub_type: input.logisticsSubType,
        receiver_store_id: input.receiverStoreId,
        receiver_store_name: input.receiverStoreName ?? null,
        goods_amount: input.goodsAmount,
        all_pay_logistics_id: input.allPayLogisticsId ?? null,
        cvs_payment_no: input.cvsPaymentNo ?? null,
        cvs_validation_no: input.cvsValidationNo ?? null,
        current_rtn_code: input.rtnCode ?? null,
        current_rtn_msg: input.rtnMsg ?? null,
        last_status_at: input.updateStatusDate ?? null,
        create_raw_response: input.rawResponse ?? null,
      },
    ])

    return (created as unknown as Record<string, unknown>[])[0]
  }

  /** 更新物流單上的「目前狀態」。要不要更新由 lib/status.ts 判斷 */
  async setCurrentStatus(
    id: string,
    values: {
      rtnCode: string
      rtnMsg?: string | null
      updateStatusDate?: string | null
      allPayLogisticsId?: string | null
      cvsPaymentNo?: string | null
      cvsValidationNo?: string | null
    }
  ): Promise<void> {
    const data: Record<string, unknown> = {
      current_rtn_code: values.rtnCode,
      current_rtn_msg: values.rtnMsg ?? null,
      last_status_at: values.updateStatusDate ?? null,
    }

    // 只在有值時覆寫，避免後續通知沒帶這些欄位時把既有的寄貨編號洗掉
    if (values.allPayLogisticsId) {
      data.all_pay_logistics_id = values.allPayLogisticsId
    }
    if (values.cvsPaymentNo) {
      data.cvs_payment_no = values.cvsPaymentNo
    }
    if (values.cvsValidationNo) {
      data.cvs_validation_no = values.cvsValidationNo
    }

    await this.updateEcpayLogisticsOrders({ selector: { id }, data })
  }

  /**
   * 寫入解讀後的語意狀態——要不要寫、寫什麼由
   * lib/status-semantics.ts 的 resolveLogisticsSemanticStage()／
   * isSemanticStageAdvance() 判斷，這裡只負責存。
   */
  async setSemanticStage(id: string, stage: string): Promise<void> {
    await this.updateEcpayLogisticsOrders({
      selector: { id },
      data: { semantic_stage: stage },
    })
  }

  /** 「已出貨」通知信只寄一次的去重記號，見 models/logistics-order.ts 的說明 */
  async markShippedEmailSent(id: string, at: Date): Promise<void> {
    await this.updateEcpayLogisticsOrders({
      selector: { id },
      data: { shipped_email_sent_at: at },
    })
  }

  /** 標記物流單已在綠界取消，見 models/logistics-order.ts 的 canceled_at */
  async markCanceled(id: string, at: Date): Promise<void> {
    await this.updateEcpayLogisticsOrders({
      selector: { id },
      data: { canceled_at: at },
    })
  }

  async listStatusLogs(
    merchantTradeNo: string
  ): Promise<Record<string, unknown>[]> {
    return (await this.listEcpayLogisticsStatusLogs({
      merchant_trade_no: merchantTradeNo,
    })) as unknown as Record<string, unknown>[]
  }

  /** append-only：只新增，永不修改既有紀錄 */
  async appendStatusLog(input: AppendStatusLogInput): Promise<void> {
    await this.createEcpayLogisticsStatusLogs([
      {
        merchant_trade_no: input.merchantTradeNo,
        all_pay_logistics_id: input.allPayLogisticsId ?? null,
        rtn_code: input.rtnCode,
        rtn_msg: input.rtnMsg ?? null,
        update_status_date: input.updateStatusDate ?? null,
        source: input.source,
        payload: input.payload ?? null,
      },
    ])
  }
}

export default EcpayLogisticsModuleService
