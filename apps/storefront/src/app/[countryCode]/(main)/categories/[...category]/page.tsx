import { Metadata } from "next"
import { notFound } from "next/navigation"

import { getCategoryByHandle } from "@lib/data/categories"
import CategoryTemplate from "@modules/categories/templates"
import { SortOptions } from "@modules/store/components/refinement-list/sort-products"
import { parseOptionValueIds } from "@lib/util/product-option-filters"
import { getSiteOrigin } from "@lib/util/site"
import { PLASMIC } from "@lib/plasmic/plasmic-init"
import PlasmicClientRoot from "../../../../../components/plasmic/PlasmicClientRoot"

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

    const origin = await getSiteOrigin()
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
        canonical: `${origin}/${params.countryCode}/categories/${params.category.join("/")}`,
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
    <CategoryTemplate
      category={productCategory}
      sortBy={sortBy}
      page={page}
      countryCode={params.countryCode}
      optionValueIds={optionValueIds}
    />
  )
}
