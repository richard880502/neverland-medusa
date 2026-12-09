/**
 * 綠界 ECPay 全方位金流（AIO）的參數組裝與回呼解析。
 *
 * 綠界 AIO 不是「呼叫 API 拿 token」那種串接，而是**瀏覽器表單導轉**：
 * 我們產生一組帶檢查碼的參數 → 前台把它 render 成自動送出的表單 →
 * 瀏覽器被導到綠界付款頁 → 客人付款 → 綠界從**伺服器端**回呼我們的 ReturnURL。
 *
 * 因此這個檔案只負責「產生參數」和「解析回呼」，不發任何 HTTP 請求。
 */

import { randomInt } from "crypto"

import { calculateCheckMacValue, verifyCheckMacValue } from "./checkmacvalue"

export const ECPAY_AIO_ENDPOINTS = {
  stage: "https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5",
  production: "https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5",
} as const

export type EcpayEnvironment = keyof typeof ECPAY_AIO_ENDPOINTS

/**
 * 目前支援的付款方式。
 *
 * 綠界 AIO 還有 WebATM、TWQR… 等，但正式站實際在用的只有這四種，而每多開
 * 一種就多一組要驗證的回呼流程，所以刻意限制在白名單內。回呼解析端本來就
 * 比較寬鬆（CVS 的取號通知一直都認得，即使還沒開放結帳用），避免誤判成
 * 付款失敗。
 */
export type EcpayPaymentMethod = "Credit" | "ATM" | "CVS" | "BARCODE"

export interface EcpayPaymentMethodDefinition {
  value: EcpayPaymentMethod
  /** 給消費者看的名稱 */
  label: string
  description: string
  /**
   * true 代表非同步付款：送出訂單當下只會拿到虛擬帳號／條碼，
   * 真正付款可能是幾天後的事，訂單要等第二次回呼才成立。
   */
  async: boolean
}

export const ECPAY_PAYMENT_METHODS: readonly EcpayPaymentMethodDefinition[] = [
  {
    value: "Credit",
    label: "信用卡",
    description: "線上刷卡，付款完成後訂單立即成立。",
    async: false,
  },
  {
    value: "ATM",
    label: "ATM 虛擬帳號",
    description: "取得專屬虛擬帳號，可至 ATM 或網路銀行轉帳。",
    async: true,
  },
  {
    value: "CVS",
    label: "超商代碼",
    description: "取得繳費代碼，可至四大超商臨櫃繳費。",
    async: true,
  },
  {
    value: "BARCODE",
    label: "超商條碼",
    description: "取得繳費條碼，可至四大超商列印繳費。",
    async: true,
  },
] as const

/** 綠界規格：ATM 的 ExpireDate 單位是「天」，範圍 1-60，未帶預設 3 天 */
export const ECPAY_ATM_EXPIRE_DAYS = { min: 1, max: 60, default: 3 } as const
/**
 * 綠界規格：CVS（超商代碼）的 StoreExpireDate 單位是「分鐘」，範圍 1-43200，
 * 未帶預設 4320 分鐘（= 3 天）。
 *
 * ⚠️ 跟 BARCODE 同名的 `StoreExpireDate` 參數單位不一樣（BARCODE 是天）——
 * 兩者絕對不能共用同一組範圍常數/解析函式，見 resolveExpireDays 的呼叫端。
 */
export const ECPAY_CVS_EXPIRE_MINUTES = { min: 1, max: 43200, default: 4320 } as const
/** 綠界規格：BARCODE 的 StoreExpireDate 單位是「天」，範圍 1-30，未帶預設 7 天 */
export const ECPAY_BARCODE_EXPIRE_DAYS = { min: 1, max: 30, default: 7 } as const

/**
 * 把外部傳進來的字串轉成合法的付款方式。
 *
 * 大小寫不敏感（前台可能送 "atm"），但**不接受未知值**：靜默退回信用卡
 * 會讓「客人選了 ATM 卻被導去刷卡頁」變成無聲的錯誤。
 */
export function normalizePaymentMethod(
  value: unknown
): EcpayPaymentMethod | undefined {
  if (typeof value !== "string") {
    return undefined
  }

  const upper = value.trim().toUpperCase()
  const match = ECPAY_PAYMENT_METHODS.find(
    (method) => method.value.toUpperCase() === upper
  )

  return match?.value
}

