import { Metadata } from "next"
import { notFound } from "next/navigation"

import { listProducts } from "@lib/data/products"
import { getRegion } from "@lib/data/regions"
import { normalizeSearchQuery, SEARCH_RESULT_LIMIT } from "@lib/util/search"
import ProductPreview from "@modules/products/components/product-preview"
import SearchForm from "@modules/search/components/search-form"

type Props = {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<{ q?: string | string[] }>
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const query = normalizeSearchQuery((await props.searchParams).q)
  return {
    title: query ? `「${query}」的搜尋結果 - Neverland` : "搜尋 - Neverland",
    robots: { index: false, follow: true },
  }
}

export default async function SearchPage(props: Props) {
  const { countryCode } = await props.params
  const query = normalizeSearchQuery((await props.searchParams).q)

  const region = await getRegion(countryCode)
  if (!region) {
    notFound()
  }

  const { response } = query
    ? await listProducts({
        countryCode,
        queryParams: { q: query, limit: SEARCH_RESULT_LIMIT },
      })
    : { response: { products: [], count: 0 } }

  return (
    <div className="content-container py-6" data-testid="search-container">
      <h1 className="text-2xl-semi mb-6 text-center">
        {query ? `「${query}」的搜尋結果` : "搜尋商品"}
      </h1>
      <SearchForm countryCode={countryCode} defaultValue={query} className="mx-auto mb-8 max-w-xl" />
      {query && (
        <p className="text-small-regular text-ui-fg-subtle mb-6 text-center">
          共找到 {response.count} 件商品
        </p>
      )}
      {query && response.products.length === 0 ? (
        <p className="text-ui-fg-subtle text-center">
          找不到符合的商品，請換個關鍵字試試。
        </p>
      ) : (
        <ul
          className="grid grid-cols-2 w-full small:grid-cols-3 gap-x-6 gap-y-8"
          data-testid="search-results"
        >
          {response.products.map((product) => (
            <li key={product.id}>
              <ProductPreview product={product} region={region} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
