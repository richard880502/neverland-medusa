/**
 * 把「訂單物流上下文」轉成 createEcpayLogisticsOrderWorkflow 要的輸入，或是
 * 判斷這筆訂單不該（或還不能）自動建物流單的理由。
 *
 * 抽成純函式才能不用真的連資料庫、也不用跑一次 workflow 就測到「門市代碼
 * 格式怪異」「訂單金額超出上限」「缺收件人資訊」這些分支——呼叫端（
 * api/ecpay/callback/route.ts 的 maybeCreateEcpayLogisticsOrder）只負責
 * 呼叫這個函式跟真的觸發 workflow，不重複驗證邏輯。
 */

import { C2C_SUB_TYPES, GOODS_AMOUNT_MAX, GOODS_AMOUNT_MIN, type C2cSubType } from "./constants"
import type { StoreSelection } from "./callbacks"

export interface LogisticsOrderContext {
  storeSelection: StoreSelection | null
  /**
   * 訂單運送方式（出貨選項 metadata.ecpay_logistics_sub_type）的超商子類型：
   *   - string：客人選的是超商取貨，門市必須是同一種超商
   *   - null：客人選的是宅配等非超商方式——即使 metadata 殘留舊的選店資料
   *     （客人先選過門市、後來改宅配，cart.metadata.ecpay_cvs 不會被清掉），
   *     也不能建超商物流單
   *   - undefined：查不到運送方式，沿用只看選店資料的舊行為
   */
  shippingSubType?: string | null
  email: string | null
  total: number | null
  shippingAddress: {
    firstName: string | null
    lastName: string | null
    phone: string | null
  } | null
}

export interface ResolvedLogisticsOrderInput {
  logisticsSubType: C2cSubType
  goodsAmount: number
  goodsName: string
  receiverName: string
  receiverCellPhone: string
  receiverEmail?: string
  receiverStoreId: string
  receiverStoreName?: string
}

export type ResolveLogisticsOrderInputResult =
  /** 這不是超商取貨訂單（例如郵局宅配）——靜默略過，不是錯誤 */
  | { status: "not_applicable" }
  | { status: "invalid"; reason: string }
  | { status: "ok"; input: ResolvedLogisticsOrderInput }

/** 跟金流那邊 ItemName 用同一個慣例（見 ecpay-payment/service.ts），不必查訂單 items */
const GOODS_NAME = "Neverland 訂單"

export function resolveLogisticsOrderInput(
  context: LogisticsOrderContext
): ResolveLogisticsOrderInputResult {
  if (context.shippingSubType === null) {
    return { status: "not_applicable" }
  }

  if (!context.storeSelection) {
    if (typeof context.shippingSubType === "string") {
      return {
        status: "invalid",
        reason: `運送方式是超商取貨（${context.shippingSubType}），但訂單沒有選店資料`,
      }
    }
    return { status: "not_applicable" }
  }

  const rawSubType = context.storeSelection.logistics_sub_type

  if (
    typeof context.shippingSubType === "string" &&
    context.shippingSubType !== rawSubType
  ) {
    return {
      status: "invalid",
      reason:
        `所選門市的超商類型（${rawSubType}）與運送方式（${context.shippingSubType}）不一致`,
    }
  }

  if (!C2C_SUB_TYPES.includes(rawSubType as C2cSubType)) {
    return {
      status: "invalid",
      reason: `logistics_sub_type="${rawSubType}" 不是有效的 C2C 子類型`,
    }
  }

  // TWD 沒有小數位，訂單金額本來就是整數，這裡沿用 order.total 既有的假設。
  const goodsAmount = Math.round(context.total ?? 0)

  if (goodsAmount < GOODS_AMOUNT_MIN || goodsAmount > GOODS_AMOUNT_MAX) {
    return {
      status: "invalid",
      reason:
        `訂單金額 NT$${goodsAmount} 超出超商取貨上限` +
        `（${GOODS_AMOUNT_MIN}~${GOODS_AMOUNT_MAX}）`,
    }
  }

  const receiverName = [
    context.shippingAddress?.lastName,
    context.shippingAddress?.firstName,
  ]
    .filter(Boolean)
    .join("")
    .trim()
  const receiverCellPhone = context.shippingAddress?.phone

  if (!receiverName || !receiverCellPhone) {
    return { status: "invalid", reason: "缺少收件人姓名或電話" }
  }

  return {
    status: "ok",
    input: {
      logisticsSubType: rawSubType as C2cSubType,
      goodsAmount,
      goodsName: GOODS_NAME,
      receiverName,
      receiverCellPhone,
      receiverEmail: context.email ?? undefined,
      receiverStoreId: context.storeSelection.store_id,
      receiverStoreName: context.storeSelection.store_name,
    },
  }
}