/** 該付款方式是不是非同步（先取號、後繳費） */
export function isAsyncPaymentMethod(method: EcpayPaymentMethod): boolean {
  return ECPAY_PAYMENT_METHODS.find((m) => m.value === method)?.async ?? false
}

export interface EcpayOptions {
  merchantId: string
  hashKey: string
  hashIv: string
  environment: EcpayEnvironment
  /** 綠界伺服器端回呼（付款結果的權威來源），必須公開可連線 */
  returnUrl: string
  /** 付款完成後把消費者的瀏覽器導回這裡（純 UX，不可作為付款依據） */
  orderResultUrl?: string
  /** 消費者在付款頁點「返回商店」時導回的網址 */
  clientBackUrl?: string
  /**
   * ATM／條碼的**取號**通知網址（PaymentInfoURL）。
   * 沒設定就沿用 returnUrl —— 我們的回呼路由本來就會依 RtnCode 分流，
   * 同一個端點收兩種通知是安全的。
   */
  paymentInfoUrl?: string
  /** ATM 繳費期限（天）。未設定用綠界預設 3 天。 */
  atmExpireDays?: number
  /** 超商代碼（CVS）繳費期限（分鐘）。未設定用綠界預設 4320 分鐘（3 天）。 */
  cvsExpireMinutes?: number
  /** 超商條碼繳費期限（天）。未設定用綠界預設 7 天。 */
  barcodeExpireDays?: number
}

export interface BuildCheckoutParamsInput {
  /** 綠界訂單編號，≤20 字元、僅英數、永久唯一 */
  merchantTradeNo: string
  /** 金額，綠界只收整數新台幣 */
  totalAmount: number
  itemName: string
  tradeDesc: string
  /** 塞進 CustomField1，回呼時原樣帶回 —— 用來對回 Medusa 的付款 session */
  medusaSessionId: string
  /** 付款方式，未指定時維持既有行為（信用卡） */
  paymentMethod?: EcpayPaymentMethod
}

/**
 * 綠界只接受「英數字、最長 20 字元、永久唯一」的訂單編號，
 * 而 Medusa 的 payment session id（payses_01K…，27 字元、含底線）塞不進去。
 *
 * 解法：自己產生一組短編號給綠界，真正的 session id 放進 CustomField1
 * （上限 50 字元，回呼會原樣帶回），回呼時就能對回 Medusa。
 *
 * 格式：NL + base36 時間戳 + 隨機碼補滿 20 字元 → 例 NLM2X4K9P1A7B3C9QZ2K
 * 加隨機碼是因為「永久唯一」不是「時間窗內唯一」——同毫秒重試也不能撞號。
 *
 * 隨機碼用 crypto 且補滿長度：/store/ecpay/order-by-merchant-trade-no 與
 * 前台結帳完成頁把 MerchantTradeNo 當成「持有即可查看該筆訂單摘要」的憑證
 * （訪客沒有登入），所以它不能被猜到（時間戳幾乎公開，靠的是隨機碼）。
 */
const TRADE_NO_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"

export function generateMerchantTradeNo(prefix = "NL"): string {
  const timestamp = Date.now().toString(36).toUpperCase()
  const randomLength = Math.max(6, 20 - prefix.length - timestamp.length)
  let random = ""
  for (let i = 0; i < randomLength; i++) {
    random += TRADE_NO_ALPHABET[randomInt(TRADE_NO_ALPHABET.length)]
  }
  return `${prefix}${timestamp}${random}`.slice(0, 20)
}

/**
 * 綠界要求 `yyyy/MM/dd HH:mm:ss`（不是 ISO8601，也不是 Unix timestamp），
 * 且時間必須是 **UTC+8**。
 *
 * 原本這裡用 `getFullYear()`/`getHours()` 等本機時區方法。那在開發機
 * （台灣，UTC+8）上結果正確，但部署到 UTC 的容器就會整整少 8 小時 ——
 * Zeabur 的容器預設就是 UTC（實測 `TZ` 未設、`date` 顯示 UTC）。
 *
 * 改用固定位移換算，與伺服器時區無關，本機與雲端結果一致。
 */
