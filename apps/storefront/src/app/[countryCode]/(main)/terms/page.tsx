import { createPageMetadata } from "@lib/util/canonical"
import { STORE_NAME } from "@lib/util/site"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { PolicyPage } from "@modules/policies/templates"

export const dynamic = "force-static"
export const revalidate = 60

export const generateMetadata = createPageMetadata("/terms", {
  title: "購物須知",
  description: `${STORE_NAME} 購物須知：下單前確認、七日鑑賞期及收貨後的聯絡方式。`,
})

export default function TermsPage() {
  return (
    <PolicyPage title="購物須知">
      <h2 className="text-large-semi mt-4">下單前</h2>
      <p>請確認商品款式、尺寸、數量和收件資訊。選擇超商取貨時，請確認取貨門市。</p>
      <h2 className="text-large-semi mt-4">收到商品後</h2>
      <p>
        請核對商品、數量及配件。若有錯寄、缺件或瑕疵，請保留商品及包裝並
        <LocalizedClientLink className="underline" href="/contact">
          聯絡客服
        </LocalizedClientLink>
        ，並提供訂單編號。若有照片或開箱影片，也可一併提供，協助我們確認問題。
      </p>
      <p>
        七日鑑賞期從收到商品的次日起算。退貨方式、退款及依法適用的例外情形，請參閱
        <LocalizedClientLink className="underline" href="/returns">
          退換貨政策
        </LocalizedClientLink>
        。
      </p>
    </PolicyPage>
  )
}
