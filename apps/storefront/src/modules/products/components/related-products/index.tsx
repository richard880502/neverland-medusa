import { listProducts } from "@lib/data/products"
import { getRegion } from "@lib/data/regions"
import { HttpTypes } from "@medusajs/types"
import Product from "../product-preview"

type RelatedProductsProps = {
  product: HttpTypes.StoreProduct
  countryCode: string
}

export default async function RelatedProducts({
  product,
  countryCode,
}: RelatedProductsProps) {
  const region = await getRegion(countryCode)

  if (!region) {
    return null
  }

  // 以相同分類找出相關商品
  const queryParams: HttpTypes.StoreProductListParams = {
    limit: 8,
    is_giftcard: false,
  }
  if (region?.id) {
    queryParams.region_id = region.id
  }
  const categoryIds = (product.categories ?? [])
    .map((category) => category.id)
    .filter(Boolean) as string[]
  if (categoryIds.length) {
    queryParams.category_id = categoryIds
  }

  const products = await listProducts({
    queryParams,
    countryCode,
  }).then(({ response }) => {
    return response.products
      .filter((responseProduct) => responseProduct.id !== product.id)
      .slice(0, 4)
  })

  if (!products.length) {
    return null
  }

  return (
    <div>
      <h2
        style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
        className="text-[19px] font-bold text-[#333] mb-6"
      >
        相關商品
      </h2>

      <ul className="grid grid-cols-2 small:grid-cols-3 gap-x-[30px] gap-y-[40px]">
        {products.map((relatedProduct) => (
          <li key={relatedProduct.id}>
            <Product region={region} product={relatedProduct} />
          </li>
        ))}
      </ul>
    </div>
  )
}