export function formatTradeDate(date = new Date()): string {
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000)
  const pad = (n: number) => String(n).padStart(2, "0")

  return (
    `${shifted.getUTCFullYear()}/${pad(shifted.getUTCMonth() + 1)}/` +
    `${pad(shifted.getUTCDate())} ${pad(shifted.getUTCHours())}:` +
    `${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}`
  )
}

/**
 * ItemName 超過 400 字元會被綠界截斷，而截斷點若落在 UTF-8 多位元組字元中間
 * 會產生亂碼，導致綠界端算出的 CheckMacValue 與我們不一致 → 靜默掉單。
 * 官方建議控制在 200 字元內，這裡用 Array.from 依「字元」而非位元組截斷，
 * 確保不會把中文字切一半。
 */
export function truncateItemName(itemName: string, maxChars = 200): string {
  const chars = Array.from(itemName)
  if (chars.length <= maxChars) return itemName
  return chars.slice(0, maxChars - 1).join("") + "…"
}

/**
 * 把設定值限制在綠界允許的範圍內；非數字則退回預設值。
 *
 * 名稱雖然叫「Days」，但本質只是「限制在 min/max 內、非數字則回預設值」，
 * 跟單位無關——CVS 的分鐘制範圍（ECPAY_CVS_EXPIRE_MINUTES）也直接沿用
 * 這支函式，不需要另外寫一份。
 */
function resolveExpireDays(
  value: number | undefined,
  range: { min: number; max: number; default: number }
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return range.default
  }

  const rounded = Math.round(value)
  return Math.min(Math.max(rounded, range.min), range.max)
}

/**
 * 組出送往綠界付款頁的完整參數（含 CheckMacValue）。
 * 回傳值直接就是要 render 成 <form> hidden input 的內容。
 *
 * 各付款方式的差異（依綠界官方規格）：
 * - Credit：無專屬參數，可用 OrderResultURL 把消費者導回並帶結果
 * - ATM：必須帶 ExpireDate（繳費期限，單位「天」，1-60）
 * - CVS：必須帶 StoreExpireDate（繳費期限，單位「分鐘」，1-43200）
 *   ⚠️ 同名參數在超商條碼（BARCODE）是「天」，只有超商代碼是「分鐘」，不要混用
 * - BARCODE：必須帶 StoreExpireDate（繳費期限，單位「天」，1-30）
 * - ATM／CVS／BARCODE 都要帶 PaymentInfoURL 收**取號**通知，而且綠界明文
 *   「銀聯卡及非即時交易（ATM、CVS、BARCODE）不支援 OrderResultURL」，
 *   所以這三種方式改用 ClientRedirectURL 把消費者導回前台看繳費資訊。
 */
export function buildCheckoutParams(
  options: EcpayOptions,
  input: BuildCheckoutParamsInput
): Record<string, string> {
  const paymentMethod = input.paymentMethod ?? "Credit"

  const params: Record<string, string> = {
    MerchantID: options.merchantId,
    MerchantTradeNo: input.merchantTradeNo,
    MerchantTradeDate: formatTradeDate(),
    PaymentType: "aio",
    // 綠界的 TotalAmount 只接受整數新台幣，小數會被拒絕
    TotalAmount: String(Math.round(input.totalAmount)),
    TradeDesc: input.tradeDesc,
    ItemName: truncateItemName(input.itemName),
    ReturnURL: options.returnUrl,
    // 一次只開一種付款方式，不用 ALL：官方建議首次串接逐一開通，
    // 而且我們要依付款方式帶不同的專屬參數。
    ChoosePayment: paymentMethod,
    EncryptType: "1",
    // 對回 Medusa 付款 session 的關鍵（見 generateMerchantTradeNo 的說明）
    CustomField1: input.medusaSessionId,
  }

  if (paymentMethod === "ATM") {
    params.ExpireDate = String(
      resolveExpireDays(options.atmExpireDays, ECPAY_ATM_EXPIRE_DAYS)
    )
  }

  if (paymentMethod === "CVS") {
    params.StoreExpireDate = String(
      resolveExpireDays(options.cvsExpireMinutes, ECPAY_CVS_EXPIRE_MINUTES)
    )
  }

  if (paymentMethod === "BARCODE") {
    params.StoreExpireDate = String(
      resolveExpireDays(options.barcodeExpireDays, ECPAY_BARCODE_EXPIRE_DAYS)
    )
  }

  if (isAsyncPaymentMethod(paymentMethod)) {
    // 取號通知的收件網址。沒另外設定就用 ReturnURL —— 回呼路由會依 RtnCode 分流。
    params.PaymentInfoURL = options.paymentInfoUrl || options.returnUrl

    // 非即時交易不支援 OrderResultURL，改用 ClientRedirectURL：
    // 取號完成後把消費者導回前台，前台再去讀繳費資訊顯示給他看。
    if (options.orderResultUrl) {
      params.ClientRedirectURL = options.orderResultUrl
    }
  } else if (options.orderResultUrl) {
    params.OrderResultURL = options.orderResultUrl
  }

  if (options.clientBackUrl) {
    params.ClientBackURL = options.clientBackUrl
  }

  params.CheckMacValue = calculateCheckMacValue(params, options.hashKey, options.hashIv)

  return params
}

