/**
 * Payment session `data` 的形狀與寫入規則。
 *
 * 抽出來的原因：綠界的取號／付款通知都會重送（每 5-15 分鐘、每日最多 4 次），
 * 「重複收到同一筆通知時該怎麼辦」是這整條流程最容易出事的地方，
 * 而它是純資料判斷 —— 放在這裡就能單獨測，不必真的跑一次 workflow。
 */

import type { EcpayPaymentInfo } from "./ecpay-aio"

/** 存進 session data 的繳費資訊（key 用 snake_case，與 Medusa 的 data 慣例一致） */
export interface StoredEcpayPaymentInfo {
  method: string
  bank_code?: string
  v_account?: string
  payment_no?: string
  barcode_1?: string
  barcode_2?: string
  barcode_3?: string
  expire_date?: string
  payment_type?: string
}

export interface PaymentInfoRecordInput {
  merchantTradeNo: string
  ecpayTradeNo?: string
  rtnCode: string
  rtnMsg: string
  paymentInfo: EcpayPaymentInfo
  /** 取號時間。由呼叫端傳入而不是在這裡取現在時間，才能寫出可重現的測試。 */
  recordedAt: string
}

export interface PaymentInfoDecision {
  apply: boolean
  reason?: string
}

/**
 * 判斷這筆取號通知該不該寫進 session。
 *
 * 唯一不寫的情況：session 已經是付款完成狀態。這是防「通知亂序」——
 * 取號通知因重送而延遲、在付款完成通知之後才抵達時，若照寫就會把
 * 已付款的 session 蓋回未付款的樣子，訂單狀態跟著錯。
 *
 * 其餘情況一律寫入：重複寫入同一筆結果不會有任何副作用（見
 * buildPaymentInfoSessionData 的說明），比起「試圖判斷是不是重送」單純且安全。
 */
export function decidePaymentInfoWrite(
  existingData: Record<string, unknown> | undefined | null
): PaymentInfoDecision {
  if (existingData?.paid === true) {
    return {
      apply: false,
      reason: "session 已是付款完成狀態，忽略較晚抵達的取號通知",
    }
  }

  return { apply: true }
}

/**
 * 把取號結果合併進既有的 session data。
 *
 * 冪等性來自「這是一個純粹的覆寫」：同一筆取號結果算出來的物件永遠相同，
 * 寫第二次不會產生任何差異，也不會累積出重複資料。
 *
 * 刻意**不**設定 `paid` / `failed`：取號不是付款，session 必須維持 pending，
 * 否則 Medusa 會在客人還沒付錢時就把購物車轉成訂單。
 */
export function buildPaymentInfoSessionData(
  existingData: Record<string, unknown> | undefined | null,
  input: PaymentInfoRecordInput
): Record<string, unknown> {
  const info = input.paymentInfo

  const stored: StoredEcpayPaymentInfo = {
    method: info.method,
    bank_code: info.bankCode,
    v_account: info.vAccount,
    payment_no: info.paymentNo,
    barcode_1: info.barcode1,
    barcode_2: info.barcode2,
    barcode_3: info.barcode3,
    expire_date: info.expireDate,
    payment_type: info.paymentType,
  }

  return {
    ...(existingData ?? {}),
    ecpay_payment_info: stored,
    ecpay_payment_info_at: input.recordedAt,
    ecpay_trade_no: input.ecpayTradeNo,
    ecpay_merchant_trade_no: input.merchantTradeNo,
    ecpay_rtn_code: input.rtnCode,
    ecpay_rtn_msg: input.rtnMsg,
  }
}

export type ResolvedPaymentSessionStatus =
  | "authorized"
  | "pending_authorization"
  | "pending"

/**
 * 決定 authorizePayment() 該回報的狀態，抽成純函式才能不用真的建構整個
 * provider 類別（container/options）就測到——跟這個檔案其他函式同一個理由。
 *
 * - `paid === true`：回呼已經確認真的收到錢。
 * - 有 `ecpay_payment_info` 但還沒 `paid`：ATM／CVS／BARCODE 已經取號，
 *   客人還沒繳費——Medusa 核心視為「可處理」，讓訂單提早建立並標示待付款
 *   （見 service.ts 的 authorizePayment() 說明）。
 * - 其餘（純信用卡、或任何方式都還沒收到任何回呼）：維持原本的 `pending`。
 */
export function resolvePaymentSessionStatus(
  data: Record<string, unknown> | undefined | null
): ResolvedPaymentSessionStatus {
  if (data?.paid === true) {
    return "authorized"
  }

  if (data?.ecpay_payment_info) {
    return "pending_authorization"
  }

  return "pending"
}
