/**
 * Builds the links placed in customer emails (password reset, email
 * verification, order tracking, order transfer).
 *
 * - `STOREFRONT_URL` set  -> links point at the Next.js storefront routes
 *   (`${STOREFRONT_URL}/<region>/...`, region from `STOREFRONT_DEFAULT_REGION`,
 *   default `tw`).
 * - `STOREFRONT_URL` unset -> links keep pointing at the WordPress bridge
 *   pages (`WORDPRESS_SITE_URL`), exactly as before, so the WordPress staging
 *   site keeps working during the transition.
 */

type Env = Record<string, string | undefined>

const trimSlash = (value: string): string => value.replace(/\/+$/, "")

const enc = encodeURIComponent

const storefrontBase = (env: Env): string | null => {
  const url = env.STOREFRONT_URL?.trim()
  if (!url) {
    return null
  }
  const region = (env.STOREFRONT_DEFAULT_REGION?.trim() || "tw").replace(
    /^\/+|\/+$/g,
    ""
  )
  return `${trimSlash(url)}/${region}`
}

const wordpressBase = (env: Env): string =>
  trimSlash(env.WORDPRESS_SITE_URL ?? "")

export function buildPasswordResetLink(
  token: string,
  env: Env = process.env
): string {
  const base = storefrontBase(env)
  return base
    ? `${base}/reset-password?token=${enc(token)}`
    : `${wordpressBase(env)}/reset-password/?token=${enc(token)}`
}

export function buildVerifyEmailLink(
  code: string,
  env: Env = process.env
): string {
  const base = storefrontBase(env)
  return base
    ? `${base}/verify-account?code=${enc(code)}`
    : `${wordpressBase(env)}/verify-email/?code=${enc(code)}`
}

export function buildTrackOrderLink(
  orderCode: string,
  email: string,
  env: Env = process.env
): string {
  const base = storefrontBase(env)
  return base
    ? `${base}/track-order?order_code=${enc(orderCode)}&email=${enc(email)}`
    : `${wordpressBase(env)}/track-order/?nvmd_order_code=${enc(
        orderCode
      )}&nvmd_order_email=${enc(email)}`
}

export function buildAcceptOrderTransferLink(
  orderId: string,
  token: string,
  env: Env = process.env
): string {
  const base = storefrontBase(env)
  return base
    ? `${base}/order/${enc(orderId)}/transfer/${enc(token)}`
    : `${wordpressBase(env)}/accept-order-transfer/?order_id=${enc(
        orderId
      )}&token=${enc(token)}`
}
