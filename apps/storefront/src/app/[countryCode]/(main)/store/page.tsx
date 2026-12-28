import { notFound } from "next/navigation"

import { getRegion } from "@lib/data/regions"
import { createPageMetadata } from "@lib/util/canonical"
import { parseOptionValueIds } from "@lib/util/product-option-filters"
import StoreTemplate from "@modules/store/templates"
import { SortOptions } from "@modules/store/components/refinement-list/sort-products"
import { getPlasmicLayout } from "@lib/plasmic/get-plasmic-layout"
import PlasmicClientRoot from "../../../../components/plasmic/PlasmicClientRoot"
import { prefetchProductListing } from "@lib/plasmic/prefetch-product-listing"

export const generateMetadata = createPageMetadata("/store", {
  title: "商店 - Neverland",
  description:
    "Neverland 官方商店的全部商品，包含上衣、外套、長褲，以及帽子、包款、戒指等配件，也有選品品牌 Shao 的牛仔褲與西裝褲。",
})

// 跟首頁、商品頁同一套快取規則：force-static + 60 秒 revalidate，Plasmic
// 剛發布的新設計或商品異動，最慢約 60 秒後就會更新。force-static 下
// searchParams 恆為空，所以 Plasmic 抓不到時走的非 Plasmic 備援
// （StoreTemplate，只在 Plasmic 連不上時使用）一律顯示預設排序與第 1 頁。
export const dynamic = "force-static"
export const revalidate = 60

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
  const [plasmicData, listing] = await Promise.all([
    getPlasmicLayout("/product-listing"),
    prefetchProductListing(""),
  ])

  if (plasmicData) {
    const pageMeta = plasmicData.entryCompMetas[0]
    return (
      <PlasmicClientRoot
        prefetchedData={plasmicData}
        componentName={pageMeta.displayName}
        prefetchedQueryData={listing}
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
