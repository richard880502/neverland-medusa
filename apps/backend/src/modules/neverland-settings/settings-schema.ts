/**
 * 後台設定頁的欄位定義 —— 這個檔案是「通用設定頁」的核心。
 *
 * 後台頁面完全依照這裡的定義動態渲染表單，**不針對任何特定服務寫死欄位**。
 * 所以之後要新增設定（運費規則、電子發票、通知信…）只需要在下面加一個群組，
 * 前端不用改任何一行程式。
 *
 * 設計取捨：
 * - `env` 欄位讓每個設定可以對應一個環境變數。首次開啟後台時資料庫是空的，
 *   這時會回退顯示環境變數的現值，使用者看到的是「目前實際生效的設定」
 *   而不是一片空白，避免誤以為設定遺失。
 * - `secret: true` 只影響 UI 的輸入框型別（password）。使用者已明確決定
 *   金鑰要可以在後台讀回（與現行 WooCommerce 做法一致），所以這裡**不做遮蔽**。
 */

export type SettingFieldType = "text" | "password" | "select" | "switch" | "url"

export interface SettingField {
  /** 群組內的欄位鍵，實際儲存的 key 是 `${group}.${key}` */
  key: string
  label: string
  type: SettingFieldType
  /** 對應的環境變數名稱；資料庫沒值時用它當回退顯示 */
  env?: string
  description?: string
  placeholder?: string
  /** type === "select" 時的選項 */
  options?: Array<{ value: string; label: string }>
  /** UI 用 password 輸入框（不代表會被遮蔽，見檔案開頭說明） */
  secret?: boolean
  required?: boolean
}

export interface SettingGroup {
  key: string
  label: string
  description?: string
  fields: SettingField[]
}

