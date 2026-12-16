/**
 * 綠界物流 API 的參數組裝、回應解析與實際呼叫。
 *
 * 與金流最大的差別：金流 AIO 只是「產生表單參數讓瀏覽器導轉」，這個檔案除了
 * 電子地圖（同樣是瀏覽器導轉）之外，還要真的發**伺服器對伺服器**的 HTTP POST
 * 去建立物流訂單，並解析綠界特有的 pipe 分隔回應。
 *
 * 所有檢查碼一律走 calcLogisticsCmv / verifyLogisticsCmv（MD5），
 * 不要直接呼叫 ecpay-payment 的底層函式（預設是 SHA256）。
 */

import { MedusaError } from "@medusajs/framework/utils"

import { calcLogisticsCmv, verifyLogisticsCmv } from "./checkmacvalue"
import type { C2cSubType, EcpayLogisticsEnvironment } from "./constants"
import {
  C2C_SUB_TYPES,
  CANCEL_ORDER_TIMEOUT_MS,
  CANCELLABLE_SUB_TYPES,
  CREATE_ORDER_TIMEOUT_MS,
  ECPAY_LOGISTICS_BASE_URLS,
  ECPAY_LOGISTICS_PATHS,
  GOODS_AMOUNT_MAX,
  GOODS_AMOUNT_MIN,
  LOGISTICS_TYPE_CVS,
  MAP_SUPPORTED_SUB_TYPES,
  QUERY_ORDER_TIMEOUT_MS,
  SUB_TYPES_REQUIRING_GOODS_NAME,
  SUB_TYPES_REQUIRING_MATCHING_COLLECTION,
} from "./constants"
import { EXTRA_DATA_MAX_LENGTH, MERCHANT_TRADE_NO_MAX_LENGTH } from "./nonce"
import {
  RECEIVER_STORE_ID_MAX_LENGTH,
  isValidCellPhone,
  normalizeStoreId,
  sanitizeGoodsName,
  sanitizePersonName,
  sanitizePhone,
} from "./sanitize"

function invalid(message: string): never {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message)
}

/**
 * 綠界要求 `yyyy/MM/dd HH:mm:ss` 且必須是 **UTC+8**。
 *
 * 刻意不沿用金流的 formatTradeDate：那支用的是伺服器本機時區，部署在 UTC 的
 * 容器上（Zeabur 預設就是）會少 8 小時。這裡用固定位移換算，與伺服器時區無關。
 */
export function formatLogisticsTradeDate(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000)
  const pad = (n: number) => String(n).padStart(2, "0")

  return (
    `${shifted.getUTCFullYear()}/${pad(shifted.getUTCMonth() + 1)}/` +
    `${pad(shifted.getUTCDate())} ${pad(shifted.getUTCHours())}:` +
    `${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}`
  )
}

// ---------------------------------------------------------------------------
// 1. 電子地圖
// ---------------------------------------------------------------------------

export interface MapCredentials {
  merchantId: string
  hashKey: string
  hashIv: string
  environment: EcpayLogisticsEnvironment
  /** 選店結果的回傳網址，必須是公開 HTTPS（只吃 443 port） */
  mapReplyUrl: string
}

export interface BuildMapParamsInput {
  merchantTradeNo: string
  logisticsSubType: string
  /** 一次性短碼，會原值帶回（上限 20 字元） */
  extraData: string
  /** 0 = PC、1 = Mobile。全家已整合 PC/Mobile，此參數對全家不影響顯示 */
  device?: 0 | 1
  /** 是否代收貨款。線上先付款一律 N */
  isCollection?: boolean
}

export function mapEndpoint(environment: EcpayLogisticsEnvironment): string {
  return `${ECPAY_LOGISTICS_BASE_URLS[environment]}${ECPAY_LOGISTICS_PATHS.map}`
}

export function createEndpoint(environment: EcpayLogisticsEnvironment): string {
  return `${ECPAY_LOGISTICS_BASE_URLS[environment]}${ECPAY_LOGISTICS_PATHS.create}`
}

