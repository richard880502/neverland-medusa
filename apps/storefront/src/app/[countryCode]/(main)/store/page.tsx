import { notFound } from "next/navigation"

import { getRegion } from "@lib/data/regions"
import { createPageMetadata } from "@lib/util/canonical"
import { parseOptionValueIds } from "@lib/util/product-option-filters"
import StoreTemplate from "@modules/store/templates"
import { SortOptions } from "@modules/store/components/refinement-list/sort-products"
import { PLASMIC } from "@lib/plasmic/plasmic-init"
import PlasmicClientRoot from "../../../../components/plasmic/PlasmicClientRoot"

export const generateMetadata = createPageMetadata("/store", {
  title: "商店 - Neverland",
  description: "Explore all of our products.",
})

// 跟 /categories/[...category] 不同，這個路由沒有動態路由參數，Next.js
// 預設會把它當成完全靜態頁面在 build time 就算好快取——但這頁現在要看
// Plasmic 那邊有沒有發布新設計，每次請求都要重新判斷，不能被凍結成
// build time 當下的結果。
export const dynamic = "force-dynamic"

type Props = {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<
    Record<string, string | string[] | undefined> & {
      sortBy?: SortOptions
      page?: string
      optionValueIds?: string | string[]
    }
  >
}

export default async function StorePage(props: Props) {
  const { countryCode } = await props.params
  const searchParams = await props.searchParams
  const { sortBy, page } = searchParams
  const optionValueIds = parseOptionValueIds(searchParams)

  const region = await getRegion(countryCode)

  if (!region) {
    notFound()
  }

  // 跟分類頁共用同一份 Plasmic 設計（ProductListingGrid 的 categoryHandle
  // 留空就是「全部商品」），這樣在 Studio 裡只要調一次版面，/store 跟每個
  // /categories/[handle] 都會一起套用。
  const plasmicData = await PLASMIC.maybeFetchComponentData("/product-listing")

  if (plasmicData) {
    const pageMeta = plasmicData.entryCompMetas[0]
    return (
      <PlasmicClientRoot
        prefetchedData={plasmicData}
        componentName={pageMeta.displayName}
      />
    )
  }

  return (
    <StoreTemplate
      sortBy={sortBy}
      page={page}
      countryCode={countryCode}
      optionValueIds={optionValueIds}
    />
  )
}