export const SETTINGS_SCHEMA: SettingGroup[] = [
  {
    key: "ecpay",
    label: "綠界金流 ECPay",
    description:
      "從綠界廠商後台取得這些資料。測試環境可直接使用綠界官方公開測試帳號；" +
      "正式上線務必換成自己的正式帳號。",
    fields: [
      {
        key: "merchant_id",
        label: "特店編號 MerchantID",
        type: "text",
        env: "ECPAY_MERCHANT_ID",
        placeholder: "3002607",
        description: "綠界提供的特店編號。測試帳號為 3002607。",
        required: true,
      },
      {
        key: "hash_key",
        label: "HashKey",
        type: "password",
        env: "ECPAY_HASH_KEY",
        secret: true,
        description: "這是收款用的金鑰，等同於密碼，請勿外流或截圖分享。",
        required: true,
      },
      {
        key: "hash_iv",
        label: "HashIV",
        type: "password",
        env: "ECPAY_HASH_IV",
        secret: true,
        description: "同上，屬於機密資料。",
        required: true,
      },
      {
        key: "environment",
        label: "環境",
        type: "select",
        env: "ECPAY_ENVIRONMENT",
        description:
          "測試環境不會真的扣款。切換到正式環境後，付款頁會導向綠界正式站，" +
          "所有交易都是真實金流。",
        options: [
          { value: "stage", label: "測試環境（不會扣款）" },
          { value: "production", label: "正式環境（真實扣款）" },
        ],
        required: true,
      },
      {
        key: "return_url",
        label: "付款結果回呼網址 ReturnURL",
        type: "url",
        env: "ECPAY_RETURN_URL",
        description:
          "綠界的伺服器會呼叫這個網址通知付款結果，**必須是公開可連線的網址**。" +
          "填 localhost 綠界連不到，訂單永遠不會成立。本機開發請用隧道工具取得公開網址。",
        placeholder: "https://你的網域/ecpay/callback",
        required: true,
      },
      {
        key: "order_result_url",
        label: "付款後導回網址 OrderResultURL",
        type: "url",
        env: "ECPAY_ORDER_RESULT_URL",
        description: "消費者付款完成後，瀏覽器會被導回這個前台網址。",
        placeholder: "https://你的前台/checkout/",
      },
      {
        key: "client_back_url",
        label: "返回商店網址 ClientBackURL",
        type: "url",
        env: "ECPAY_CLIENT_BACK_URL",
        description: "消費者在綠界付款頁點「返回商店」時導回的網址。",
        placeholder: "https://你的前台/cart/",
      },
      {
        key: "payment_info_url",
        label: "取號通知網址 PaymentInfoURL",
        type: "url",
        env: "ECPAY_PAYMENT_INFO_URL",
        description:
          "ATM／超商條碼**取號完成**時綠界通知的網址（此時客人尚未付款）。" +
          "留空會沿用上面的付款結果回呼網址，回呼路由會自動分辨兩種通知，" +
          "一般情況不需要另外填。",
        placeholder: "https://你的網域/ecpay/callback",
      },
      {
        key: "enabled_payment_methods",
        label: "開放的付款方式",
        type: "text",
        env: "ECPAY_ENABLED_PAYMENT_METHODS",
        description:
          "以逗號分隔，可用值：Credit（信用卡）、ATM（虛擬帳號）、BARCODE（超商條碼）。" +
          "留空代表三種全開。只能縮小範圍 —— 填了綠界沒開通的方式不會生效。",
        placeholder: "Credit,ATM,BARCODE",
      },
      {
        key: "atm_expire_days",
        label: "ATM 繳費期限（天）",
        type: "text",
        env: "ECPAY_ATM_EXPIRE_DAYS",
        description:
          "虛擬帳號的有效天數，綠界允許 1-60 天，留空為預設 3 天。" +
          "逾期未繳綠界不會通知，訂單會一直停在待付款。",
        placeholder: "3",
      },
      {
        key: "barcode_expire_days",
        label: "超商條碼繳費期限（天）",
        type: "text",
        env: "ECPAY_BARCODE_EXPIRE_DAYS",
        description:
          "繳費條碼的有效天數，綠界允許 1-30 天，留空為預設 7 天。" +
          "注意超商條碼繳費成功後，因超商作業時間，付款通知可能延遲約 2 天才到。",
        placeholder: "7",
      },
    ],
  },
  {
    key: "ecpay_logistics",
    label: "綠界物流 ECPay（超商取貨）",
    description:
      "物流帳號與金流帳號是兩套不同的東西，請到綠界廠商後台的「物流」專區取得，" +
      "不要填金流的那組。目前使用 C2C（超商店到店），測試帳號為 2000933。",
    fields: [
      {
        key: "merchant_id",
        label: "物流特店編號 MerchantID",
        type: "text",
        env: "ECPAY_LOGISTICS_MERCHANT_ID",
        placeholder: "2000933",
        description:
          "與金流的特店編號不同。C2C 測試帳號為 2000933；B2C 帳號無法建立 C2C 訂單。",
        required: true,
      },
      {
        key: "hash_key",
        label: "物流 HashKey",
        type: "password",
        env: "ECPAY_LOGISTICS_HASH_KEY",
        secret: true,
        description: "C2C 測試值為 XBERn1YOvpM9nfZc。屬於機密資料，請勿外流。",
        required: true,
      },
      {
        key: "hash_iv",
        label: "物流 HashIV",
        type: "password",
        env: "ECPAY_LOGISTICS_HASH_IV",
        secret: true,
        description: "C2C 測試值為 h1ONHk4P4yqbl5LK。屬於機密資料，請勿外流。",
        required: true,
      },
      {
        key: "environment",
        label: "環境",
        type: "select",
        env: "ECPAY_LOGISTICS_ENVIRONMENT",
        description:
          "測試環境的電子地圖不會真的跳出地圖（回固定門市），且物流狀態通知沒有模擬功能，" +
          "貨態只能在正式環境用真實訂單驗證。",
        options: [
          { value: "stage", label: "測試環境" },
          { value: "production", label: "正式環境（會真的建立物流單）" },
        ],
        required: true,
      },
      {
        key: "cvs_type",
        label: "超商類型",
        type: "select",
        env: "ECPAY_LOGISTICS_CVS_TYPE",
        description:
          "目前只實作 C2C。B2C 大宗寄件需先完成綠界的「測標」作業，且帳號不可與 C2C 混用。",
        options: [
          { value: "C2C", label: "C2C 店到店（目前使用）" },
          { value: "B2C", label: "B2C 大宗寄件（需先測標，尚未實作）" },
        ],
      },
      {
        key: "sender_name",
        label: "寄件人姓名",
        type: "text",
        env: "ECPAY_LOGISTICS_SENDER_NAME",
        description:
          "中文 2~5 字或半形英文 4~10 字。C2C 未取件會退回原寄件門市，需出示身分證件領取，" +
          "所以請填真人姓名，不要填公司名稱。",
        required: true,
      },
      {
        key: "sender_cellphone",
        label: "寄件人手機",
        type: "text",
        env: "ECPAY_LOGISTICS_SENDER_CELLPHONE",
        placeholder: "09xxxxxxxx",
        description: "C2C 必填，必須是 09 開頭的 10 碼數字。",
        required: true,
      },
      {
        key: "sender_phone",
        label: "寄件人市話",
        type: "text",
        env: "ECPAY_LOGISTICS_SENDER_PHONE",
        description: "選填。只允許數字與 ( ) - # 這幾個符號。",
      },
      {
        key: "map_reply_url",
        label: "選店結果回傳網址",
        type: "url",
        env: "ECPAY_LOGISTICS_MAP_REPLY_URL",
        description:
          "消費者選完門市後，綠界會把結果 POST 到這裡。必須是公開 HTTPS（只支援 443 port），" +
          "且不可放在 CDN 後方。",
        placeholder: "https://你的網域/ecpay/logistics/map-result",
        required: true,
      },
      {
        key: "notify_url",
        label: "物流狀態通知網址",
        type: "url",
        env: "ECPAY_LOGISTICS_NOTIFY_URL",
        description:
          "綠界會把貨態更新送到這裡。必須與選店結果網址不同（兩者的欄位與回應格式完全不同）。",
        placeholder: "https://你的網域/ecpay/logistics/notify",
        required: true,
      },
      {
        key: "checkout_return_url",
        label: "選完門市後導回的結帳頁",
        type: "url",
        env: "ECPAY_LOGISTICS_CHECKOUT_RETURN_URL",
        description: "消費者選完門市後，瀏覽器會被導回這個前台網址。",
        placeholder: "https://你的前台/checkout/",
      },
    ],
  },
]

/** 取得某個群組的定義 */
export function getSettingGroup(groupKey: string): SettingGroup | undefined {
  return SETTINGS_SCHEMA.find((g) => g.key === groupKey)
}

/**
 * 檢查一組要寫入的鍵是否都在 schema 內。
 *
 * 這是必要的：後台 API 是可寫入端點，若不限制鍵名，任何有後台權限的人
 * （或被盜用的 session）都能往設定表塞入任意資料。
 */
export function filterKnownKeys(
  groupKey: string,
  values: Record<string, unknown>
): { known: Record<string, unknown>; unknown: string[] } {
  const group = getSettingGroup(groupKey)
  if (!group) {
    return { known: {}, unknown: Object.keys(values) }
  }

  const allowed = new Set(group.fields.map((f) => f.key))
  const known: Record<string, unknown> = {}
  const unknownKeys: string[] = []

  for (const [k, v] of Object.entries(values)) {
    if (allowed.has(k)) {
      known[k] = v
    } else {
      unknownKeys.push(k)
    }
  }

  return { known, unknown: unknownKeys }
}
