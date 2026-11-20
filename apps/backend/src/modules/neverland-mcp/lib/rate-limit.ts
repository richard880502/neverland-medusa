import Redis from "ioredis"

import { getClientIp } from "./client-ip"

import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

/**
 * /mcp 跟 /oauth/* 的簡單固定窗口 rate limit，重用 medusa-config.ts 已經
 * 設定好的同一個 Redis（REDIS_URL）——不是另外接一套 rate limit 服務。
 *
 * 故意用最簡單的 INCR + EXPIRE 固定窗口算法，不是滑動窗口：這幾個端點
 * 現在的流量還很小，滑動窗口的精確度在這個規模下換不到實際好處，先用
 * 最少程式碼把「擋掉離譜的洪水式呼叫」這個底線做到就好。
 */
let redisClient: Redis | null = null

function getRedisClient(): Redis {
  if (!redisClient) {
    redisClient = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379")
  }
  return redisClient
}

export function createRateLimitMiddleware(options: {
  keyPrefix: string
  windowMs: number
  max: number
}) {
  return async (
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction
  ): Promise<void> => {
    try {
      const redis = getRedisClient()
      const key = `${options.keyPrefix}:${getClientIp(req)}`

      const count = await redis.incr(key)
      if (count === 1) {
        await redis.expire(key, Math.ceil(options.windowMs / 1000))
      }

      if (count > options.max) {
        res.status(429).json({ error: "rate_limited" })
        return
      }
    } catch {
      // Redis 連不到不該讓這個端點整個掛掉——rate limit 是額外的保護，
      // 不是核心功能，寧可暫時不限速，也不要因為這個而擋住正常請求。
    }

    next()
  }
}
