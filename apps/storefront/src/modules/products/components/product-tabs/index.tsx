"use client"

import Back from "@modules/common/icons/back"
import FastDelivery from "@modules/common/icons/fast-delivery"
import Refresh from "@modules/common/icons/refresh"

import Accordion from "./accordion"
import { HttpTypes } from "@medusajs/types"

type ProductTabsProps = {
  product: HttpTypes.StoreProduct
  /** Already sanitized on the server (see sanitizeHtml). */
  descriptionHtml?: string
}

const DESCRIPTION_CLASSES = [
  "text-center text-small-regular leading-7 py-6 break-words",
  "[&_h1]:text-xl [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:my-3",
  "[&_h3]:text-lg [&_h4]:text-base [&_h5]:text-base [&_h5]:my-1 [&_h6]:text-base",
  "[&_p]:my-2 [&_hr]:my-6 [&_hr]:border-ui-border-base",
  "[&_a]:underline [&_img]:mx-auto [&_img]:block [&_img]:h-auto [&_img]:max-w-full [&_img]:my-4",
  "[&_table]:w-full [&_table]:my-4 [&_td]:border [&_td]:border-ui-border-base [&_td]:px-2 [&_td]:py-1",
  "[&_th]:border [&_th]:border-ui-border-base [&_th]:px-2 [&_th]:py-1",
  "[&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_ul]:text-left [&_ol]:text-left",
].join(" ")

const ProductTabs = ({ product, descriptionHtml }: ProductTabsProps) => {
  const description = descriptionHtml ? (
    <div
      className={DESCRIPTION_CLASSES}
      data-testid="product-description-html"
      dangerouslySetInnerHTML={{ __html: descriptionHtml }}
    />
  ) : product.description ? (
    <p className="py-6 text-center whitespace-pre-line">{product.description}</p>
  ) : null

  const tabs = [
    ...(description ? [{ label: "描述", component: description }] : []),
    {
      label: "商品資訊",
      component: <ProductInfoTab product={product} />,
    },
    {
      label: "運送與退貨",
      component: <ShippingInfoTab />,
    },
  ]

  return (
    <div className="w-full">
      <Accordion type="multiple" defaultValue={description ? ["描述"] : []}>
        {tabs.map((tab, i) => (
          <Accordion.Item
            key={i}
            title={tab.label}
            headingSize="medium"
            value={tab.label}
          >
            {tab.component}
          </Accordion.Item>
        ))}
      </Accordion>
    </div>
  )
}

const ProductInfoTab = ({ product }: ProductTabsProps) => {
  return (
    <div className="text-small-regular py-8">
      <div className="grid grid-cols-2 gap-x-8">
        <div className="flex flex-col gap-y-4">
          <div>
            <span className="font-semibold">材質</span>
            <p>{product.material ? product.material : "-"}</p>
          </div>
          <div>
            <span className="font-semibold">產地</span>
            <p>{product.origin_country ? product.origin_country : "-"}</p>
          </div>
          <div>
            <span className="font-semibold">類型</span>
            <p>{product.type ? product.type.value : "-"}</p>
          </div>
        </div>
        <div className="flex flex-col gap-y-4">
          <div>
            <span className="font-semibold">重量</span>
            <p>{product.weight ? `${product.weight} g` : "-"}</p>
          </div>
          <div>
            <span className="font-semibold">尺寸</span>
            <p>
              {product.length && product.width && product.height
                ? `${product.length}L x ${product.width}W x ${product.height}H`
                : "-"}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

const ShippingInfoTab = () => {
  return (
    <div className="text-small-regular py-8">
      <div className="grid grid-cols-1 gap-y-8">
        <div className="flex items-start gap-x-2">
          <FastDelivery />
          <div>
            <span className="font-semibold">快速到貨</span>
            <p className="max-w-sm">
              您的包裹將於 3-5 個工作天內送達您指定的取貨門市或住家。
            </p>
          </div>
        </div>
        <div className="flex items-start gap-x-2">
          <Refresh />
          <div>
            <span className="font-semibold">簡單換貨</span>
            <p className="max-w-sm">
              尺寸不合適嗎？別擔心，我們將為您更換新品。
            </p>
          </div>
        </div>
        <div className="flex items-start gap-x-2">
          <Back />
          <div>
            <span className="font-semibold">輕鬆退貨</span>
            <p className="max-w-sm">
              退回商品即可退款，我們會盡力讓退貨過程順暢無憂。
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ProductTabs
