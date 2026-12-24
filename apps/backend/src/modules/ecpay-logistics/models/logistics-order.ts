import { model } from "@medusajs/framework/utils"

/**
 * 一筆綠界超商取貨（C2C）物流單。
 *
 * 為什麼不是只存在 cart/order metadata：門市與寄貨編號是要拿來查詢、對帳、
 * 補印寄件單的資料，JSON metadata 查不動（無法用 merchant_trade_no 或
 * all_pay_logistics_id 反查）。結帳當下的門市選擇仍然寫在 cart metadata
 * （生命週期跟 cart 一致），這張表存的是「已經送給綠界建單」之後的結果。
 *
 * merchant_trade_no 是我們自己發的廠商交易編號，唯一；all_pay_logistics_id
 * 是綠界回傳的物流交易編號，狀態通知只帶得回這兩個，所以兩個都要能反查。
 */
const EcpayLogisticsOrder = model
  .define("ecpay_logistics_order", {
    id: model.id().primaryKey(),
    /** 我們發給綠界的廠商交易編號（<=20 字元），唯一 */
    merchant_trade_no: model.text(),
    /** Medusa order id；建單時若還沒轉成訂單可以為空 */
    order_id: model.text().nullable(),
    /** 建單來源的 cart id，方便追查是哪次結帳 */
    cart_id: model.text().nullable(),
    /** 固定 CVS（超商取貨）。留欄位是為了將來擴充 HOME 宅配 */
    logistics_type: model.text(),
    /** UNIMARTC2C / FAMIC2C / HILIFEC2C / OKMARTC2C */
    logistics_sub_type: model.text(),
    /** 消費者選的門市代碼（電子地圖回傳的 CVSStoreID） */
    receiver_store_id: model.text(),
    receiver_store_name: model.text().nullable(),
    /** 商品金額，綠界限制 1~20000 的整數 */
    goods_amount: model.number(),
    /** 綠界物流交易編號，建單成功後才有 */
    all_pay_logistics_id: model.text().nullable(),
    /** 寄貨編號，C2C 出貨的核心憑證 */
    cvs_payment_no: model.text().nullable(),
    /** 驗證碼，官方註明只有 C2C 的 7-ELEVEN 會回傳 */
    cvs_validation_no: model.text().nullable(),
    /** 目前的物流狀態代碼與說明，直接存綠界原值 */
    current_rtn_code: model.text().nullable(),
    current_rtn_msg: model.text().nullable(),
    /** 綠界的 UpdateStatusDate 原字串（yyyy/MM/dd HH:mm:ss，UTC+8） */
    last_status_at: model.text().nullable(),
    /** 建單 API 的原始回應字串，出事時的第一手證據 */
    create_raw_response: model.text().nullable(),
    /**
     * 把 `current_rtn_code` 解讀成的階段："shipped"｜"arrived"｜"picked_up"｜
     * "delivery_failed"，或 null（代碼還認不出階段）。對照與意思見
     * lib/status-table.ts、lib/status-semantics.ts。訂單進度、出貨通知信、
     * Medusa 出貨狀態的同步都看這一欄。
     */
    semantic_stage: model.text().nullable(),
    /**
     * 「已出貨」通知信只寄一次的記號，由
     * workflows/ecpay-logistics/sync-order-fulfillment.ts 寫入。
     */
    shipped_email_sent_at: model.dateTime().nullable(),
    /**
     * 2026-12-11：透過 CancelC2COrder 取消成功的時間（或綠界回「訂單已取消」
     * 時同步標記的時間）。有值就代表這張物流單在綠界那邊已經作廢，
     * 定時重查排程不再查它，後台也不再顯示取消按鈕。見 lib/cancel.ts。
     */
    canceled_at: model.dateTime().nullable(),
  })
  .indexes([
    { on: ["merchant_trade_no"], unique: true },
    { on: ["all_pay_logistics_id"] },
    { on: ["order_id"] },
  ])

export default EcpayLogisticsOrder
