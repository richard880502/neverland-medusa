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
  /** 資料庫與環境變數都沒有值時使用的預設值（目前只給 switch 用）。 */
  defaultValue?: string
}

/** 一條可以單獨開關的通知通道：開關欄位 + 開啟時必須填好的欄位。 */
export interface SettingChannel {
  switchKey: string
  fields: string[]
}

export interface SettingGroup {
  key: string
  label: string
  description?: string
  fields: SettingField[]
  /** 由幾條可各自開關的通道組成的群組（取代必填欄位來判斷設定狀態）。 */
  channels?: SettingChannel[]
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
          "以逗號分隔，可用值：Credit（信用卡）、ATM（虛擬帳號）、CVS（超商代碼）、" +
          "BARCODE（超商條碼）。留空代表全開。只能縮小範圍 —— 填了綠界沒開通的方式不會生效。",
        placeholder: "Credit,ATM,CVS,BARCODE",
      },
      {
        key: "atm_expire_days",
        label: "ATM 繳費期限（天）",
        type: "text",
        env: "ECPAY_ATM_EXPIRE_DAYS",
        description:
          "虛擬帳號的有效天數，綠界允許 1-60 天，留空為預設 3 天。" +
          "逾期未繳訂單會自動取消、庫存自動放回（見排程 expire-ecpay-async-orders）。",
        placeholder: "3",
      },
      {
        key: "cvs_expire_minutes",
        label: "超商代碼繳費期限（分鐘）",
        type: "text",
        env: "ECPAY_CVS_EXPIRE_MINUTES",
        description:
          "繳費代碼的有效分鐘數（不是天數），綠界允許 1-43200 分鐘，留空為預設 4320 分鐘" +
          "（3 天）。逾期未繳訂單會自動取消、庫存自動放回。",
        placeholder: "4320",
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
  {
    key: "notifications",
    label: "訂單通知信",
    description:
      "訂單成立時自動寄出的確認信。切換「寄信方式」決定實際用哪一組帳號寄信，" +
      "下面兩組帳號設定可以同時填著，沒被選到的那組不會被使用。",
    fields: [
      {
        key: "provider",
        label: "寄信方式",
        type: "select",
        env: "NOTIFICATION_PROVIDER",
        description:
          "Resend 是專門的交易信服務（免費額度每月 3000 封，送達率較穩定）；" +
          "SMTP 可以接一般信箱帳號（例如 Gmail），跟你們原本用 WP Mail SMTP 的習慣一致，" +
          "但 Gmail 一般帳號每天限 500 封，且不是設計來寄大量交易通知信的。",
        options: [
          { value: "resend", label: "Resend（推薦）" },
          { value: "smtp", label: "SMTP（例如 Gmail）" },
        ],
        required: true,
      },
      {
        key: "from_name",
        label: "寄件人名稱",
        type: "text",
        env: "NOTIFICATION_FROM_NAME",
        placeholder: "Neverland",
        description:
          "客人收信軟體的寄件人欄位顯示的名稱（例如「Neverland」）。留空時只會顯示" +
          "下面的寄件地址本身——大部分信箱會直接秀出帳號名稱（例如「no-reply」），" +
          "收件人不容易第一眼認出是誰寄的。",
      },
      {
        key: "from_email",
        label: "寄件地址",
        type: "text",
        env: "NOTIFICATION_FROM_EMAIL",
        placeholder: "no-reply@neverland-shop.com",
        description:
          "客人在信件「發件人」看到的地址。用 Resend 且還沒驗證網域時，" +
          "先填 onboarding@resend.dev 這個 Resend 官方測試地址即可動作。",
        required: true,
      },
      {
        key: "reply_to",
        label: "回覆地址（選填）",
        type: "text",
        env: "NOTIFICATION_REPLY_TO",
        placeholder: "neverland1332@gmail.com",
        description:
          "客人按「回覆」時信件會送到這裡。Resend／SMTP 都只負責寄信、不負責收信，" +
          "填一個你們平常真的在看的信箱（例如既有的 Gmail），客人的回信才有地方去。",
      },
      {
        key: "resend_api_key",
        label: "Resend API Key",
        type: "password",
        env: "RESEND_API_KEY",
        secret: true,
        description: "寄信方式選 Resend 時才需要。到 resend.com 的 API Keys 頁面建立。",
      },
      {
        key: "smtp_host",
        label: "SMTP 主機",
        type: "text",
        env: "SMTP_HOST",
        placeholder: "smtp.gmail.com",
        description: "寄信方式選 SMTP 時才需要。Gmail 固定是 smtp.gmail.com。",
      },
      {
        key: "smtp_port",
        label: "SMTP 連接埠",
        type: "text",
        env: "SMTP_PORT",
        placeholder: "587",
        description: "Gmail：587（STARTTLS，下面「使用 SSL」關閉）或 465（SSL，下面開啟）。",
      },
      {
        key: "smtp_secure",
        label: "使用 SSL",
        type: "switch",
        env: "SMTP_SECURE",
        description: "連接埠 465 要開啟；587 要關閉（用 STARTTLS，不是這個開關）。",
      },
      {
        key: "smtp_user",
        label: "SMTP 帳號",
        type: "text",
        env: "SMTP_USER",
        placeholder: "neverland1332@gmail.com",
        description: "寄信方式選 SMTP 時才需要。",
      },
      {
        key: "smtp_password",
        label: "SMTP 密碼",
        type: "password",
        env: "SMTP_PASSWORD",
        secret: true,
        description:
          "⚠️ Gmail 帳號如果開了兩步驟驗證（建議一定要開），這裡不能填 Gmail 登入密碼，" +
          "要去 Google 帳戶「應用程式密碼」頁面另外產生一組 16 碼專用密碼。" +
          "沒開兩步驟驗證的話，Google 已經預設擋掉一般密碼登入 SMTP，一樣寄不出去。",
      },
    ],
  },
  {
    key: "admin_order_alert",
    label: "新訂單管理員通知",
    description:
      "每筆新訂單（含尚未付款的 ATM／超商代碼取號）通知店家。Discord 與 Email 兩條線路各有開關，" +
      "可以只開一條或兩條都開；關掉的線路設定會保留。Email 用這組自己的 SMTP 帳號，不走 Resend。" +
      "兩條都關或都沒填時不會通知，也不影響客人收到的訂單確認信。",
    // Discord 與 Email 可各自開關，開啟時才需要填好對應欄位。
    channels: [
      { switchKey: "discord_enabled", fields: ["discord_webhook_url"] },
      { switchKey: "email_enabled", fields: ["to_email", "from_email", "smtp_host", "smtp_port", "smtp_user", "smtp_password"] },
    ],
    fields: [
      {
        key: "discord_enabled",
        label: "啟用 Discord 通知",
        type: "switch",
        defaultValue: "true",
        description: "關掉時不會送 Discord，但網址會保留。",
      },
      {
        key: "discord_webhook_url",
        label: "Discord Webhook 網址",
        type: "password",
        secret: true,
        env: "ADMIN_ORDER_ALERT_DISCORD_WEBHOOK_URL",
        placeholder: "https://discord.com/api/webhooks/…",
        description:
          "在 Discord 頻道設定 → 整合 → Webhook 建立後複製網址貼上。訊息只有訂單編號、金額、付款狀態和商品，不含客人姓名與 Email。存檔後可按「傳送 Discord 測試訊息」確認。",
      },
      {
        key: "email_enabled",
        label: "啟用 Email 通知",
        type: "switch",
        defaultValue: "true",
        description: "關掉時不會寄 Email，但 SMTP 設定會保留。",
      },
      {
        key: "to_email",
        label: "通知收件人",
        type: "text",
        env: "ADMIN_ORDER_ALERT_TO_EMAIL",
        placeholder: "neverland1332@gmail.com",
        description: "Email 通知要寄給誰，新訂單通知要寄給誰，可以跟下面的寄件帳號相同。",
      },
      {
        key: "from_name",
        label: "寄件人名稱",
        type: "text",
        env: "ADMIN_ORDER_ALERT_FROM_NAME",
        placeholder: "Neverland 訂單通知",
      },
      {
        key: "from_email",
        label: "寄件地址",
        type: "text",
        env: "ADMIN_ORDER_ALERT_FROM_EMAIL",
        placeholder: "neverland1332@gmail.com",
        description: "通常跟下面的 SMTP 帳號填同一個地址即可。",
      },
      {
        key: "smtp_host",
        label: "SMTP 主機",
        type: "text",
        env: "ADMIN_ORDER_ALERT_SMTP_HOST",
        placeholder: "smtp.gmail.com",
      },
      {
        key: "smtp_port",
        label: "SMTP 連接埠",
        type: "text",
        env: "ADMIN_ORDER_ALERT_SMTP_PORT",
        placeholder: "587",
        description: "587（STARTTLS，下面「使用 SSL」關閉）或 465（SSL，下面開啟）。",
      },
      {
        key: "smtp_secure",
        label: "使用 SSL",
        type: "switch",
        env: "ADMIN_ORDER_ALERT_SMTP_SECURE",
        description: "連接埠 465 要開啟；587 要關閉。",
      },
      {
        key: "smtp_user",
        label: "SMTP 帳號",
        type: "text",
        env: "ADMIN_ORDER_ALERT_SMTP_USER",
        placeholder: "neverland1332@gmail.com",
      },
      {
        key: "smtp_password",
        label: "SMTP 密碼",
        type: "password",
        env: "ADMIN_ORDER_ALERT_SMTP_PASSWORD",
        secret: true,
        description:
          "跟上面「訂單通知信」的 SMTP 密碼是不同欄位，即使用同一個 Gmail 帳號也要" +
          "在這裡重新填一次應用程式密碼——兩組設定完全獨立儲存。",
      },
    ],
  },
  {
    key: "inventory_alerts",
    label: "庫存警示",
    description:
      "商品庫存變動時自動通知管理員，分兩層：先低庫存示警（提醒該補貨了），" +
      "真的變成 0 才是售完通知。門檻與收件人照搬原本 WooCommerce 的設定" +
      "（庫存管理 → 通知），只是換成透過上面「訂單通知信」設定好的寄信方式寄出。",
    fields: [
      {
        key: "low_stock_threshold",
        label: "低庫存門檻",
        type: "text",
        env: "INVENTORY_LOW_STOCK_THRESHOLD",
        placeholder: "2",
        description:
          "庫存數量降到這個數字（含）以下時寄出低庫存警示信。留空使用預設值 2" +
          "（沿用原本 WooCommerce 的 woocommerce_notify_low_stock_amount）。",
      },
      {
        key: "no_stock_threshold",
        label: "售完門檻",
        type: "text",
        env: "INVENTORY_NO_STOCK_THRESHOLD",
        placeholder: "0",
        description:
          "庫存數量降到這個數字（含）以下時寄出售完通知。留空使用預設值 0" +
          "（沿用原本 WooCommerce 的 woocommerce_notify_no_stock_amount）。",
      },
      {
        key: "recipient_email",
        label: "通知收件人",
        type: "text",
        env: "INVENTORY_ALERT_RECIPIENT",
        placeholder: "neverland1332@gmail.com",
        description:
          "庫存警示信要寄給誰。留空使用預設值 neverland1332@gmail.com" +
          "（沿用原本 WooCommerce 的 woocommerce_stock_email_recipient）。",
        required: true,
      },
    ],
  },
  {
    key: "bank_transfer",
    label: "銀行轉帳",
    description:
      "客人選「銀行轉帳」下單後，訂單完成頁與訂單確認信會顯示這裡的匯款資訊。" +
      "戶名、銀行、帳號三項都填了才會顯示匯款資訊區塊。收款後請到訂單的付款按 Capture。",
    fields: [
      {
        key: "account_name",
        label: "戶名",
        type: "text",
        required: true,
      },
      {
        key: "bank_name",
        label: "銀行（含代碼）",
        type: "text",
        placeholder: "中國信託（822）",
        required: true,
      },
      {
        key: "account_number",
        label: "帳號",
        type: "text",
        required: true,
      },
      {
        key: "instructions",
        label: "匯款說明",
        type: "text",
        description:
          "結帳頁與訂單完成頁顯示的說明文字，可換行。留空會使用預設說明" +
          "（感謝您的訂單…／有任何問題請私訊官方 Instagram 或官方信箱）。",
      },
    ],
  },
  {
    key: "erp",
    label: "ERP 整合",
    description:
      "stockflow-erp（進銷存系統）的伺服器對伺服器整合憑證。到 ERP 後台的" +
      "「API Key 管理」頁產生新 key，撤銷舊 key 之後記得回來這裡換成新的。",
    fields: [
      {
        key: "api_base_url",
        label: "ERP API 網址",
        type: "url",
        env: "ERP_API_BASE_URL",
        placeholder: "https://neverland-erp.zeabur.app",
        required: true,
      },
      {
        key: "api_key",
        label: "ERP API Key",
        type: "password",
        secret: true,
        env: "ERP_API_KEY",
        description: "在 ERP 後台的「API Key 管理」頁產生，只會顯示一次，請立即保存。",
        required: true,
      },
    ],
  },
]

/** 取得某個群組的定義 */
export function getSettingGroup(groupKey: string): SettingGroup | undefined {
  return SETTINGS_SCHEMA.find((g) => g.key === groupKey)
}

/**
 * 讀 switch 欄位：存成 "true" 是開、"false" 是關；沒有值時依該欄位的 defaultValue，
 * 沒有 defaultValue 就算關。找不到群組或欄位時丟錯（代表程式寫錯了）。
 */
export function isSwitchOn(groupKey: string, fieldKey: string, value: unknown): boolean {
  const group = getSettingGroup(groupKey)
  const field = group?.fields.find((f) => f.key === fieldKey)
  if (!group || !field) {
    throw new Error(`找不到設定欄位：${groupKey}.${fieldKey}`)
  }

  if (value === "true") {
    return true
  }
  if (value === "false") {
    return false
  }
  if (value === undefined || value === "" || value === null) {
    return field.defaultValue === "true"
  }
  return false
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