/** 組出導轉電子地圖所需的完整參數（含 CheckMacValue） */
export function buildMapParams(
  credentials: MapCredentials,
  input: BuildMapParamsInput
): Record<string, string> {
  if (!MAP_SUPPORTED_SUB_TYPES.includes(input.logisticsSubType)) {
    invalid(
      `電子地圖不支援的物流子類型：${input.logisticsSubType}（可用：${MAP_SUPPORTED_SUB_TYPES.join(", ")}）`
    )
  }

  if (input.merchantTradeNo.length > MERCHANT_TRADE_NO_MAX_LENGTH) {
    invalid(
      `MerchantTradeNo 超過 ${MERCHANT_TRADE_NO_MAX_LENGTH} 字元：${input.merchantTradeNo}`
    )
  }

  if (input.extraData.length > EXTRA_DATA_MAX_LENGTH) {
    invalid(
      `ExtraData 超過 ${EXTRA_DATA_MAX_LENGTH} 字元（這正是不能直接放 cart id 的原因）：${input.extraData}`
    )
  }

  if (!credentials.mapReplyUrl) {
    invalid("尚未設定選店結果回傳網址（ServerReplyURL）")
  }

  const params: Record<string, string> = {
    MerchantID: credentials.merchantId,
    MerchantTradeNo: input.merchantTradeNo,
    LogisticsType: LOGISTICS_TYPE_CVS,
    LogisticsSubType: input.logisticsSubType,
    IsCollection: input.isCollection ? "Y" : "N",
    ServerReplyURL: credentials.mapReplyUrl,
    ExtraData: input.extraData,
    Device: String(input.device ?? 0),
  }

  params.CheckMacValue = calcLogisticsCmv(
    params,
    credentials.hashKey,
    credentials.hashIv
  )

  return params
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

/** 產生 HTML 前必須逃脫：參數值有部分來自外部輸入，直接內插等於開 XSS */
export function escapeHtml(input: string): string {
  return input.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char])
}

/**
 * 產生自動送出的 POST 表單。
 *
 * 官方明文限制（8795.md）：
 *   - 不可用 iframe 內嵌，否則消費者無法順利選店
 *   - iOS 不可另開新視窗，必須同分頁導轉
 * 所以這個表單就是設計成「整頁取代」，呼叫端不要塞進 iframe 或 popup。
 */
