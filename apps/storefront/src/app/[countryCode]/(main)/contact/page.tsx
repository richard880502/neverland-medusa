import { createPageMetadata } from "@lib/util/canonical"
import { INSTAGRAM_HANDLE, INSTAGRAM_URL, STORE_NAME } from "@lib/util/site"
import { PolicyPage } from "@modules/policies/templates"

export const dynamic = "force-static"
export const revalidate = 60

export const generateMetadata = createPageMetadata("/contact", {
  title: "聯絡我們",
  description: `如何聯絡 ${STORE_NAME}。`,
})

export default function ContactPage() {
  return (
    <PolicyPage title="聯絡我們">
      <p>
        對訂單、運送或退換貨有任何問題？請聯絡 {STORE_NAME}{" "}
        客服，並附上您的訂單編號。
      </p>
      <ul className="list-disc pl-5">
        <li>
          E-mail：
          <a
            href="mailto:neverland1332@gmail.com"
            aria-label="E-mail neverland1332@gmail.com"
          >
            neverland1332@gmail.com
          </a>
        </li>
        <li>客服時間：週一至週六 10:00–18:00</li>
        <li>
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noreferrer"
            aria-label={`Instagram 私訊：@${INSTAGRAM_HANDLE}`}
          >
            Instagram 私訊：@{INSTAGRAM_HANDLE}
          </a>
        </li>
      </ul>
    </PolicyPage>
  )
}
