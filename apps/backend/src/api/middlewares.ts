import { allowFields, defineMiddlewares } from "@medusajs/framework/http"
import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { urlencoded } from "express"

import { recordEcpayPaymentAttempt } from "./middlewares/record-ecpay-payment-attempt"
import { prepareImageUploads } from "./middlewares/prepare-image-uploads"
import { setEcpayRuntimeConfig } from "../modules/ecpay-payment/lib/runtime-config"
import {
  getOauthAuthorizationServerMetadata,
  getOauthProtectedResourceMetadata,
} from "../modules/neverland-mcp/lib/discovery"
import { createRateLimitMiddleware } from "../modules/neverland-mcp/lib/rate-limit"
import { NEVERLAND_SETTINGS } from "../modules/neverland-settings"
import type NeverlandSettingsModuleService from "../modules/neverland-settings/service"

const mcpRateLimit = createRateLimitMiddleware({
  keyPrefix: "mcp_ratelimit",
  windowMs: 60_000,
  max: 60,
})

const oauthRateLimit = createRateLimitMiddleware({
  keyPrefix: "oauth_ratelimit",
  windowMs: 60_000,
  max: 30,
})

/**
 * order_code 的隨機碼有 32^6 ≈ 10.7 億種組合/每個日曆天（見
 * workflows/steps/assign-order-code.ts 的 CODE_ALPHABET／CODE_LENGTH），
 * 還要同時猜中對應的結帳 email 才查得到東西——單純 IP 固定窗口限流就足夠
 * 擋暴力猜測，不需要 CAPTCHA。這裡沿用跟 mcp／oauth 端點一樣的作法。
 */
const orderTransferLookupRateLimit = createRateLimitMiddleware({
  keyPrefix: "order_transfer_lookup_ratelimit",
  windowMs: 60_000,
  max: 20,
})

// 同一個 order_code 熵值考量（見上面 orderTransferLookupRateLimit 的說明），
// 這個端點另外開一個 key prefix 是為了兩種查詢各自獨立計數，不會因為訪客
// 訂單查詢頁被打得比較頻繁而連帶把認領流程的額度也用光。
const orderStatusLookupRateLimit = createRateLimitMiddleware({
  keyPrefix: "order_status_lookup_ratelimit",
  windowMs: 60_000,
  max: 20,
})

/**
 * 領取優惠券要輸入代碼，同樣有暴力猜代碼的疑慮（雖然促銷碼沒有像
 * order_code 那麼大的組合空間，但這裡的行為是「猜中就真的拿到折扣」，
 * 風險比查訂單狀態更直接）——理由跟上面兩個一樣，各自獨立計數。
 */
const couponClaimRateLimit = createRateLimitMiddleware({
  keyPrefix: "coupon_claim_ratelimit",
  windowMs: 60_000,
  max: 10,
})

/**
 * 把後台的綠界設定推進 provider 讀得到的行程內快取。
 *
 * 為什麼要用 middleware 做這件事：payment provider 是模組隔離的，它的容器
 * 解析不到 `neverland_settings`（實測錯誤 `Could not resolve 'neverland_settings'`，
 * 即使該模組確實註冊在 app 層 container 也一樣），但 HTTP middleware 跑在
 * app scope，這裡解析得到。詳細說明見
 * src/modules/ecpay-payment/lib/runtime-config.ts。
 *
 * 掛在所有會用到綠界設定的路徑上：建立付款 session（結帳）與回呼驗簽。
 * 每個請求都重新載入，所以後台改完立即生效，不需要重啟伺服器。
 */
