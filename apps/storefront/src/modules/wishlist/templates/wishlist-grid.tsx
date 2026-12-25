import type { MedusaPlasmicProduct } from "@lib/plasmic/medusa-fetch"
import { ProductCard, ProductGrid } from "../../../components/plasmic/shared"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

// 已經下架或刪除的商品不會出現在 products 裡（見 fetchProductsByIds），這裡不用另外處理。
export default function WishlistGrid({
  products,
}: {
  products: MedusaPlasmicProduct[]
}) {
  if (products.length === 0) {
    return (
      <div className="py-16 text-center" data-testid="wishlist-empty">
        <p className="text-[15px] text-[#333]">還沒有收藏的商品</p>
        <p className="mt-2 text-[13px] text-[#777]">
          逛商品時按一下愛心，就會出現在這裡。
        </p>
        <LocalizedClientLink
          href="/store"
          className="mt-6 inline-flex h-12 items-center justify-center rounded-[12px] bg-[#111] px-8 text-[15px] text-white"
        >
          去逛逛
        </LocalizedClientLink>
      </div>
    )
  }

  return (
    <div data-testid="wishlist-grid">
      <ProductGrid columns={3} gap={24} rowGap={40}>
        {products.map((product) => (
          <li key={product.id}>
            <ProductCard product={product} />
          </li>
        ))}
      </ProductGrid>
    </div>
  )
}
