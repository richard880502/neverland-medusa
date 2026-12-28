import { Metadata } from "next"
import type { Data } from "@puckeditor/core"
import { Render, resolveAllData } from "@puckeditor/core/rsc"

import {
  puckConfig,
  DEFAULT_HOME_DATA,
  type PuckComponents,
} from "@lib/puck/config"
import { listRegions } from "@lib/data/regions"
import { toJsonLd } from "@lib/util/product-structured-data"
import {
  getHomePageUrl,
  getSiteOrigin,
  INSTAGRAM_URL,
  listCountryCodes,
  STORE_ALTERNATE_NAME,
  STORE_DESCRIPTION,
  STORE_NAME,
} from "@lib/util/site"
import { buildRegionsReturnPolicies } from "@lib/util/store-policies"
import { getPlasmicLayout } from "@lib/plasmic/get-plasmic-layout"
import PlasmicClientRoot from "../../../components/plasmic/PlasmicClientRoot"

export const dynamic = "force-static"
export const revalidate = 60

export async function generateMetadata(props: {
  params: Promise<{ countryCode: string }>
}): Promise<Metadata> {
  const { countryCode } = await props.params
  const [origin, regions] = await Promise.all([getSiteOrigin(), listRegions()])

  return {
    title: STORE_NAME,
    description: STORE_DESCRIPTION,
    alternates: {
      canonical: getHomePageUrl(origin, countryCode, regions),
      languages: {
        ...Object.fromEntries(
          listCountryCodes(regions).map((code) => [
            `en-${code.toUpperCase()}`,
            getHomePageUrl(origin, code, regions),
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
  const homeUrl = getHomePageUrl(origin, countryCode, regions)
  const countryUrl = `${origin}/${countryCode}`
  const returnPolicies = buildRegionsReturnPolicies(regions)
  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: STORE_NAME,
      alternateName: STORE_ALTERNATE_NAME,
      url: origin,
      sameAs: [INSTAGRAM_URL],
      ...(returnPolicies.length
        ? { hasMerchantReturnPolicy: returnPolicies }
        : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: STORE_NAME,
      alternateName: STORE_ALTERNATE_NAME,
      url: homeUrl,
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${countryUrl}/search?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
  ]

  // The homepage body is designed visually in Plasmic Studio and served
  // through the Plasmic Loader API. Falls back to the legacy Puck-based
  // DEFAULT_HOME_DATA if the Plasmic project is unreachable, so the
  // homepage never goes fully blank.
  const plasmicData = await getPlasmicLayout("/")

  if (plasmicData) {
    const pageMeta = plasmicData.entryCompMetas[0]
    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLd(structuredData) }}
        />
        <PlasmicClientRoot
          prefetchedData={plasmicData}
          componentName={pageMeta.displayName}
        />
      </>
    )
  }

  type HomeData = Data<PuckComponents>
  const resolvedData = await resolveAllData<PuckComponents>(
    DEFAULT_HOME_DATA as unknown as HomeData,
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
