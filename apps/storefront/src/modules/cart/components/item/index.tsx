"use client"

import { Table, Text, clx } from "@modules/common/components/ui"
import { updateLineItem } from "@lib/data/cart"
import { HttpTypes } from "@medusajs/types"
import ErrorMessage from "@modules/checkout/components/error-message"
import DeleteButton from "@modules/common/components/delete-button"
import LineItemOptions from "@modules/common/components/line-item-options"
import { isVariantPreorder, PREORDER_LABEL, PREORDER_SHIP_TEXT } from "@lib/util/preorder"
import LineItemPrice from "@modules/common/components/line-item-price"
import LineItemUnitPrice from "@modules/common/components/line-item-unit-price"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import Spinner from "@modules/common/icons/spinner"
import Thumbnail from "@modules/products/components/thumbnail"
import { useState } from "react"

type ItemProps = {
  item: HttpTypes.StoreCartLineItem
  type?: "full" | "preview"
  currencyCode: string
}

const Item = ({ item, type = "full", currencyCode }: ItemProps) => {
  const [updating, setUpdating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const changeQuantity = async (quantity: number) => {
    setError(null)
    setUpdating(true)

    await updateLineItem({
      lineId: item.id,
      quantity,
    })
      .catch((err) => {
        setError(err.message)
      })
      .finally(() => {
        setUpdating(false)
      })
  }

  // TODO: Update this to grab the actual max inventory
  const maxQtyFromInventory = 10
  const maxQuantity = item.variant?.manage_inventory ? 10 : maxQtyFromInventory

  const isPreview = type === "preview"

  return (
    <Table.Row
      className={clx("w-full", {
        // 行動版卡片、桌面版表格列
        "flex flex-wrap items-center border-b border-[#e6e6e6] py-4 text-[13px] small:table-row small:h-[88px] small:py-0":
          !isPreview,
      })}
      data-testid="product-row"
    >
      {!isPreview && (
        <Table.Cell className="order-6 w-[40px] !p-0 align-middle small:order-none small:table-cell small:!pl-0">
          <DeleteButton
            id={item.id}
            data-testid="product-delete-button"
            className="justify-start [&>button]:h-[22px] [&>button]:w-[22px] [&>button]:justify-center [&>button]:rounded-full [&>button]:border [&>button]:border-[#ccc] [&>button]:text-[#999] [&>button]:hover:text-[#333] [&_svg]:hidden"
          >
            <span className="text-[13px] leading-none">×</span>
          </DeleteButton>
        </Table.Cell>
      )}

      <Table.Cell
        className={clx("align-middle", {
          "!pl-0 p-4 w-24": isPreview,
          "order-1 w-[56px] shrink-0 !p-0 small:order-none small:table-cell small:w-[80px]":
            !isPreview,
        })}
      >
        <LocalizedClientLink
          href={`/products/${item.product_handle}`}
          className={clx("flex", {
            "w-16": isPreview,
            "w-[56px] shrink-0": !isPreview,
          })}
        >
          <Thumbnail
            thumbnail={item.thumbnail}
            images={item.variant?.product?.images}
            size="square"
          />
        </LocalizedClientLink>
      </Table.Cell>

      <Table.Cell
        className={clx("text-left", {
          "order-2 min-w-0 flex-1 !p-0 pl-3 small:order-none small:table-cell small:pl-4":
            !isPreview,
        })}
      >
        {isPreview ? (
          <>
            <Text
              className="txt-medium-plus text-ui-fg-base"
              data-testid="product-title"
            >
              {item.product_title}
            </Text>
            <LineItemOptions
              variant={item.variant}
              data-testid="product-variant"
            />
            {isVariantPreorder(item.variant) && (
              <Text
                className="txt-small text-ui-fg-subtle"
                data-testid="product-preorder"
              >
                {PREORDER_LABEL}｜{PREORDER_SHIP_TEXT}
              </Text>
            )}
          </>
        ) : (
          <div className="flex flex-wrap items-baseline gap-x-1 text-[13px] leading-[1.4]">
            <span data-testid="product-title" className="text-[#333]">
              <LocalizedClientLink
                href={`/products/${item.product_handle}`}
                className="text-[#333] hover:text-black"
              >
                {item.product_title}
              </LocalizedClientLink>
            </span>
            {item.variant?.title && (
              <span className="text-[#606060]">–</span>
            )}
            <LineItemOptions
              variant={item.variant}
              data-testid="product-variant"
            />
            {isVariantPreorder(item.variant) && (
              <span
                className="basis-full text-[12px] text-[#606060]"
                data-testid="product-preorder"
              >
                {PREORDER_LABEL}｜{PREORDER_SHIP_TEXT}
              </span>
            )}
          </div>
        )}
      </Table.Cell>

      {!isPreview && (
        <Table.Cell className="order-3 w-full !p-0 pl-[68px] align-middle small:order-none small:table-cell small:w-[110px] small:pl-4">
          <span className="text-[13px] text-[#4e3c2f] [&_span]:text-[#4e3c2f]">
            <LineItemUnitPrice
              item={item}
              style="tight"
              currencyCode={currencyCode}
            />
          </span>
        </Table.Cell>
      )}

      {!isPreview && (
        <Table.Cell className="order-4 w-[92px] !p-0 align-middle small:order-none small:table-cell small:w-[120px]">
          <div className="flex items-center gap-2">
            <div
              className="flex h-[30px] w-[92px] items-center border border-[#e6e6e6]"
              data-testid="product-select-button"
            >
              <button
                type="button"
                aria-label="減少數量"
                disabled={item.quantity <= 1 || updating}
                onClick={() => changeQuantity(item.quantity - 1)}
                className="h-full w-[30px] text-[16px] leading-none text-[#606060] hover:text-[#333] disabled:text-[#aaaaaa]"
              >
                −
              </button>
              <span className="flex-1 text-center text-[13px] text-[#202020]">
                {item.quantity}
              </span>
              <button
                type="button"
                aria-label="增加數量"
                disabled={item.quantity >= maxQuantity || updating}
                onClick={() => changeQuantity(item.quantity + 1)}
                className="h-full w-[30px] text-[16px] leading-none text-[#606060] hover:text-[#333] disabled:text-[#aaaaaa]"
              >
                ＋
              </button>
            </div>
            {updating && <Spinner />}
          </div>
          <ErrorMessage error={error} data-testid="product-error-message" />
        </Table.Cell>
      )}

      <Table.Cell
        className={clx("!pr-0 text-right", {
          "order-5 ml-auto !p-0 align-middle small:order-none small:table-cell small:ml-0":
            !isPreview,
        })}
      >
        <span
          className={clx({
            "flex flex-col items-end h-full justify-center": isPreview,
          })}
        >
          {isPreview && (
            <span className="flex gap-x-1 ">
              <Text className="text-ui-fg-muted">{item.quantity}x </Text>
              <LineItemUnitPrice
                item={item}
                style="tight"
                currencyCode={currencyCode}
              />
            </span>
          )}
          <LineItemPrice
            item={item}
            style="tight"
            currencyCode={currencyCode}
          />
        </span>
      </Table.Cell>
    </Table.Row>
  )
}

export default Item