export function buildAutoSubmitFormHtml(
  action: string,
  params: Record<string, string>,
  title = "前往綠界電子地圖"
): string {
  const inputs = Object.entries(params)
    .map(
      ([name, value]) =>
        `    <input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`
    )
    .join("\n")

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
</head>
<body>
  <p>正在前往綠界電子地圖，請稍候。若沒有自動跳轉，請按下方按鈕。</p>
  <form id="ecpay-logistics-form" method="post" action="${escapeHtml(action)}">
${inputs}
    <button type="submit">前往選擇門市</button>
  </form>
  <script>document.getElementById("ecpay-logistics-form").submit()</script>
</body>
</html>`
}

// ---------------------------------------------------------------------------
// 2. 建立物流訂單（C2C）
// ---------------------------------------------------------------------------

export interface CreateOrderCredentials {
  merchantId: string
  hashKey: string
  hashIv: string
  environment: EcpayLogisticsEnvironment
  /** 物流狀態通知網址，與選店的 ServerReplyURL 不同 */
  notifyUrl: string
  senderName: string
  senderCellPhone: string
  senderPhone?: string
}

export interface BuildCreateOrderInput {
  merchantTradeNo: string
  logisticsSubType: C2cSubType
  goodsAmount: number
  goodsName?: string
  isCollection?: boolean
  collectionAmount?: number
  receiverStoreId: string
  receiverName: string
  receiverCellPhone: string
  receiverPhone?: string
  receiverEmail?: string
  tradeDesc?: string
  remark?: string
  /** 退貨門市，官方註明僅 7-ELEVEN C2C 適用 */
  returnStoreId?: string
  tradeDate?: Date
}

/**
 * 組出 /Express/Create 的完整參數（含 CheckMacValue）。
 *
 * 這裡把 C2C 的特殊必填規則全部擋在送出之前，因為綠界的錯誤回應常常只有
 * 一句籠統的訊息，事後很難對回是哪個欄位不合規。
 */
export function buildCreateOrderParams(
  credentials: CreateOrderCredentials,
  input: BuildCreateOrderInput
): Record<string, string> {
  if (!C2C_SUB_TYPES.includes(input.logisticsSubType)) {
    invalid(
      `不是有效的 C2C 物流子類型：${input.logisticsSubType}（B2C 的子類型不可用 C2C 帳號建單）`
    )
  }

  if (!Number.isInteger(input.goodsAmount)) {
    invalid(`GoodsAmount 必須是整數，收到 ${input.goodsAmount}`)
  }

  if (
    input.goodsAmount < GOODS_AMOUNT_MIN ||
    input.goodsAmount > GOODS_AMOUNT_MAX
  ) {
    invalid(
      `GoodsAmount 必須在 ${GOODS_AMOUNT_MIN}~${GOODS_AMOUNT_MAX} 之間，收到 ${input.goodsAmount}`
    )
  }

  // C2C 的寄件人手機是必填（官方 8809.md）。FAMIC2C 留空時綠界會用後台設定的
  // 號碼，但其他超商不會，所以一律要求填寫，行為才一致。
  if (!isValidCellPhone(credentials.senderCellPhone)) {
    invalid("寄件人手機必須是 09 開頭的 10 碼數字（C2C 必填）")
  }

  if (!isValidCellPhone(input.receiverCellPhone)) {
    invalid("收件人手機必須是 09 開頭的 10 碼數字")
  }

  const senderName = sanitizePersonName(credentials.senderName)
  if (!senderName) {
    invalid(
      "缺少寄件人姓名。C2C 未取件退回時需出示身分證件領取，必須填真人姓名，不可填公司名稱"
    )
  }

  const receiverName = sanitizePersonName(input.receiverName)
  if (!receiverName) {
    invalid("缺少收件人姓名")
  }

  const storeId = normalizeStoreId(input.receiverStoreId)
  if (!storeId) {
    invalid("缺少收件門市代碼（ReceiverStoreID）")
  }

  // 電子地圖回傳的 CVSStoreID 宣告是 9 碼、建單的 ReceiverStoreID 宣告是 6 碼。
  // 兩者的實際關係未確認（見 sanitize.ts 的 TODO），所以超長時擋下來人工處理，
  // 不自作主張截斷 —— 截錯會把貨寄到別間門市。
  if (storeId.length > RECEIVER_STORE_ID_MAX_LENGTH) {
    invalid(
      `門市代碼 ${storeId} 超過 ${RECEIVER_STORE_ID_MAX_LENGTH} 碼。` +
        "綠界電子地圖回傳的 CVSStoreID 與建單的 ReceiverStoreID 長度定義不一致，" +
        "尚未向綠界確認是否可截取，請人工確認後再建單。"
    )
  }

  const goodsName = input.goodsName ? sanitizeGoodsName(input.goodsName) : ""
  if (SUB_TYPES_REQUIRING_GOODS_NAME.includes(input.logisticsSubType) && !goodsName) {
    invalid(`${input.logisticsSubType} 的 GoodsName 不可為空`)
  }

  const params: Record<string, string> = {
    MerchantID: credentials.merchantId,
    MerchantTradeNo: input.merchantTradeNo,
    MerchantTradeDate: formatLogisticsTradeDate(input.tradeDate),
    LogisticsType: LOGISTICS_TYPE_CVS,
    LogisticsSubType: input.logisticsSubType,
    GoodsAmount: String(input.goodsAmount),
    IsCollection: input.isCollection ? "Y" : "N",
    SenderName: senderName,
    SenderCellPhone: credentials.senderCellPhone,
    ReceiverName: receiverName,
    ReceiverCellPhone: input.receiverCellPhone,
    ServerReplyURL: credentials.notifyUrl,
    ReceiverStoreID: storeId,
  }

  if (goodsName) {
    params.GoodsName = goodsName
  }

  // UNIMARTC2C 的 CollectionAmount 必須等於 GoodsAmount（官方 8809.md），
  // 這條規則與有沒有代收無關，所以一律帶上等值金額；是否真的代收由
  // IsCollection 決定。
  const needsMatchingCollection = SUB_TYPES_REQUIRING_MATCHING_COLLECTION.includes(
    input.logisticsSubType
  )

  if (needsMatchingCollection) {
    if (
      input.collectionAmount !== undefined &&
      input.collectionAmount !== input.goodsAmount
    ) {
      invalid(
        `${input.logisticsSubType} 的 CollectionAmount 必須等於 GoodsAmount` +
          `（收到 ${input.collectionAmount} 與 ${input.goodsAmount}）`
      )
    }
    params.CollectionAmount = String(input.goodsAmount)
  } else if (input.isCollection) {
    params.CollectionAmount = String(input.collectionAmount ?? input.goodsAmount)
  }

  if (credentials.senderPhone) {
    params.SenderPhone = sanitizePhone(credentials.senderPhone)
  }
  if (input.receiverPhone) {
    params.ReceiverPhone = sanitizePhone(input.receiverPhone)
  }
  if (input.receiverEmail) {
    params.ReceiverEmail = input.receiverEmail
  }
  if (input.tradeDesc) {
    params.TradeDesc = input.tradeDesc
  }
  if (input.remark) {
    params.Remark = input.remark
  }

  // ReturnStoreID 只有 7-ELEVEN C2C 有效；其他超商即使帶了也會退回原寄件門市，
  // 帶上去只會讓參數與實際行為不符，所以直接忽略。
  if (input.returnStoreId && input.logisticsSubType === "UNIMARTC2C") {
    params.ReturnStoreID = normalizeStoreId(input.returnStoreId)
  }

  // ClientReplyURL 刻意不帶：官方註明幕後（伺服器對伺服器）建立訂單請勿填寫。

  params.CheckMacValue = calcLogisticsCmv(
    params,
    credentials.hashKey,
    credentials.hashIv
  )

  return params
}

export type CheckMacValueVerification = "valid" | "invalid" | "absent"

export interface CreateOrderResult {
  success: boolean
  fields: Record<string, string>
  /** 失敗時綠界給的訊息（回應是 `0|ErrorMessage`） */
  errorMessage?: string
  raw: string
}

/**
 * 解析建單回應。
 *
 * 綠界物流不回 JSON：
 *   成功 `1|MerchantID=XXX&MerchantTradeNo=XXX&RtnCode=...&CheckMacValue=XXX`
 *   失敗 `0|ErrorMessage`
 *
 * 只切第一個 `|`，因為成功回應的後半段本身可能含 `|`（例如備註欄位）。
 */
export function parseCreateOrderResponse(raw: string): CreateOrderResult {
  const text = String(raw ?? "").trim()
  const separator = text.indexOf("|")

  if (separator === -1) {
    return {
      success: false,
      fields: {},
      errorMessage: `無法解析的回應格式：${text}`,
      raw: text,
    }
  }

  const prefix = text.slice(0, separator)
  const body = text.slice(separator + 1)

  if (prefix !== "1") {
    return { success: false, fields: {}, errorMessage: body, raw: text }
  }

  const fields: Record<string, string> = {}
  for (const [key, value] of new URLSearchParams(body).entries()) {
    fields[key] = value
  }

  return { success: true, fields, raw: text }
}

/** 驗證建單回應的檢查碼；沒有帶檢查碼時回 absent 而不是失敗 */
export function verifyCreateOrderResponse(
  fields: Record<string, string>,
  hashKey: string,
  hashIv: string
): CheckMacValueVerification {
  if (!fields.CheckMacValue) {
    return "absent"
  }
  return verifyLogisticsCmv(fields, hashKey, hashIv) ? "valid" : "invalid"
}

export interface CreateOrderCallResult extends CreateOrderResult {
  checkMacValue: CheckMacValueVerification
  httpStatus: number
}

export interface CreateOrderCallOptions {
  timeoutMs?: number
  /** 測試用：注入假的 fetch，避免單元測試真的連外 */
  fetchImpl?: typeof fetch
}

/**
 * 實際呼叫 /Express/Create。
 *
 * 這是整個物流串接唯一主動發出的 HTTP 請求（金流那邊全都是表單導轉），
 * 所以逾時、限速、非 200 的處理都得在這裡自己做。
 */
export async function requestCreateLogisticsOrder(
  environment: EcpayLogisticsEnvironment,
  params: Record<string, string>,
  credentials: Pick<CreateOrderCredentials, "hashKey" | "hashIv">,
  options: CreateOrderCallOptions = {}
): Promise<CreateOrderCallResult> {
  const doFetch = options.fetchImpl ?? fetch
  const url = createEndpoint(environment)

  let response: Response
  try {
    response = await doFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(options.timeoutMs ?? CREATE_ORDER_TIMEOUT_MS),
    })
  } catch (error) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `呼叫綠界建單 API 失敗（${url}）：${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  // 官方 7400.md：呼叫過快會收到 403，必須降低速度並等候 30 分鐘後再試。
  // 這種情況重試只會延長封鎖時間，所以直接丟出可讀的錯誤讓人處理。
  if (response.status === 403) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "綠界物流 API 回應 403，通常代表呼叫頻率過高被限速。需降低呼叫速度並等候 30 分鐘後再試。"
    )
  }

  const raw = await response.text()

  // 綠界有些明確的拒絕（`0|原因`）會用 HTTP 500 回，那是答覆，不是故障
  if (!response.ok && !raw.startsWith("0|")) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `綠界建單 API 回應 HTTP ${response.status}：${raw.slice(0, 200)}`
    )
  }

  const parsed = parseCreateOrderResponse(raw)

  return {
    ...parsed,
    httpStatus: response.status,
    checkMacValue: parsed.success
      ? verifyCreateOrderResponse(parsed.fields, credentials.hashKey, credentials.hashIv)
      : "absent",
  }
}

