import Redis from "ioredis"

import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/**
 * `lookup-order-status.ts` 原本的做法（`FilterableOrderProps` 不支援按
 * `metadata.order_code` 過濾，是這個專案已經查證過的技術限制——見
 * `lookup-order-for-transfer.ts` 開頭的完整說明）是：查詢一次「訂單編號
 * 日期前綴對應的整個台北日曆天」的所有訂單（含商品/付款/出貨明細），再
 * 在記憶體裡比對哪一筆的 order_code 相符。
 *
 * 這個做法的成本跟「當天訂單總數」成正比，不是跟「查詢次數」成正比——如果
 * 當天訂單量大、又剛好很多不同的人（不同 IP，不會被
 * `orderStatusLookupRateLimit` 擋到）同時查詢，會變成很多次「撈一整天
 * 訂單」的重複查詢同時打在 Postgres 上（2026-09-11 使用者提出的真實疑慮）。
 *
 * 這裡用專案已經在跑的同一顆 Redis（跟 `rate-limit.ts` 完全同一個
 * `REDIS_URL`，不是另外接一套快取服務）快取「當天 order_code → order_id」
 * 的輕量對照表（只有兩個欄位，不含商品/付款/出貨明細），TTL 5 分鐘：
 * 同一天內不管幾個人查幾筆不同訂單，只要對照表還沒過期，都不用重新撈整天
 * 的訂單，查到 id 後另外用 id 單筆撈這一筆的完整明細即可（單筆撈取比撈
 * 整天訂單再篩選便宜很多）。
 *
 * Redis 連不到就直接回傳 `null`（cache miss），呼叫端 fallback 回原本重建
 * 對照表的邏輯——跟 `rate-limit.ts` 同一個「快取是額外最佳化，不是核心
 * 功能，寧可效能退化也不要讓查詢整個掛掉」的原則。
 */

const ORDER_CODE_MAP_TTL_SECONDS = 5 * 60

let redisClient: Redis | null = null

function getRedisClient(): Redis {
  if (!redisClient) {
    redisClient = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379")
  }
  return redisClient
}

function cacheKeyFor(dayKey: string): string {
  return `order_code_map:${dayKey}`
}

/**
 * @param dayKey 訂單編號的日期前綴，例如 `"20260911"`（`NL20260911-...`
 * 去掉開頭 `NL`），單純當 Redis key 的一部分，不做任何時區換算——時區換算
 * 已經在 `getTaipeiDayWindow()` 做過，這裡拿到的字串跟那次算出的日曆天
 * 是同一個。
 */
export async function getCachedOrderCodeMap(
  dayKey: string,
): Promise<Record<string, string> | null> {
  try {
    const redis = getRedisClient()
    const cached = await redis.get(cacheKeyFor(dayKey))
    if (!cached) {
      return null
    }
    return JSON.parse(cached) as Record<string, string>
  } catch {
    return null
  }
}

async function setCachedOrderCodeMap(
  dayKey: string,
  map: Record<string, string>,
): Promise<void> {
  try {
    const redis = getRedisClient()
    await redis.set(
      cacheKeyFor(dayKey),
      JSON.stringify(map),
      "EX",
      ORDER_CODE_MAP_TTL_SECONDS,
    )
  } catch {
    // 寫入快取失敗不影響這次查詢本身已經算出來的結果，忽略即可。
  }
}

/**
 * 查快取，沒有才用 `container` 的 query 服務重建（撈這個時間窗內所有訂單
 * 的 `id`/`metadata` 兩個欄位，是原本 `lookup-order-status.ts` 撈整天訂單
 * 明細的輕量版），並寫回快取。
 */
export async function getOrCreateOrderCodeMap(
  container: { resolve: (key: string) => unknown },
  dayKey: string,
  window: { gte: Date; lt: Date },
): Promise<Record<string, string>> {
  const cached = await getCachedOrderCodeMap(dayKey)
  if (cached) {
    return cached
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY) as {
    graph: (input: unknown) => Promise<{
      data: Array<{ id: string; metadata: Record<string, unknown> | null }>
    }>
  }

  const { data: orders } = await query.graph({
    entity: "order",
    fields: ["id", "metadata"],
    filters: {
      created_at: {
        $gte: window.gte.toISOString(),
        $lt: window.lt.toISOString(),
      },
    },
  })

  const map: Record<string, string> = {}
  for (const order of orders) {
    const code = order.metadata?.order_code
    if (typeof code === "string") {
      map[code] = order.id
    }
  }

  await setCachedOrderCodeMap(dayKey, map)

  return map
}
