import { Metadata } from "next"
import { notFound } from "next/navigation"
import { getWishlistProductIds } from "@lib/data/wishlist"
import { fetchProductsByIds } from "@lib/plasmic/medusa-fetch"
import AccountPageHeader from "@modules/account/components/page-header"
import WishlistGrid from "@modules/wishlist/templates/wishlist-grid"

export const metadata: Metadata = {
  title: "我的最愛 - Neverland",
  description: "您收藏的商品。",
}

export default async function Wishlist() {
  // This slot also renders for logged-out visitors (the layout shows @login
  // instead), so a failed lookup must not throw and log an error.
  const ids = await getWishlistProductIds()

  if (ids === null) {
    notFound()
  }

  const products = await fetchProductsByIds(ids)

  return (
    <div className="w-full" data-testid="wishlist-page-wrapper">
      <AccountPageHeader
        title="我的最愛"
        description="您收藏的商品。再按一次愛心就會從清單移除。"
      />
      <WishlistGrid products={products} />
    </div>
  )
}
