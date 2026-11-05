import { Metadata } from "next"
import type { Data } from "@puckeditor/core"
import { Render, resolveAllData } from "@puckeditor/core/rsc"

import { sdk } from "@lib/config"
import {
  puckConfig,
  DEFAULT_HOME_DATA,
  type PuckComponents,
} from "@lib/puck/config"
import { listRegions } from "@lib/data/regions"
import { toJsonLd } from "@lib/util/product-structured-data"
import { getSiteOrigin, listCountryCodes, STORE_NAME } from "@lib/util/site"
import { buildRegionsReturnPolicies } from "@lib/util/store-policies"

export const dynamic = "force-static"
export const revalidate = 60

export async function generateMetadata(props: {
  params: Promise<{ countryCode: string }>
}): Promise<Metadata> {
  const { countryCode } = await props.params
  const [origin, regions] = await Promise.all([getSiteOrigin(), listRegions()])

  return {
    title: STORE_NAME,
    description: "Neverland",
    alternates: {
      canonical: `${origin}/${countryCode}`,
      languages: {
        ...Object.fromEntries(
          listCountryCodes(regions).map((code) => [
            `en-${code.toUpperCase()}`,
            `${origin}/${code}`,
          ])
        ),
        "x-default": origin,
      },
    },
  }
}

export default async function Home(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params

  const [origin, regions] = await Promise.all([getSiteOrigin(), listRegions()])
  const homeUrl = `${origin}/${countryCode}`
  const returnPolicies = buildRegionsReturnPolicies(regions)
  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: STORE_NAME,
      url: origin,
      ...(returnPolicies.length
        ? { hasMerchantReturnPolicy: returnPolicies }
        : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: STORE_NAME,
      url: homeUrl,
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${homeUrl}/search?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
  ]

  // The homepage body is fully editable via the Puck drag-and-drop editor
  // (/editor) - falls back to DEFAULT_HOME_DATA (today's Hero + five
  // category rails) until someone publishes a layout for the first time.
  type HomeData = Data<PuckComponents>

  const pageContent = await sdk.client
    .fetch<{ slug: string; data: HomeData | null }>(
      "/store/page-content/home",
      {
        method: "GET",
        next: { revalidate },
      }
    )
    .catch(() => null)

  const puckData =
    pageContent?.data ?? (DEFAULT_HOME_DATA as unknown as HomeData)
  const resolvedData = await resolveAllData<PuckComponents>(
    puckData,
    puckConfig
  )

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLd(structuredData) }}
      />
      <Render config={puckConfig} data={resolvedData} />
    </>
  )
}
