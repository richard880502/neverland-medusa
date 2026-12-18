import { HttpTypes } from "@medusajs/types"
import { NextRequest, NextResponse } from "next/server"
import {
  LEGACY_PRODUCT_FALLBACK,
  resolveLegacyRedirect,
} from "@lib/util/legacy-redirects"

const BACKEND_URL = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL
const PUBLISHABLE_API_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY
const DEFAULT_REGION = process.env.NEXT_PUBLIC_DEFAULT_REGION || "dk"

const regionMapCache = {
  regionMap: new Map<string, HttpTypes.StoreRegion>(),
  regionMapUpdated: Date.now(),
}

async function getRegionMap(cacheId: string) {
  const { regionMap, regionMapUpdated } = regionMapCache

  if (!BACKEND_URL) {
    throw new Error(
      "Middleware.ts: Error fetching regions. Did you set up regions in your Medusa Admin and define a NEXT_PUBLIC_MEDUSA_BACKEND_URL environment variable."
    )
  }

  if (
    !regionMap.keys().next().value ||
    regionMapUpdated < Date.now() - 3600 * 1000
  ) {
    // Fetch regions from Medusa. We can't use the JS client here because middleware is running on Edge and the client needs a Node environment.
    const response = await fetch(`${BACKEND_URL}/store/regions`, {
      method: "GET",
      headers: {
        "x-publishable-api-key": PUBLISHABLE_API_KEY!,
      },
      next: {
        revalidate: 3600,
        tags: [`regions-${cacheId}`],
      },
      cache: "force-cache",
    })

    if (!response.ok) {
      throw new Error(`Backend returned ${response.status}`)
    }

    const json = await response.json()

    const { regions } = json

    if (!regions?.length) {
      return new Map<string, HttpTypes.StoreRegion>()
    }

    // Create a map of country codes to regions.
    regions.forEach((region: HttpTypes.StoreRegion) => {
      region.countries?.forEach((c) => {
        regionMapCache.regionMap.set(c.iso_2 ?? "", region)
      })
    })

    regionMapCache.regionMapUpdated = Date.now()
  }

  return regionMapCache.regionMap
}

/**
 * Resolves the country code from the URL, falling back to the store default.
 * Not IP-based, so crawlers and AI agents get a stable redirect.
 */
async function getCountryCode(
  request: NextRequest,
  regionMap: Map<string, HttpTypes.StoreRegion | number>
) {
  let countryCode

  const urlCountryCode = request.nextUrl.pathname.split("/")[1]?.toLowerCase()

  if (urlCountryCode && regionMap.has(urlCountryCode)) {
    countryCode = urlCountryCode
  } else if (regionMap.has(DEFAULT_REGION)) {
    countryCode = DEFAULT_REGION
  } else if (regionMap.keys().next().value) {
    countryCode = regionMap.keys().next().value
  }

  return countryCode
}

const PRODUCT_MAP_TTL_MS = 300 * 1000
const productSlugCache: {
  map: Map<string, string>
  handles: Set<string>
  updated: number
} = { map: new Map(), handles: new Set(), updated: 0 }

/** wp_slug (lowercased, decoded) -> Medusa handle, cached for 5 minutes. */
async function getProductSlugMap() {
  if (productSlugCache.updated > Date.now() - PRODUCT_MAP_TTL_MS) {
    return productSlugCache
  }
  const map = new Map<string, string>()
  const handles = new Set<string>()
  const limit = 100
  for (let offset = 0; ; offset += limit) {
    const response = await fetch(
      `${BACKEND_URL}/store/products?limit=${limit}&offset=${offset}&fields=handle,%2Bmetadata`,
      {
        headers: { "x-publishable-api-key": PUBLISHABLE_API_KEY! },
        next: { revalidate: 300, tags: ["legacy-product-slugs"] },
      }
    )
    if (!response.ok) {
      throw new Error(`Backend returned ${response.status}`)
    }
    const { products, count } = (await response.json()) as {
      products: { handle: string; metadata?: Record<string, unknown> | null }[]
      count: number
    }
    for (const product of products) {
      const slug = product.metadata?.wp_slug
      if (typeof slug === "string" && slug) {
        map.set(slug.toLowerCase(), product.handle)
      }
      handles.add(product.handle.toLowerCase())
    }
    if (offset + limit >= count || !products.length) {
      break
    }
  }
  productSlugCache.map = map
  productSlugCache.handles = handles
  productSlugCache.updated = Date.now()
  return productSlugCache
}

