/**
 * 訂單詳情頁「付款方式」用的純顯示邏輯，不 import 任何套件，
 * 管理儀表板與單元測試都可以直接重用。
 *
 * 背景：唯讀 widget order-ecpay-payment-method.tsx 只認得
 * data.ecpay_payment_type 的綠界線上付款，所以貨到付款
 * （pp_cod_cod）與銀行轉帳（pp_bank-transfer_bank-transfer）的訂單
 * 在側欄只剩標題、沒有任何內容。這個模組把標籤判斷搬過來，
 * 並補上貨到付款、銀行轉帳與還沒有付款結果的綠界付款的
 * 顯示規則，讓管理員在按「Cancel order」之前就知道
 * 這筆付款能不能自動退款、要不要先人工處理。
 */

export const COD_PROVIDER_ID = "pp_cod_cod"
export const BANK_TRANSFER_PROVIDER_ID = "pp_bank-transfer_bank-transfer"
export const ECPAY_PROVIDER_ID = "pp_ecpay_ecpay"
export const TEST_PROVIDER_ID = "pp_system_default"

export type RefundSupport = "auto" | "manual"

export interface PaymentDisplayInput {
  provider_id?: string | null
  data?: Record<string, unknown> | null
  captured_at?: string | Date | null
}

export interface PaymentDisplay {
  label: string
  // null 代表不顯示退款徽章（例如還沒有付款結果的綠界付款）
  refundSupport: RefundSupport | null
  note: string | null
}

function readEcpayPaymentType(data?: Record<string, unknown> | null): string {
  const raw = data?.ecpay_payment_type

  return typeof raw === "string" ? raw : ""
}

function describeEcpayPaymentType(paymentType: string): PaymentDisplay {
  if (paymentType.startsWith("Credit")) {
    return { label: "信用卡", refundSupport: "auto", note: null }
  }
  if (paymentType.startsWith("ATM")) {
    return { label: "ATM 虛擬帳號", refundSupport: "manual", note: null }
  }
  if (paymentType.startsWith("CVS")) {
    return { label: "超商代碼", refundSupport: "manual", note: null }
  }
  if (paymentType.startsWith("BARCODE")) {
    return { label: "超商條碼", refundSupport: "manual", note: null }
  }

  return { label: paymentType, refundSupport: "manual", note: null }
}

export function describePayment(payment: PaymentDisplayInput): PaymentDisplay {
  const ecpayPaymentType = readEcpayPaymentType(payment.data)

  if (ecpayPaymentType) {
    return describeEcpayPaymentType(ecpayPaymentType)
  }

  switch (payment.provider_id) {
    case COD_PROVIDER_ID:
      // 收款明細由 widget 自己顯示，這裡不附註解
      return { label: "貨到付款", refundSupport: "manual", note: null }
    case BANK_TRANSFER_PROVIDER_ID:
      return {
        label: "銀行轉帳",
        refundSupport: "manual",
        note: payment.captured_at ? "已確認收款" : "尚未確認收款",
      }
    case ECPAY_PROVIDER_ID:
      return {
        label: "綠界線上付款",
        refundSupport: null,
        note: "尚未收到付款結果",
      }
    case TEST_PROVIDER_ID:
      return { label: "測試付款", refundSupport: null, note: null }
    default:
      return {
        label: payment.provider_id || "未知",
        refundSupport: "manual",
        note: null,
      }
  }
}

export interface CollectionInfo {
  state: "none" | "pending" | "allocated"
  amount: number
  chargeFee: number | null
  allocateDate: string | null
  allocateAmount: number | null
}

export function formatTwd(amount: number): string {
  return `NT$${Math.round(amount).toLocaleString("en-US")}`
}

export function describeAllocation(info: CollectionInfo): string {
  if (info.state === "pending") {
    return "尚未撥款"
  }
  if (info.state === "allocated") {
    if (info.allocateAmount === null) {
      return `已於 ${info.allocateDate} 撥款`
    }

    return `已於 ${info.allocateDate} 撥款 ${formatTwd(info.allocateAmount)}`
  }

  // 貨到付款的訂單如果物流單沒有設定代收，是店長一定要發現的問題
  return "綠界物流單沒有設定代收"
}
