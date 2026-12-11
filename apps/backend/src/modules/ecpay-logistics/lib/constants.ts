/**
 * 綠界物流 API 的固定值。
 *
 * 注意這裡的網域、測試帳號與金流**完全不同**，不可沿用 ecpay-payment 的設定：
 * 物流 C2C 測試帳號是 2000933 / XBERn1YOvpM9nfZc / h1ONHk4P4yqbl5LK，
 * 金流是 3002607 / pwFHCqoQZGmho4w6 / EkRm7iFT261dpevs。
 */

export const ECPAY_LOGISTICS_BASE_URLS = {
  stage: "https://logistics-stage.ecpay.com.tw",
  production: "https://logistics.ecpay.com.tw",
} as const

export type EcpayLogisticsEnvironment = keyof typeof ECPAY_LOGISTICS_BASE_URLS

export const ECPAY_LOGISTICS_PATHS = {
  /** 電子地圖（消費者瀏覽器 POST 導轉，回應是整頁 HTML） */
  map: "/Express/map",
  /** 建立物流訂單（伺服器對伺服器 POST，回應是 pipe 分隔字串） */
  create: "/Express/Create",
  /**
   * 主動查詢物流訂單狀態（伺服器對伺服器 POST，回應是 URL-encoded 字串,
   * 不像 create 有 "1|"/"0|" 前綴）。2026-09-22 補上——之前完全依賴綠界
   * 被動送來的狀態通知（notify），一旦漏收（網路問題、或超過官方三天的
   * 重試視窗)，物流單狀態就會卡住，沒有任何方式可以重新確認。直接向官方
   * 即時文件（https://developers.ecpay.com.tw/7418.md）查證過版本是 V5,
   * 不是 SDK 範例檔裡寫的 V2（SDK 範例已過期)。
   */
  query: "/Helper/QueryLogisticsTradeInfo/V5",
  /**
   * 取消 C2C 物流訂單（伺服器對伺服器 POST，成功回應是純文字 `1|OK`）。
   * 官方只有 7-ELEVEN C2C 有這支 API（https://developers.ecpay.com.tw/7412.md），
   * 全家／萊爾富／OK 都沒有。2026-12-11 補上。
   */
  cancelC2c: "/Express/CancelC2COrder",
} as const

/** 固定值：超商取貨。將來若做宅配才會有 HOME */
export const LOGISTICS_TYPE_CVS = "CVS"

/**
 * C2C（店到店／交貨便）的物流子類型。
 * B2C 的 FAMI / UNIMART / UNIMARTFREEZE / HILIFE 不可混用 —— 帳號類型不同，
 * 用 C2C 帳號帶 B2C 子類型會收到「找不到加密金鑰」。
 */
export const C2C_SUB_TYPES = [
  "FAMIC2C",
  "UNIMARTC2C",
  "HILIFEC2C",
  "OKMARTC2C",
] as const

export type C2cSubType = (typeof C2C_SUB_TYPES)[number]

/**
 * 電子地圖支援的 C2C 子類型。
 * 官方 8809.md（建單）列出 OKMARTC2C，但 8795.md（電子地圖）沒有列，
 * 待向綠界確認電子地圖是否支援 OK 超商。目前只開 7-11 與全家，不受影響。
 */
export const MAP_SUPPORTED_SUB_TYPES: readonly string[] = [
  "UNIMARTC2C",
  "FAMIC2C",
  "HILIFEC2C",
]

/** 這些子類型建單時 GoodsName 不可為空（官方 8809.md） */
export const SUB_TYPES_REQUIRING_GOODS_NAME: readonly string[] = [
  "UNIMARTC2C",
  "HILIFEC2C",
  "OKMARTC2C",
]

/** 這些子類型的 CollectionAmount 必須等於 GoodsAmount（官方 8809.md） */
export const SUB_TYPES_REQUIRING_MATCHING_COLLECTION: readonly string[] = [
  "UNIMARTC2C",
]

/** 商品金額範圍，超出綠界會回錯誤碼 10500040 */
export const GOODS_AMOUNT_MIN = 1
export const GOODS_AMOUNT_MAX = 20000

/**
 * 物流狀態通知必須回應的純文字。
 *
 * 綠界只認這個字串本身：帶引號、小寫、前後空白、換行、任何 HTML 都算失敗，
 * 失敗會進入排程重發（三次後延到隔天，從貨態更新日起維持三天）。
 * 這與金流 AIO 的重試規則不同，不要套用金流那邊的註解。
 */
export const ECPAY_LOGISTICS_ACK = "1|OK"

/** 建單 API 的預設逾時（毫秒）。綠界沒有明訂，取保守值避免卡住請求 */
export const CREATE_ORDER_TIMEOUT_MS = 15000

/** 查詢 API 的預設逾時（毫秒），跟建單用同一個保守值 */
export const QUERY_ORDER_TIMEOUT_MS = 15000

/** 取消 API 的預設逾時（毫秒），跟建單用同一個保守值 */
export const CANCEL_ORDER_TIMEOUT_MS = 15000

/**
 * 綠界有提供取消 API 的子類型。官方只有 7-ELEVEN C2C 的 CancelC2COrder
 * （7412.md）；全家／萊爾富／OK 的 C2C 沒有取消 API，只能到綠界廠商後台
 * 處理，或不寄件讓寄貨編號自然失效。
 */
export const CANCELLABLE_SUB_TYPES: readonly string[] = ["UNIMARTC2C"]