// ---------------------------------------------------------------------------
// 3. 主動查詢物流訂單狀態
// ---------------------------------------------------------------------------

/**
 * 2026-09-22 新增。在這之前，物流單的狀態完全依賴綠界被動送來的通知
 * （notify），一旦漏收（網路問題，或超過官方三天的重試視窗後綠界不會
 * 再送），這張物流單的狀態就會永遠卡住，沒有任何補救方式——這支查詢 API
 * 就是官方文件建議的補救手段。
 *
 * 端點版本直接向官方即時文件（https://developers.ecpay.com.tw/7418.md）
 * 查證是 V5，不是 PHP SDK 範例檔（Domestic/QueryLogisticsTradeInfo.php）
 * 裡寫的 V2——SDK 範例已過期，不能直接照抄。
 */
export interface QueryOrderCredentials {
  merchantId: string
  hashKey: string
  hashIv: string
  environment: EcpayLogisticsEnvironment
}

export interface BuildQueryParamsInput {
  /** AllPayLogisticsID 與 MerchantTradeNo 二擇一，官方文件明文規定 */
  allPayLogisticsId?: string
  merchantTradeNo?: string
  /** 測試用：固定時間戳記，不傳就用 Date.now() */
  now?: Date
}

export function queryEndpoint(environment: EcpayLogisticsEnvironment): string {
  return `${ECPAY_LOGISTICS_BASE_URLS[environment]}${ECPAY_LOGISTICS_PATHS.query}`
}

