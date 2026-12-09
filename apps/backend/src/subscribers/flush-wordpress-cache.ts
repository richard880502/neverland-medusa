import type { Logger } from "@medusajs/framework/types"
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/**
 * WordPress caches Medusa Store API responses for `cache_ttl` seconds
 * (default 300s, see the bridge plugin's class-medusa-client.php) so the
 * storefront doesn't hit Medusa on every page view. Until now the only way
 * to clear it early was a manual "flush cache now" button on the WordPress
 * settings page — an admin changing a price or publishing a product here
 * had no way to make that show up on the storefront faster than the TTL.
 *
 * This subscribes to the product/category/inventory events that actually
 * change what a customer sees, and pings the WordPress REST endpoint added
 * alongside this (`includes/class-cache-flush-endpoint.php`) to clear its
 * cache immediately. Deliberately NOT a Medusa workflow: this is a
 * fire-and-forget side effect with nothing to compose, retry, or roll back
 * — a plain subscriber with a try/catch is a better fit than the workflow
 * engine's ceremony for that.
 *
 * A miss here (an event we didn't think to subscribe to, or the HTTP call
 * failing) just means WordPress falls back to its existing 5-minute TTL —
 * not a regression, since that's exactly the behavior before this file
 * existed. So this fails silently (logged, not thrown) rather than risk
 * any of the real business workflows that also react to these same events.
 */
export default async function flushWordPressCacheHandler({
  container,
}: SubscriberArgs<unknown>) {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

  const siteUrl = process.env.WORDPRESS_SITE_URL
  const secret = process.env.NEVERLAND_CACHE_FLUSH_SECRET

  if (!siteUrl || !secret) {
    // Not configured on this environment — nothing to do, and nothing to
    // warn about on every single product edit (would be log spam on an
    // environment that simply hasn't set this up, e.g. local dev).
    return
  }

  try {
    const response = await fetch(
      `${siteUrl}/wp-json/neverland-medusa/v1/flush-cache`,
      {
        method: "POST",
        headers: { "X-Neverland-Cache-Secret": secret },
      }
    )

    if (!response.ok) {
      logger.warn(
        `[flush-wordpress-cache] WordPress 回應非 2xx（${response.status}），` +
          `這次事件觸發的快取清除可能沒有生效，前台會退回原本 5 分鐘的 TTL。`
      )
    }
  } catch (error) {
    logger.warn(
      "[flush-wordpress-cache] 呼叫 WordPress 清除快取端點失敗，" +
        `前台會退回原本 5 分鐘的 TTL：${
          error instanceof Error ? error.message : String(error)
        }`
    )
  }
}

export const config: SubscriberConfig = {
  event: [
    "product.created",
    "product.updated",
    "product.deleted",
    "product-variant.created",
    "product-variant.updated",
    "product-variant.deleted",
    "product-category.created",
    "product-category.updated",
    "product-category.deleted",
    "inventory-level.updated",
  ],
}
