import { createPageMetadata } from "@lib/util/canonical"
import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from "@lib/util/site"

import { PolicyPage } from "@modules/policies/templates"

export const dynamic = "force-static"
export const revalidate = 60

export const generateMetadata = createPageMetadata("/returns", {
  title: "退換貨政策",
  description: "Neverland 退換貨規則、退貨方式與退款方式說明。",
})

export default function ReturnsPage() {
  return (
    <PolicyPage title="退換貨政策">
      <h2 className="text-large-semi mt-4">七日鑑賞期</h2>
      <p>
        自收到商品的次日起算七日，包含例假日。超商取貨以取件日為準，宅配以簽收日為準。您可在期間內以退回商品或書面通知的方式解除契約，無須說明理由，也無須負擔費用。依法適用的例外情形除外。
      </p>
      <p>
        鑑賞期供您檢查商品。請保留吊牌、原包裝、配件及贈品，並避免超出檢查所需的使用。依法屬個人衛生用品，且購買前已明確告知排除七日解除權的商品，拆封後適用該例外。商品有瑕疵或寄錯時，仍可聯絡客服處理。
      </p>
      <p>
        若收到錯寄、缺件或有瑕疵的商品，請聯絡客服。可附上照片或開箱影片，協助我們確認問題。沒有開箱影片也可提出申請。
      </p>

      <h2 className="text-large-semi mt-4">退貨方式</h2>
      <ul className="list-disc pl-5">
        <li>
          請透過官方信箱或 Instagram 聯絡客服，並提供訂單編號，以利確認退貨商品及安排取回。請依客服提供的方式寄回或交付商品。
        </li>
        <li>
          請一併退回商品的配件及隨附贈品。部分退貨涉及組合優惠或滿額贈時，客服會說明適用的原活動條件與退款金額。
        </li>
      </ul>

      <h2 className="text-large-semi mt-4">退款方式</h2>
      <p>
        依法解除契約時，我們會在取回商品或收到退回商品的次日起十五日內返還您已支付的對價。信用卡付款會辦理刷退，實際入帳時間依發卡銀行的作業為準。其他付款方式由客服聯繫確認退款方式。
      </p>

      <h2 className="text-large-semi mt-4">商品差異與瑕疵</h2>
      <ul className="list-disc pl-5">
        <li>服飾尺寸為人工平量，可能有約 2 公分的測量誤差。實物顏色也可能因螢幕設定而略有差異。</li>
        <li>牛仔商品的水洗色澤及刷破位置可能隨批次略有不同。真皮商品也可能有天然紋路或色澤差異。</li>
        <li>如果商品與頁面描述不符、影響正常使用，或您不確定是否有瑕疵，請聯絡客服確認。</li>
      </ul>
      <p>
        客服聯絡方式為{" "}
        <a className="underline" href="mailto:neverland1332@gmail.com">
          neverland1332@gmail.com
        </a>
        {" 或 "}
        <a className="underline" href={INSTAGRAM_URL}>
          Instagram @{INSTAGRAM_HANDLE}
        </a>
        。
      </p>
    </PolicyPage>
  )
}
