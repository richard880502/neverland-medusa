import { loadEnv, defineConfig, Modules } from "@medusajs/framework/utils"
import { adminChunkRecoveryPlugin } from "./src/lib/admin-chunk-recovery"
import { adminDefaultLanguagePlugin } from "./src/lib/admin-default-language"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

const isProduction = process.env.NODE_ENV === "production"
const redisUrl = process.env.REDIS_URL
const localStorageValue = (value: string | undefined, fallback: string) =>
  value || (isProduction ? undefined : fallback)
const positiveHours = (value: string | undefined, fallback: number) => {
  const hours = Number(value)
  return Number.isFinite(hours) && hours > 0 ? hours : fallback
}

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    redisUrl,
    workerMode: process.env.MEDUSA_WORKER_MODE as
      | "shared"
      | "worker"
      | "server",
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET,
      // Medusa 預設 1d。WordPress 前台的會員 session 會在 token 剩不到一半
      // 效期時自動換新（見外掛 class-member-session.php），所以這個值決定
      // 「會員多久沒來會被登出」——拉長到 7d 配合前台的 7 天閒置期限。
      // 忘記密碼的 token 有自己固定的 15 分鐘效期，不受這裡影響。
      jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
      cookieSecret: process.env.COOKIE_SECRET,
    },
    // 後台 Medusa Admin 的登入 session。Medusa 預設是 10 小時固定期限
    // （rolling: false），不管有沒有在操作，登入 10 小時後一定被踢出來。
    // 改成 rolling：每次請求都把期限往後推，閒置超過 ADMIN_SESSION_IDLE_HOURS
    // 才登出。Session 存在 Redis，重新部署不影響。
    sessionOptions: {
      rolling: true,
      ttl: positiveHours(process.env.ADMIN_SESSION_IDLE_HOURS, 24) * 60 * 60 * 1000,
    },
  },
  admin: {
    disable: process.env.DISABLE_MEDUSA_ADMIN === "true",
    backendUrl: process.env.MEDUSA_BACKEND_URL,
    // 商品「媒體」欄每張圖的大小上限（Medusa 預設 1 MB，手機照片常超過）。
    // 為什麼不設成無上限，見 docs/product-images.md「上傳大小」。
    maxUploadFileSize: 30 * 1024 * 1024,
    // 分檔載入失敗（斷線、部署後舊分頁）時自動重新載入一次，見 lib/admin-chunk-recovery.ts。
    // 後台預設繁體中文，見 lib/admin-default-language.ts。
    vite: () => ({
      plugins: [adminChunkRecoveryPlugin(), adminDefaultLanguagePlugin()],
    }),
  },
  modules: [
    {
      resolve: "@medusajs/medusa/caching",
      options: {
        providers: [
          {
            resolve: "@medusajs/caching-redis",
            id: "caching-redis",
            is_default: true,
            options: {
              redisUrl,
            },
          },
        ],
      },
    },
    {
      resolve: "@medusajs/medusa/event-bus-redis",
      options: {
        redisUrl,
        jobOptions: {
          removeOnComplete: { age: 3600, count: 1000 },
          removeOnFail: { age: 86400, count: 5000 },
        },
      },
    },
    {
      resolve: "@medusajs/medusa/workflow-engine-redis",
      options: {
        redis: {
          redisUrl,
        },
      },
    },
    {
      resolve: "@medusajs/medusa/locking",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/locking-redis",
            id: "locking-redis",
            is_default: true,
            options: {
              redisUrl,
            },
          },
        ],
      },
    },
    {
      // Product media is uploaded from Medusa Admin to an S3-compatible
      // object store. Local development uses MinIO; production can keep the
      // same provider and replace only the endpoint and credentials.
      resolve: "@medusajs/medusa/file",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/file-s3",
            id: "s3",
            options: {
              file_url: localStorageValue(
                process.env.S3_FILE_URL,
                "http://localhost:9002/neverland-products"
              ),
              access_key_id: localStorageValue(
                process.env.S3_ACCESS_KEY_ID,
                "neverland-local"
              ),
              secret_access_key: localStorageValue(
                process.env.S3_SECRET_ACCESS_KEY,
                "neverland-local-minio-2026"
              ),
              region: process.env.S3_REGION || "us-east-1",
              bucket: localStorageValue(
                process.env.S3_BUCKET,
                "neverland-products"
              ),
              endpoint: localStorageValue(
                process.env.S3_ENDPOINT,
                "http://localhost:9002"
              ),
              cache_control: "public, max-age=31536000, immutable",
              additional_client_config: {
                forcePathStyle: true,
              },
            },
          },
        ],
      },
    },
    {
      // 通用設定儲存，讓後台可以編輯綠界等設定，不必改 .env。
      // 容器解析 key 是 "neverland_settings"（見該模組的 index.ts）。
      resolve: "./src/modules/neverland-settings",
    },
    {
      // Next.js storefront 的 Puck 拖拉編輯器用來存首頁行銷區塊版面的
      // JSON，取代原本只存瀏覽器 localStorage 的雛形做法。
      // 容器解析 key 是 "neverland_page_content"（見該模組的 index.ts）。
      resolve: "./src/modules/neverland-page-content",
    },
    {
      // 綠界超商取貨（C2C）物流。與金流是兩套獨立的 API：不同特店編號、
      // 不同 HashKey/HashIV、檢查碼演算法也不同（物流 MD5、金流 SHA256）。
      // 設定值從後台或 ECPAY_LOGISTICS_* 環境變數讀取，見該模組的 lib/config.ts。
      resolve: "./src/modules/ecpay-logistics",
    },
    {
      // 綠界金流的付款嘗試紀錄：每個送出的 MerchantTradeNo 都先存下來，
      // 回呼遺失時用 QueryTradeInfo 補查（Medusa 會刪掉舊的付款 session，
      // 所以編號要存在自己的表格）。容器解析 key 是
      // "ecpay_payment_attempts"（見該模組的 index.ts）。
      resolve: "./src/modules/ecpay-payment-attempts",
    },
    {
      // 客人信件的送達結果，由 Resend 的 webhook 回報（/hooks/resend）。
      // 容器解析 key 是 "email_delivery_report"（見該模組的 index.ts）。
      resolve: "./src/modules/email-delivery-report",
    },
    {
      // 會員優惠券錢包：追蹤每個顧客領取（自己輸入代碼、或後台直接發送）
      // 了哪些 Medusa Promotion，以及是否已在某筆訂單用掉。容器解析 key
      // 是 "neverland_coupon_wallet"（見該模組的 index.ts）。
      resolve: "./src/modules/neverland-coupon-wallet",
    },
    {
      // 會員的「我的最愛」：誰收藏了哪件商品（docs/wishlist.md）。容器解析
      // key 是 "neverland_wishlist"（見該模組的 index.ts）。
      resolve: "./src/modules/neverland-wishlist",
    },
    {
      // Remote MCP Server + OAuth 2.1（issue #1 Phase 1+2）的資料層：
      // client 註冊、待處理授權請求、連線、authorization code、access／
      // refresh token、批次商品 draft 的稽核紀錄。容器解析 key 是
      // "neverland_mcp"（見該模組的 index.ts）。
      resolve: "./src/modules/neverland-mcp",
    },
    {
      // 訂單／商品同步到 ERP（stockflow-erp）的稽核＋冪等紀錄。容器解析
      // key 是 "neverland_erp_sync"（見該模組的 index.ts）。ERP 的 API base
      // URL／API Key 是純環境變數（ERP_API_BASE_URL／ERP_API_KEY），不像
      // 綠界那樣需要 DB-backed runtime-config——這是工程對工程的串接，
      // 不需要給非技術同事在後台改設定。
      resolve: "./src/modules/neverland-erp-sync",
    },
    {
      // 明確宣告 payment module 是為了掛上自訂的綠界 provider。
      // 注意：這樣寫**不會**移除 Medusa 內建的 pp_system_default 測試用付款方式，
      // 它是 payment module 本身自帶的，不在 providers 清單裡。
      // （Phase 2 的既有測試流程仍可運作。）
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: [
          {
            resolve: "./src/modules/ecpay-payment",
            id: "ecpay",
            options: {
              merchantId: process.env.ECPAY_MERCHANT_ID,
              hashKey: process.env.ECPAY_HASH_KEY,
              hashIv: process.env.ECPAY_HASH_IV,
              environment: process.env.ECPAY_ENVIRONMENT || "stage",
              // 綠界伺服器端回呼，必須是公開網址（localhost 收不到）
              returnUrl: process.env.ECPAY_RETURN_URL,
              // 付款後把消費者導回前台（純 UX，付款結果以 returnUrl 為準）
              orderResultUrl: process.env.ECPAY_ORDER_RESULT_URL,
              clientBackUrl: process.env.ECPAY_CLIENT_BACK_URL,
              // ATM／超商條碼的取號通知網址。留空會沿用 returnUrl，
              // 回呼路由本來就會依 RtnCode 分辨取號與付款完成。
              paymentInfoUrl: process.env.ECPAY_PAYMENT_INFO_URL,
              // 非同步付款的繳費期限（天）。留空用綠界預設（ATM 3 天、條碼 7 天）。
              atmExpireDays: process.env.ECPAY_ATM_EXPIRE_DAYS,
              barcodeExpireDays: process.env.ECPAY_BARCODE_EXPIRE_DAYS,
            },
          },
          {
            // 貨到付款（取貨付款），完整 id pp_cod_cod。只限綠界超商取貨，
            // 檢查在 workflows/hooks/complete-cart-validate.ts。
            resolve: "./src/modules/cod-payment",
            id: "cod",
            options: {},
          },
          {
            // 銀行轉帳，完整 id pp_bank-transfer_bank-transfer。不限物流方式；
            // 訂單成立後由店務確認款項再手動 Capture。帳號資料在後台設定
            // 的 bank_transfer 群組，不在這裡。
            resolve: "./src/modules/bank-transfer-payment",
            id: "bank-transfer",
            options: {},
          },
        ],
      },
    },
    {
      // 明確宣告 notification module 是為了掛上自訂的統一寄信 provider——
      // 後台「訂單通知信」設定頁可以切換 Resend／SMTP，不用改這裡的環境變數
      // 也不用重新部署。這裡的值只是「後台還沒設定時」的環境變數回退，
      // 見 src/modules/neverland-notification/service.ts 的 resolveConfig()。
      resolve: "@medusajs/medusa/notification",
      options: {
        providers: [
          {
            resolve: "./src/modules/neverland-notification",
            id: "neverland-notification",
            options: {
              channels: ["email"],
              provider: process.env.NOTIFICATION_PROVIDER,
              from_name: process.env.NOTIFICATION_FROM_NAME,
              from_email: process.env.NOTIFICATION_FROM_EMAIL,
              reply_to: process.env.NOTIFICATION_REPLY_TO,
              resend_api_key: process.env.RESEND_API_KEY,
              // 只有測試或演練斷線時才設定，留空就是 Resend 的正式位址
              resend_api_url: process.env.RESEND_API_URL || undefined,
              resend_smtp_url: process.env.RESEND_SMTP_URL || undefined,
              smtp_host: process.env.SMTP_HOST,
              smtp_port: process.env.SMTP_PORT,
              smtp_secure: process.env.SMTP_SECURE,
              smtp_user: process.env.SMTP_USER,
              smtp_password: process.env.SMTP_PASSWORD,
            },
          },
          {
            // 「新訂單管理員通知」——寄給管理員自己看的內部信，跟上面
            // email 用的自訂 provider（客人收的訂單確認信）完全獨立註冊在
            // 不同的 channel（"admin-order-alert"），固定走 SMTP、不會
            // 共用也不會佔用 Resend 的額度（後台設定頁可覆蓋這裡的環境
            // 變數，見 modules/neverland-admin-alert/service.ts 的說明）。
            resolve: "./src/modules/neverland-admin-alert",
            id: "neverland-admin-alert",
            options: {
              channels: ["admin-order-alert"],
              from_name: process.env.ADMIN_ORDER_ALERT_FROM_NAME,
              from_email: process.env.ADMIN_ORDER_ALERT_FROM_EMAIL,
              smtp_host: process.env.ADMIN_ORDER_ALERT_SMTP_HOST,
              smtp_port: process.env.ADMIN_ORDER_ALERT_SMTP_PORT,
              smtp_secure: process.env.ADMIN_ORDER_ALERT_SMTP_SECURE,
              smtp_user: process.env.ADMIN_ORDER_ALERT_SMTP_USER,
              smtp_password: process.env.ADMIN_ORDER_ALERT_SMTP_PASSWORD,
            },
          },
          {
            // Medusa 官方內建的 provider，專門負責「feed」channel——後台
            // 右上角那顆通知鈴鐺讀的就是這個 channel（見
            // @medusajs/dashboard 的 notifications.tsx）。跟上面 email 用的
            // 自訂 provider 完全獨立，每個 channel 各自一個 provider，互不
            //衝突。用來讓 ERP 同步失敗這種「不寄信打擾、但登入後台要看得
            // 到」的狀況有地方可以推（見
            // workflows/neverland-erp-sync/sync-order-to-erp.ts）。
            resolve: "@medusajs/medusa/notification-local",
            id: "local",
            options: {
              channels: ["feed"],
            },
          },
        ],
      },
    },
  ],
})