const hydrateEcpaySettings = async (
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
): Promise<void> => {
  try {
    const settings =
      req.scope.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
    const stored = await settings.getGroup("ecpay")
    setEcpayRuntimeConfig(stored)
  } catch (error) {
    // 讀不到設定不該讓結帳整條掛掉 -- provider 會退回環境變數。
    // 但一定要留紀錄，否則「後台改了沒生效」會變成無跡可循的問題。
    const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
    logger.warn(
      `[ecpay] 載入後台設定失敗，本次請求將使用環境變數：${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  next()
}

/**
 * OAuth 2.1 discovery 文件故意不放在 `src/api/.well-known/**` 底下當檔案
 * 路由——實測部署到 Zeabur 之後發現 Medusa 正式 build 用 tsc 編譯
 * `src/api` 時會靜默漏掉 `.well-known` 這個以「.」開頭的資料夾（本機
 * `medusa develop` 是直接掃描原始檔案，不會踩到這個問題，所以本機測試
 * 全部正常，正式環境卻整條 404，且沒有任何錯誤訊息）。改成在這個檔案
 * 用 middleware 直接回應，不依賴目錄結構就不會被那個編譯行為影響。
 */
const respondWithOauthProtectedResource = (
  _req: MedusaRequest,
  res: MedusaResponse
): void => {
  res.json(getOauthProtectedResourceMetadata())
}

const respondWithOauthAuthorizationServer = (
  _req: MedusaRequest,
  res: MedusaResponse
): void => {
  res.json(getOauthAuthorizationServerMetadata())
}

export default defineMiddlewares({
  routes: [
    {
      matcher: "/.well-known/oauth-protected-resource",
      method: ["GET"],
      middlewares: [respondWithOauthProtectedResource],
    },
    {
      matcher: "/.well-known/oauth-authorization-server",
      method: ["GET"],
      middlewares: [respondWithOauthAuthorizationServer],
    },
    {
      /**
       * 綠界的回呼是 `application/x-www-form-urlencoded` 的表單 POST，
       * 但 Medusa 預設只解析 JSON body -- 沒有這段設定，req.body 會是空的，
       * 所有回呼都會因為「找不到 CheckMacValue」而被判定驗簽失敗。
       *
       * 這是很難查的那種錯：綠界那端顯示回呼成功（我們確實回了 1|OK），
       * 但訂單永遠不會成立，而且 log 只會說驗簽失敗，看不出是 body 沒解析。
       */
      matcher: "/ecpay/callback",
      method: ["POST"],
      middlewares: [urlencoded({ extended: false }), hydrateEcpaySettings],
    },
    {
      // 建立付款 session 時（結帳流程）需要最新的綠界設定
      matcher: "/store/payment-collections/*/payment-sessions",
      method: ["POST"],
      middlewares: [hydrateEcpaySettings, recordEcpayPaymentAttempt],
    },
    {
      /**
       * 2026-09-08 發現的真實事故：管理員在後台按「Cancel order」，
       * refundPayment() 裡新加的「僅正式環境可呼叫 DoAction」檢查誤判成
       * 測試環境，導致退款被擋下來——即使後台「Neverland 設定」頁面存的
       * `ecpay.environment` 明明是 "production"。
       *
       * 根因：這兩個 admin 動作（Cancel order / 直接退款）走的是 Medusa
       * 內建路由，從來沒有經過 hydrateEcpaySettings，所以 provider 的
       * resolveOptions() 讀不到行程內快取，整個 fallback 回建構時的
       * ECPAY_* 環境變數——而環境變數裡的 ECPAY_ENVIRONMENT 從一開始就是
       * "stage"（金流正式化那次只更新了後台資料庫設定，環境變數本來就
       * 只是 fallback，沒有人記得要一起改）。結帳流程之所以沒踩到這個坑，
       * 是因為它打的 /store/payment-collections/*\/payment-sessions 本來就
       * 已經掛了這個 middleware。
       */
      matcher: "/admin/orders/*/cancel",
      method: ["POST"],
      middlewares: [hydrateEcpaySettings],
    },
    {
      // 後台付款明細頁直接按「Refund」，跟上面 Cancel order 是同一個根因。
      matcher: "/admin/payments/*/refund",
      method: ["POST"],
      middlewares: [hydrateEcpaySettings],
    },
    {
      /**
       * 綠界**物流**的三種 POST 都是表單編碼，同樣需要 urlencoded()：
       *   /ecpay/logistics/map         我們自己的前端送出的選店請求
       *   /ecpay/logistics/map-result  消費者瀏覽器帶回的選店結果
       *   /ecpay/logistics/notify      綠界伺服器送來的物流狀態通知
       *
       * 沒有這段設定 req.body 會是空的，狀態通知會因為「找不到 CheckMacValue」
       * 一律被判定為驗簽失敗，而綠界那端顯示成功（我們確實回了 1|OK），
       * 訂單貨態於是永遠停在建單狀態。
       *
       * 這裡不掛 hydrateEcpaySettings：那是給模組隔離的 payment provider 用的，
       * 物流的路由與 workflow 都跑在 app scope，可以自己解析 neverland_settings
       * （見 modules/ecpay-logistics/lib/config.ts）。
       */
      matcher: "/ecpay/logistics/*",
      method: ["POST"],
      middlewares: [urlencoded({ extended: false })],
    },
    {
      // 簽章是對原始內容算的，要保留還沒解析過的 body（req.rawBody）才驗得過
      matcher: "/hooks/resend",
      method: ["POST"],
      bodyParser: { preserveRawBody: true },
    },
    {
      // OAuth token/revoke 是 application/x-www-form-urlencoded（照 RFC
      // 6749/7009 規範），同樣需要 urlencoded() 才能讀到 req.body。
      matcher: "/oauth/token",
      method: ["POST"],
      middlewares: [urlencoded({ extended: false }), oauthRateLimit],
    },
    {
      matcher: "/oauth/revoke",
      method: ["POST"],
      middlewares: [urlencoded({ extended: false }), oauthRateLimit],
    },
    {
      matcher: "/oauth/authorize",
      method: ["GET"],
      middlewares: [oauthRateLimit],
    },
    {
      matcher: "/oauth/register",
      method: ["POST"],
      middlewares: [oauthRateLimit],
    },
    {
      matcher: "/mcp",
      method: ["POST"],
      middlewares: [mcpRateLimit],
    },
    {
      matcher: "/store/order-transfer/lookup",
      method: ["POST"],
      middlewares: [orderTransferLookupRateLimit],
    },
    {
      matcher: "/store/order-status/lookup",
      method: ["POST"],
      middlewares: [orderStatusLookupRateLimit],
    },
    {
      matcher: "/store/coupon-wallet/claim",
      method: ["POST"],
      middlewares: [couponClaimRateLimit],
    },
    {
      /**
       * Medusa 內建的 multer 先跑，這裡拿到的是已經在記憶體裡的檔案；
       * 先把 iPhone 的 HEIC 轉成 JPG（Chrome 顯示不出來），再依全站上限
       * 壓成適合網頁的大小，之後的存檔流程完全不用改。
       */
      matcher: "/admin/uploads",
      method: ["POST"],
      middlewares: [prepareImageUploads],
    },
    {
      /**
       * Medusa 2.24 起，Store API 只回傳官方清單上的欄位，其他的會默默拿掉，
       * 不會報錯。對外訂單編號（order_code）存在訂單的 metadata，少了這條
       * 前台的訂單頁就看不到編號。
       *
       * 這條不能寫 method：寫了之後規則不會生效。
       */
      matcher: "/store/orders/:id",
      middlewares: [allowFields("metadata")],
    },
  ],
})
