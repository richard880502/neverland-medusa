import { Metadata } from "next"

import { STORE_NAME } from "@lib/util/site"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { PolicyPage } from "@modules/policies/templates"

export const dynamic = "force-static"
export const revalidate = 60

export const metadata: Metadata = {
  title: "購物須知",
  description: `${STORE_NAME} 購物須知：七日鑑賞期、貼身衣物退換貨規定與開箱錄影須知。`,
}

export default function TermsPage() {
  return (
    <PolicyPage title="購物須知">
      <p>為維護雙方良好交易互動，確認購買即代表同意官網購物規則。</p>
      <p>
        七日鑑賞期計算(包含例假日)：鑑賞期非試用期，請保持商品及贈品全新狀態、勿拆除原包裝吊牌；鞋類商品需保持全新未落地、無穿著磨損痕跡。超取為取件隔日算第一天，宅配為簽收隔日算第一天，不論是否為買家本人簽收(管理員/家人等)，請務必留意。
      </p>
      <p>
        提醒您：貼身衣服（泳裝、內衣、襪子）基於個人衛生考量，售出不提供退換貨。
      </p>
      <p>
        為保障雙方權益，請您在開箱過程中務必全程錄影，以確保商品是否遺漏。寄錯、缺貨、瑕疵品請皆以「原檔清晰完整開箱影片」為依據。(從外送箱未開封的完整狀態開始拍攝才是完整錄影檔，快轉或有明顯剪輯痕跡的影片皆不在受理範圍)
      </p>
      <p>
        詳細退換貨辦法請參閱
        <LocalizedClientLink className="underline" href="/returns">
          退換貨政策
        </LocalizedClientLink>
        。
      </p>
    </PolicyPage>
  )
}
