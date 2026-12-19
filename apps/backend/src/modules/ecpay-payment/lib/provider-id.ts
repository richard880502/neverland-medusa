/**
 * 綠界這個付款 provider 在 Medusa 的 provider_id。全專案（後端）只在這裡
 * 定義，其他檔案一律 import，不要再寫一次字串。
 *
 * 命名規則是 `pp_<模組註冊 id>_<provider 的 static identifier>`：模組在
 * medusa-config.ts 裡註冊的 id 是 "ecpay"，provider 類別本身的
 * `static identifier = "ecpay"`（見 ecpay-payment/service.ts），兩者相接就是
 * "pp_ecpay_ecpay"。已用 psql 對照過真實資料庫核實過這個值。
 *
 * 後台介面（src/admin）是另外打包的，不能 import 這裡，所以
 * admin/lib/order-payment-display.ts 另有一份同值的常數。
 */
export const ECPAY_PROVIDER_ID = "pp_ecpay_ecpay"