export interface EcpayCallbackPayload {
  MerchantID: string
  MerchantTradeNo: string
  /**
   * "1" 代表付款完成。注意是**字串**不是數字。
   * ATM／超商條碼的取號通知會帶 "2" 或 "10100073"，那不是付款完成，
   * 也不是失敗（見 ECPAY_PAYMENT_INFO_RTN_CODES）。
   */
  RtnCode: string
  RtnMsg: string
  TradeNo: string
  TradeAmt: string
  PaymentDate: string
  PaymentType: string
  CustomField1?: string
  CheckMacValue: string
  [key: string]: string | undefined
}

/**
 * 綠界的**取號**成功代碼。取號 ≠ 付款完成，客人此時還沒付錢。
 *
 * 依官方文件：ATM 取號成功是 `2`，超商代碼／條碼取號成功是 `10100073`。
 * （常見事故：把這兩個碼當成付款失敗而把訂單取消掉。）
 */
export const ECPAY_PAYMENT_INFO_RTN_CODES = ["2", "10100073"] as const

/**
 * 回呼的四種判定結果：
 * paid=付款完成、payment_info=取號成功（尚未付款）、failed=付款失敗、
 * invalid=驗簽沒過（不可信任的資料，絕不能拿來改任何狀態）。
 */
export type EcpayCallbackOutcome = "paid" | "payment_info" | "failed" | "invalid"

/** 取號通知帶回來的繳費資訊（依付款方式帶不同欄位） */
export interface EcpayPaymentInfo {
  /** 從 PaymentType 或帶回的欄位推斷出來的付款方式 */
  method: "ATM" | "CVS" | "BARCODE"
  /** ATM：繳費銀行代碼 */
  bankCode?: string
  /** ATM：繳費虛擬帳號 */
  vAccount?: string
  /** CVS：繳費代碼 */
  paymentNo?: string
  /** BARCODE：條碼三段 */
  barcode1?: string
  barcode2?: string
  barcode3?: string
  /** 繳費期限。ATM 是 yyyy/MM/dd，超商是 yyyy/MM/dd HH:mm:ss */
  expireDate?: string
  /** 綠界回傳的付款方式代碼，例 ATM_TAISHIN、BARCODE_BARCODE */
  paymentType?: string
}

export interface ParsedCallback {
  valid: boolean
  /** 只有「付款完成」才是 true。取號成功不算付款。 */
  paid: boolean
  outcome: EcpayCallbackOutcome
  merchantTradeNo: string
  medusaSessionId?: string
  amount: number
  rtnCode: string
  rtnMsg: string
  ecpayTradeNo?: string
  paymentType?: string
  /** outcome === "payment_info" 時才有 */
  paymentInfo?: EcpayPaymentInfo
  reason?: string
}

/**
 * 從回呼推斷這是哪一種付款方式的取號通知。
 *
 * 優先看 PaymentType（綠界回的是 `ATM_TAISHIN`、`BARCODE_BARCODE`、`CVS_CVS`
 * 這種「方式_通路」格式），推不出來時再用「帶了哪些欄位」判斷。
 */
function detectPaymentInfoMethod(
  payload: Record<string, string>
): EcpayPaymentInfo["method"] | undefined {
  const paymentType = (payload.PaymentType || "").toUpperCase()

  if (paymentType.startsWith("ATM")) return "ATM"
  if (paymentType.startsWith("BARCODE")) return "BARCODE"
  if (paymentType.startsWith("CVS")) return "CVS"

  if (payload.vAccount) return "ATM"
  if (payload.Barcode1 || payload.Barcode2 || payload.Barcode3) return "BARCODE"
  if (payload.PaymentNo) return "CVS"

  return undefined
}

