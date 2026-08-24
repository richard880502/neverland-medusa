import { defineMiddlewares } from "@medusajs/framework/http"
import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { urlencoded } from "express"

import { setEcpayRuntimeConfig } from "../modules/ecpay-payment/lib/runtime-config"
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

export default defineMiddlewares({
  routes: [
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
  ],
})