/** 301 from an old WooCommerce/WordPress URL, or null if the path is not legacy. */
async function legacyRedirect(request: NextRequest) {
  const { pathname, searchParams, origin } = request.nextUrl
  const legacy = resolveLegacyRedirect(pathname, searchParams)
  if (!legacy) {
    return null
  }
  const country = DEFAULT_REGION.toLowerCase()

  if (legacy.type === "path") {
    return NextResponse.redirect(`${origin}/${country}${legacy.path}`, 301)
  }

  try {
    const { map, handles } = await getProductSlugMap()
    const handle =
      map.get(legacy.slug) ?? (handles.has(legacy.slug) ? legacy.slug : undefined)
    if (handle) {
      return NextResponse.redirect(
        `${origin}/${country}/products/${encodeURIComponent(handle)}`,
        301
      )
    }
    const category = LEGACY_PRODUCT_FALLBACK[legacy.slug]
    const fallback = category
      ? `/categories/${encodeURIComponent(category)}`
      : "/store"
    return NextResponse.redirect(`${origin}/${country}${fallback}`, 301)
  } catch {
    // Backend hiccup: do not cache a wrong permanent answer.
    return NextResponse.redirect(`${origin}/${country}/store`, 302)
  }
}

/**
 * Middleware to handle region selection and onboarding status.
 */
export async function middleware(request: NextRequest) {
  // Legacy WooCommerce URLs first, before the country prefix is added.
  const legacy = await legacyRedirect(request)
  if (legacy) {
    return legacy
  }

  if (request.nextUrl.pathname.includes(".")) {
    return NextResponse.next()
  }

  const cacheIdCookie = request.cookies.get("_medusa_cache_id")
  const cacheId = cacheIdCookie?.value || crypto.randomUUID()

  const regionMap = await getRegionMap(cacheId)
  const countryCode = await getCountryCode(request, regionMap)

  // if the country code is available, use it, otherwise use the default region
  const country = countryCode || DEFAULT_REGION
  const firstPathSegment = request.nextUrl.pathname.split("/")[1]?.toLowerCase()
  const urlHasCountry = firstPathSegment === country.toLowerCase()

  // Serve the default region at "/" instead of redirecting, so agents and
  // crawlers get the storefront content directly from the root URL.
  if (urlHasCountry || request.nextUrl.pathname === "/") {
    const response = urlHasCountry
      ? NextResponse.next()
      : NextResponse.rewrite(new URL(`/${country}`, request.url))
    if (!cacheIdCookie) {
      response.cookies.set("_medusa_cache_id", cacheId, {
        maxAge: 60 * 60 * 24,
      })
    }
    return response
  }

  // If the URL doesn't have the country, redirect to it. Permanent (301):
  // with a temporary redirect Google keeps the unprefixed URL (e.g. /store)
  // as the canonical and refuses to index /tw/store.
  const redirectPath =
    request.nextUrl.pathname === "/" ? "" : request.nextUrl.pathname
  const queryString = request.nextUrl.search || ""
  const redirectUrl = `${request.nextUrl.origin}/${country}${redirectPath}${queryString}`

  return NextResponse.redirect(redirectUrl, 301)
}

export const config = {
  matcher: [
    "/((?!api|ucp|feeds|buy|editor|plasmic-host|plasmic-demo|_next/static|_next/image|favicon.ico|images|assets|png|svg|jpg|jpeg|gif|webp).*)",
  ],
}