/**
 * 組出 /Helper/QueryLogisticsTradeInfo/V5 的完整參數（含 CheckMacValue）。
 *
 * TimeStamp 官方規定「3 分鐘內有效」，所以這裡每次呼叫都用當下時間現算，
 * 呼叫端不可以快取/重用這組參數。
 *
 * 2026-09-22 實測踩到的坑：官方文件寫「AllPayLogisticsID 與
 * MerchantTradeNo 二擇一」，一開始沒當一回事，兩個都有值時兩個都送——
 * 直接對綠界測試站真的打過，回應**完全沒有 CheckMacValue 欄位**（連錯誤
 * 訊息都不像，就是缺了這個欄位),導致 `verifyCreateOrderResponse()` 判定
 * 成 "absent"。只送其中一個（AllPayLogisticsID)就拿到正常、含正確
 * CheckMacValue 的完整回應。所以這裡**強制只送一個**，不是「兩個都給就
 * 兩個都送」——官方講「擇一」是真的要求擇一，不是隨便寫寫。
 */
export function buildQueryParams(
  credentials: QueryOrderCredentials,
  input: BuildQueryParamsInput
): Record<string, string> {
  if (!input.allPayLogisticsId && !input.merchantTradeNo) {
    invalid("AllPayLogisticsID 與 MerchantTradeNo 必須擇一填寫")
  }

  const params: Record<string, string> = {
    MerchantID: credentials.merchantId,
    TimeStamp: String(Math.floor((input.now ?? new Date()).getTime() / 1000)),
  }

  // 優先用 AllPayLogisticsID——它是綠界內部唯一鍵，MerchantTradeNo
  // 理論上也該唯一，但 AllPayLogisticsID 是綠界自己配發的，更沒有疑慮。
  if (input.allPayLogisticsId) {
    params.AllPayLogisticsID = input.allPayLogisticsId
  } else if (input.merchantTradeNo) {
    params.MerchantTradeNo = input.merchantTradeNo
  }

  params.CheckMacValue = calcLogisticsCmv(
    params,
    credentials.hashKey,
    credentials.hashIv
  )

  return params
}

