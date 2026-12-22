import { Metadata } from "next"
import { notFound } from "next/navigation"

import { getCategoryByHandle } from "@lib/data/categories"
import CategoryTemplate from "@modules/categories/templates"
import { SortOptions } from "@modules/store/components/refinement-list/sort-products"
import { parseOptionValueIds } from "@lib/util/product-option-filters"
import { getPageUrl } from "@lib/util/canonical"
import { getPlasmicLayout } from "@lib/plasmic/get-plasmic-layout"
import { decodeHandleSegments } from "@lib/util/decode-handle"
import { prefetchProductListing } from "@lib/plasmic/prefetch-product-listing"
import PlasmicClientRoot from "../../../../../components/plasmic/PlasmicClientRoot"

// 跟 /store 同一套快取規則：force-static + 60 秒 revalidate，商品或
// Plasmic 設計變動最慢約 60 秒後更新。
export const dynamic = "force-static"
export const revalidate = 60

type Props = {
  params: Promise<{ category: string[]; countryCode: string }>
  searchParams: Promise<
    Record<string, string | string[] | undefined> & {
      sortBy?: SortOptions
      page?: string
      optionValueIds?: string | string[]
    }
  >
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params
  try {
    const productCategory = await getCategoryByHandle(params.category)

    // 正式站分類頁的 <title> 就是頁面大標（存在 metadata.page_title）
    const pageTitle = productCategory.metadata?.page_title
    const title =
      typeof pageTitle === "string" && pageTitle
        ? pageTitle
        : productCategory.name + " | Neverland"

    const description = productCategory.description ?? `${title} category.`

    return {
      title,
      description,
      alternates: {
        canonical: await getPageUrl(
          params.countryCode,
          `/categories/${params.category.join("/")}`
        ),
      },
    }
  } catch {
    notFound()
  }
}

export default async function CategoryPage(props: Props) {
  const searchParams = await props.searchParams
  const params = await props.params
  const { sortBy, page } = searchParams
  const optionValueIds = parseOptionValueIds(searchParams)

  const productCategory = await getCategoryByHandle(params.category)

  if (!productCategory) {
    notFound()
  }

  // 商品列表版面交給 Plasmic Studio 設計，跟首頁同一套做法：單一共用的
  // Plasmic 頁面（固定虛擬路徑，不是真的網址），ProductListingGrid 這個
  // code component 會自己從網址抓分類 handle，所以每個分類都共用這一份設計。
  const handle = decodeHandleSegments(params.category).join("/")
  const [plasmicData, listing] = await Promise.all([
    getPlasmicLayout("/product-listing"),
    prefetchProductListing(handle),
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
    <CategoryTemplate
      category={productCategory}
      sortBy={sortBy}
      page={page}
      countryCode={params.countryCode}
      optionValueIds={optionValueIds}
    />
  )
}