/** 把取號通知的欄位挑出來（只取有值的，避免存一堆空字串進 session） */
function extractPaymentInfo(
  payload: Record<string, string>,
  method: EcpayPaymentInfo["method"]
): EcpayPaymentInfo {
  const pick = (value: string | undefined): string | undefined =>
    value && value.trim() !== "" ? value : undefined

  return {
    method,
    bankCode: pick(payload.BankCode),
    vAccount: pick(payload.vAccount),
    paymentNo: pick(payload.PaymentNo),
    barcode1: pick(payload.Barcode1),
    barcode2: pick(payload.Barcode2),
    barcode3: pick(payload.Barcode3),
    expireDate: pick(payload.ExpireDate),
    paymentType: pick(payload.PaymentType),
  }
}

/**
 * 驗證並解析綠界回呼。
 *
 * ReturnURL 是公開端點，任何人都能對它 POST 一組「付款成功」的假資料。
 * CheckMacValue 驗證是唯一的真偽判斷，**絕對不能略過**。
 *
 * ## 為什麼要分辨三種結果
 *
 * ATM／超商條碼是非同步付款，綠界會送**兩次**通知：
 *   1. 取號通知（RtnCode=2 或 10100073）—— 客人拿到虛擬帳號／條碼，但還沒付錢
 *   2. 付款完成通知（RtnCode=1）—— 客人真的去繳費了
 *
 * 只有第 2 次可以成立訂單。第 1 次若被當成失敗會誤取消訂單，
 * 被當成成功則是「還沒收到錢就出貨」，兩種都是事故。
 *
 * 信用卡不受影響：它只會有 RtnCode=1（成功）或其他碼（失敗），
 * 而且取號判定額外要求帶有取號欄位／ATM|CVS|BARCODE 的 PaymentType，
 * 信用卡回呼不可能滿足。
 */
export function parseCallback(
  payload: Record<string, string>,
  options: Pick<EcpayOptions, "hashKey" | "hashIv">
): ParsedCallback {
  const base = {
    merchantTradeNo: payload.MerchantTradeNo || "",
    medusaSessionId: payload.CustomField1 || undefined,
    amount: Number(payload.TradeAmt || 0),
    rtnCode: payload.RtnCode || "",
    rtnMsg: payload.RtnMsg || "",
    ecpayTradeNo: payload.TradeNo || undefined,
    paymentType: payload.PaymentType || undefined,
  }

  if (!verifyCheckMacValue(payload, options.hashKey, options.hashIv)) {
    return {
      ...base,
      valid: false,
      paid: false,
      outcome: "invalid",
      reason: "CheckMacValue 驗證失敗（可能是偽造的回呼）",
    }
  }

  // AIO 的 RtnCode 是字串（Form POST），"1" 代表付款完成
  if (payload.RtnCode === "1") {
    return { ...base, valid: true, paid: true, outcome: "paid" }
  }

  const isPaymentInfoCode = (
    ECPAY_PAYMENT_INFO_RTN_CODES as readonly string[]
  ).includes(payload.RtnCode)

  if (isPaymentInfoCode) {
    const method = detectPaymentInfoMethod(payload)

    // 認得出付款方式才當成取號成功。認不出來的話寧可走「失敗」分支：
    // 那條路只會標記 session 失敗，不會建立訂單，風險比誤判成取號低。
    if (method) {
      return {
        ...base,
        valid: true,
        paid: false,
        outcome: "payment_info",
        paymentInfo: extractPaymentInfo(payload, method),
      }
    }
  }

  return {
    ...base,
    valid: true,
    paid: false,
    outcome: "failed",
    reason: `付款未成功：${payload.RtnMsg || `RtnCode=${payload.RtnCode}`}`,
  }
}

/**
 * 綠界要求 ReturnURL 必須回應這個純文字，否則會每 5-15 分鐘重試（每日最多 4 次），
 * 造成重複處理。即使我們判定回呼無效也要回這個值讓綠界停止重試，
 * 只是不執行任何業務邏輯 —— 這是官方建議的做法。
 */
export const ECPAY_CALLBACK_ACK = "1|OK"
