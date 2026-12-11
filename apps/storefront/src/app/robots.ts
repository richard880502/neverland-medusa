import { getSiteOrigin } from "@lib/util/site"
import { IS_STAGING } from "@lib/util/site-env"
import type { MetadataRoute } from "next"

export default async function robots(): Promise<MetadataRoute.Robots> {
  if (IS_STAGING) {
    return { rules: { userAgent: "*", disallow: "/" } }
  }

  const origin = await getSiteOrigin()

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/*/cart",
        "/*/checkout",
        "/*/account",
        "/*/order/",
        "/buy/",
      ],
    },
    sitemap: `${origin}/sitemap.xml`,
  }
}
