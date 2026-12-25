/**
 * 商品頁右側的「我的最愛」小工具，顯示有幾位會員收藏這件商品，給店家當補貨、主打的參考。
 * 資料來自 api/admin/products/[id]/wishlist-count/route.ts。
 */

import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Container, Heading, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import type { AdminProduct, DetailWidgetProps } from "@medusajs/types"

import { sdk } from "../lib/sdk"

const ProductWishlistCountWidget = ({
  data: product,
}: DetailWidgetProps<AdminProduct>) => {
  const { data, isLoading, isError } = useQuery<{ count: number }>({
    queryKey: ["product-wishlist-count", product.id],
    queryFn: () =>
      sdk.client.fetch<{ count: number }>(
        `/admin/products/${product.id}/wishlist-count`
      ),
  })

  const count = data?.count ?? 0
  let message = `有 ${count} 位會員收藏這件商品。`

  if (isLoading) {
    message = "載入中…"
  } else if (isError) {
    message = "讀不到收藏人數，請重新整理頁面。"
  } else if (count === 0) {
    message = "還沒有會員收藏這件商品。"
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">我的最愛</Heading>
      </div>
      <div className="px-6 py-4">
        <Text size="small" className="text-ui-fg-subtle">
          {message}
        </Text>
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product.details.side.after",
})

export default ProductWishlistCountWidget