export interface QueryOrderResult {
  fields: Record<string, string>
  raw: string
}

/**
 * 解析查詢回應。
 *
 * 跟建單回應不一樣：官方文件寫「以「參數=值」表示，參數與參數之間以&隔開」，
 * 沒有 create 回應那個 "1|"/"0|" 前綴，整段就是一般的 URL-encoded 字串，
 * 直接用 URLSearchParams 解析即可。
 */
export function parseQueryLogisticsResponse(raw: string): QueryOrderResult {
  const text = String(raw ?? "").trim()

  const fields: Record<string, string> = {}
  for (const [key, value] of new URLSearchParams(text).entries()) {
    fields[key] = value
  }

  return { fields, raw: text }
}

export interface QueryOrderCallResult extends QueryOrderResult {
  checkMacValue: CheckMacValueVerification
  httpStatus: number
}

export interface QueryOrderCallOptions {
  timeoutMs?: number
  /** 測試用：注入假的 fetch，避免單元測試真的連外 */
  fetchImpl?: typeof fetch
}

/** 實際呼叫 /Helper/QueryLogisticsTradeInfo/V5 */
export async function requestQueryLogisticsTradeInfo(
  environment: EcpayLogisticsEnvironment,
  params: Record<string, string>,
  credentials: Pick<QueryOrderCredentials, "hashKey" | "hashIv">,
  options: QueryOrderCallOptions = {}
): Promise<QueryOrderCallResult> {
  const doFetch = options.fetchImpl ?? fetch
  const url = queryEndpoint(environment)

  let response: Response
  try {
    response = await doFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(options.timeoutMs ?? QUERY_ORDER_TIMEOUT_MS),
    })
  } catch (error) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `呼叫綠界查詢物流狀態 API 失敗（${url}）：${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  // 官方 7400.md：呼叫過快會收到 403，通用限速規則，跟建單共用同一套處理。
  if (response.status === 403) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "綠界物流 API 回應 403，通常代表呼叫頻率過高被限速。需降低呼叫速度並等候 30 分鐘後再試。"
    )
  }

  const raw = await response.text()

  if (!response.ok) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `綠界查詢物流狀態 API 回應 HTTP ${response.status}：${raw.slice(0, 200)}`
    )
  }

  const parsed = parseQueryLogisticsResponse(raw)

  return {
    ...parsed,
    httpStatus: response.status,
    checkMacValue: verifyCreateOrderResponse(
      parsed.fields,
      credentials.hashKey,
      credentials.hashIv
    ),
  }
}

// ---------------------------------------------------------------------------
// 4. 取消 C2C 物流訂單（只有 7-ELEVEN）
// ---------------------------------------------------------------------------

/**
 * 2026-12-11 新增。在這之前沒有任何取消物流單的方式：後台把訂單取消了，
 * 綠界那邊的物流單仍然是「訂單處理中」，只能到綠界廠商後台手動取消。
 *
 * 規格直接向官方即時文件（https://developers.ecpay.com.tw/7412.md）查證：
 *   - 只有 7-ELEVEN C2C 有這支 API，全家／萊爾富／OK 沒有
 *   - 參數 MerchantID、AllPayLogisticsID、CVSPaymentNo、CVSValidationNo
 *     全部必填，再加 MD5 CheckMacValue（PlatformID 一般廠商不帶）
 *   - 回應是純文字，`1|OK` 才是成功，其他任何內容（或沒有回應）都是失敗
 *   - 頁面沒有列出哪些貨態可以取消，所以「已寄件後能不能取消」交給綠界判斷，
 *     我們只擋掉自己已經確定不該取消的情況（見 lib/cancel.ts）
 */
export interface CancelOrderCredentials {
  merchantId: string
  hashKey: string
  hashIv: string
  environment: EcpayLogisticsEnvironment
}

export interface BuildCancelOrderInput {
  logisticsSubType: string
  allPayLogisticsId: string
  cvsPaymentNo: string
  cvsValidationNo: string
}

export function cancelEndpoint(environment: EcpayLogisticsEnvironment): string {
  return `${ECPAY_LOGISTICS_BASE_URLS[environment]}${ECPAY_LOGISTICS_PATHS.cancelC2c}`
}

/** 組出 /Express/CancelC2COrder 的完整參數（含 CheckMacValue） */
export function buildCancelOrderParams(
  credentials: CancelOrderCredentials,
  input: BuildCancelOrderInput
): Record<string, string> {
  if (!CANCELLABLE_SUB_TYPES.includes(input.logisticsSubType)) {
    invalid(
      `${input.logisticsSubType} 沒有取消 API（綠界只提供 7-ELEVEN C2C 的 CancelC2COrder），` +
        "請到綠界廠商後台處理。"
    )
  }

  const required: Array<[string, string]> = [
    ["AllPayLogisticsID", input.allPayLogisticsId],
    ["CVSPaymentNo", input.cvsPaymentNo],
    ["CVSValidationNo", input.cvsValidationNo],
  ]

  for (const [name, value] of required) {
    if (!value) {
      invalid(`取消物流單缺少 ${name}`)
    }
  }

  const params: Record<string, string> = {
    MerchantID: credentials.merchantId,
    AllPayLogisticsID: input.allPayLogisticsId,
    CVSPaymentNo: input.cvsPaymentNo,
    CVSValidationNo: input.cvsValidationNo,
  }

  params.CheckMacValue = calcLogisticsCmv(
    params,
    credentials.hashKey,
    credentials.hashIv
  )

  return params
}

export interface CancelOrderResult {
  success: boolean
  /** 失敗時給人看的訊息（綠界的原始錯誤文字） */
  errorMessage?: string
  raw: string
}

/**
 * 解析取消回應。
 *
 * 官方範例把回應寫成 `<xmp>1|OK</xmp>`，那是文件排版用的標籤，但為了保險
 * 還是先把 xmp 標籤拿掉再判斷。失敗時綠界沿用建單的 `0|ErrorMessage` 格式，
 * 有前綴就去掉，沒有就整段當訊息。
 */
export function parseCancelOrderResponse(raw: string): CancelOrderResult {
  const text = String(raw ?? "")
    .replace(/<\/?xmp>/gi, "")
    .trim()

  if (text === "1|OK") {
    return { success: true, raw: text }
  }

  if (!text) {
    return { success: false, errorMessage: "綠界沒有回應任何內容", raw: text }
  }

  const separator = text.indexOf("|")
  const message =
    separator !== -1 && text.slice(0, separator) !== "1"
      ? text.slice(separator + 1)
      : text

  return { success: false, errorMessage: message.slice(0, 300), raw: text }
}

export interface CancelOrderCallResult extends CancelOrderResult {
  httpStatus: number
}

export interface CancelOrderCallOptions {
  timeoutMs?: number
  /** 測試用：注入假的 fetch，避免單元測試真的連外 */
  fetchImpl?: typeof fetch
}

/** 實際呼叫 /Express/CancelC2COrder */
export async function requestCancelLogisticsOrder(
  environment: EcpayLogisticsEnvironment,
  params: Record<string, string>,
  options: CancelOrderCallOptions = {}
): Promise<CancelOrderCallResult> {
  const doFetch = options.fetchImpl ?? fetch
  const url = cancelEndpoint(environment)

  let response: Response
  try {
    response = await doFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(options.timeoutMs ?? CANCEL_ORDER_TIMEOUT_MS),
    })
  } catch (error) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `呼叫綠界取消物流單 API 失敗（${url}）：${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  // 官方 7400.md：呼叫過快會收到 403，通用限速規則，跟建單共用同一套處理。
  if (response.status === 403) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "綠界物流 API 回應 403，通常代表呼叫頻率過高被限速。需降低呼叫速度並等候 30 分鐘後再試。"
    )
  }

  const raw = await response.text()

  if (!response.ok) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `綠界取消物流單 API 回應 HTTP ${response.status}：${raw.slice(0, 200)}`
    )
  }

  return { ...parseCancelOrderResponse(raw), httpStatus: response.status }
}
