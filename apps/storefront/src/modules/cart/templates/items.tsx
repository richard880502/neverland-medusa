"use client"

import { FormEvent, useState } from "react"

import { applyPromotions } from "@lib/data/cart"
import repeat from "@lib/util/repeat"
import { HttpTypes } from "@medusajs/types"
import { Heading, Table } from "@modules/common/components/ui"

import Item from "@modules/cart/components/item"
import SkeletonLineItem from "@modules/skeletons/components/skeleton-line-item"
import { promotionErrorMessage } from "@lib/util/promotion-error"

type ItemsTemplateProps = {
  cart?: HttpTypes.StoreCart
}

const ItemsTemplate = ({ cart }: ItemsTemplateProps) => {
  const items = cart?.items
  const [code, setCode] = useState("")
  const [couponError, setCouponError] = useState<string | null>(null)
  const [isApplying, setIsApplying] = useState(false)

  // 套用折價券
  const applyCoupon = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const value = code.trim()
    if (!value || isApplying) return

    setIsApplying(true)
    setCouponError(null)

    const codes = (cart?.promotions ?? [])
      .filter((p) => p.code !== undefined)
      .map((p) => p.code!)

    try {
      await applyPromotions([...codes, value])
      setCode("")
    } catch (e) {
      setCouponError(promotionErrorMessage(e))
    } finally {
      setIsApplying(false)
    }
  }

  return (
    <div>
      <div className="pb-3 flex items-center">
        <Heading className="text-[2rem] leading-[2.75rem] text-ink">購物車</Heading>
      </div>
      <Table>
        <Table.Header className="hidden border-t-0 small:table-header-group">
          <Table.Row className="h-[48px] bg-[#f7f7f7] text-[12px] font-semibold text-[#333]">
            <Table.HeaderCell className="w-[40px] !pl-0"></Table.HeaderCell>
            <Table.HeaderCell className="w-[80px]"></Table.HeaderCell>
            <Table.HeaderCell className="text-left">商品</Table.HeaderCell>
            <Table.HeaderCell className="text-left">價格</Table.HeaderCell>
            <Table.HeaderCell className="text-left">數量</Table.HeaderCell>
            <Table.HeaderCell className="!pr-0 text-right">
              小計
            </Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {items
            ? items
                .sort((a, b) => {
                  return (a.created_at ?? "") > (b.created_at ?? "") ? -1 : 1
                })
                .map((item) => {
                  return (
                    <Item
                      key={item.id}
                      item={item}
                      currencyCode={cart?.currency_code}
                    />
                  )
                })
            : repeat(5).map((i) => {
                return <SkeletonLineItem key={i} />
              })}
        </Table.Body>
      </Table>

      {/* 折價券列 */}
      <div
        className="mt-4 flex flex-col gap-2 border-t border-[#e6e6e6] pt-4 small:flex-row small:items-center"
        data-testid="coupon-row"
      >
        <form className="flex items-center gap-2" onSubmit={applyCoupon}>
          <input
            className="h-[34px] w-[180px] border border-[#e6e6e6] px-3 text-[13px] text-[#202020] outline-none focus:border-[#ccc]"
            placeholder="折價券"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            data-testid="coupon-input"
          />
          <button
            type="submit"
            disabled={isApplying || code.trim() === ""}
            className="h-[34px] rounded-rounded bg-[#53565a] px-5 text-[12px] font-semibold text-white hover:bg-[#333] disabled:bg-[#aaaaaa]"
            data-testid="coupon-apply-button"
          >
            使用折價券
          </button>
        </form>

        {couponError && (
          <span
            className="text-[13px] text-red-600"
            data-testid="coupon-error-message"
          >
            {couponError}
          </span>
        )}
      </div>
    </div>
  )
}

export default ItemsTemplate
