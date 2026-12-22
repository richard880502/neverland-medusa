"use client"

import { useState } from "react"
import { HttpTypes } from "@medusajs/types"

type ProductTabsProps = {
  product: HttpTypes.StoreProduct
  /** Already sanitized on the server (see sanitizeHtml). */
  descriptionHtml?: string
}

const DESCRIPTION_CLASSES = [
  // 置中、14px、行高 1.8，圖片填滿內容寬
  // whitespace-normal：不繼承 Plasmic 外層的 pre-wrap（原因見 product-info 的 introClass）
  "whitespace-normal text-center text-[14px] leading-[1.8] text-[#202020] break-words [&_img]:w-full",
  "[&_h1]:text-xl [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:my-3",
  "[&_h3]:text-lg [&_h4]:text-base [&_h5]:text-base [&_h5]:my-1 [&_h6]:text-base",
  "[&_p]:my-2 [&_hr]:my-6 [&_hr]:border-ui-border-base",
  "[&_a]:underline [&_img]:mx-auto [&_img]:block [&_img]:h-auto [&_img]:max-w-full [&_img]:my-4",
  "[&_table]:w-full [&_table]:my-4 [&_td]:border [&_td]:border-ui-border-base [&_td]:px-2 [&_td]:py-1",
  "[&_th]:border [&_th]:border-ui-border-base [&_th]:px-2 [&_th]:py-1",
  "[&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_ul]:text-left [&_ol]:text-left",
].join(" ")

const ProductTabs = ({ product, descriptionHtml }: ProductTabsProps) => {
  // 只有有選項值的商品才顯示額外資訊
  const options = (product.options ?? []).filter(
    (option) => (option.values?.length ?? 0) > 0
  )
  // 說明的文字部分已經在右欄（商品介紹）顯示，沒有 description_html 時右欄也會
  // 顯示 product.description，所以分頁只放 buildDescriptionHtml 拆出來的後半段，
  // 是空的就不顯示「描述」分頁，避免同一段文字出現兩次。
  const hasDescription = Boolean(descriptionHtml?.trim())
  const hasAdditionalInfo = options.length > 0

  const [activeTab, setActiveTab] = useState<string>(
    hasDescription ? "description" : "additional"
  )

  const tabs = [
    ...(hasDescription ? [{ id: "description", label: "描述" }] : []),
    ...(hasAdditionalInfo ? [{ id: "additional", label: "額外資訊" }] : []),
  ]

  if (!tabs.length) {
    return null
  }

  return (
    <div className="w-full">
      {/* 分頁列，上方 1px 分隔線 */}
      <div className="border-t border-[#e6e6e6] pt-0">
        <div className="flex justify-center">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id

            return (
              <button
                key={tab.id}
                id={`tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
                className={`mx-[10px] px-1 py-[10px] text-[13px] border-b-2 ${
                  isActive
                    ? "text-[#333] border-[#4e3c2f]"
                    : "text-[#777] border-transparent"
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      {activeTab === "description" && hasDescription && (
        <div
          role="tabpanel"
          id="panel-description"
          aria-labelledby="tab-description"
          className="mt-[30px]"
        >
          <div
            className={DESCRIPTION_CLASSES}
            data-testid="product-description-html"
            dangerouslySetInnerHTML={{ __html: descriptionHtml as string }}
          />
        </div>
      )}

      {activeTab === "additional" && hasAdditionalInfo && (
        <div
          role="tabpanel"
          id="panel-additional"
          aria-labelledby="tab-additional"
          className="mt-[30px]"
        >
          <table className="w-full text-[13px]">
            <tbody>
              {options.map((option) => (
                <tr key={option.id} className="border-b border-[#e6e6e6]">
                  <th
                    style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
                    className="w-[150px] p-3 text-left align-top font-semibold bg-[#fafafa]"
                  >
                    {option.title}
                  </th>
                  <td className="p-3 italic">
                    {option.values?.map((value) => value.value).join(", ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default ProductTabs
