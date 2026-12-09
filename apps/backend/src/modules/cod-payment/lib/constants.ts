/**
 * 貨到付款（取貨付款）。provider 註冊 id 為 "cod"，Medusa 組出來的完整 id
 * 是 `pp_<identifier>_<id>` = `pp_cod_cod`。
 */
export const COD_PROVIDER_ID = "pp_cod_cod"

/**
 * 正式站（WooCommerce，2026-12-08 起）只開放 7-11 與全家的取貨付款。
 * 萊爾富、OK 超商不開。
 */
export const COD_ALLOWED_SUB_TYPES = ["UNIMARTC2C", "FAMIC2C"] as const

/** 綠界 C2C 代收金額上限（與 GoodsAmount 相同，見 ecpay-logistics/lib/constants.ts） */
export const COD_AMOUNT_MIN = 1
export const COD_AMOUNT_MAX = 20000
