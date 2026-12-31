"use client"

import { addToCart } from "@lib/data/cart"
import { useIntersection } from "@lib/hooks/use-in-view"
import { notifyCartUpdated } from "@lib/util/cart-events"
import { trackAddToCart } from "@lib/tracking/events"
import { variantToTrackItem } from "@lib/tracking/items"
import { isVariantInStock, maxPurchasableQuantity } from "@lib/util/inventory"
import { isVariantPreorder, PREORDER_LABEL, PREORDER_SHIP_TEXT } from "@lib/util/preorder"
import { HttpTypes } from "@medusajs/types"
import { Button } from "@modules/common/components/ui"
import Divider from "@modules/common/components/divider"
import QuantityStepper from "@modules/common/components/quantity-stepper"
import OptionSelect from "@modules/products/components/product-actions/option-select"
import { isEqual } from "lodash"
import { useParams, usePathname } from "next/navigation"
import { FormEvent, useEffect, useMemo, useRef, useState } from "react"
import ProductPrice from "../product-price"
import { hasVaryingVariantPrices } from "@lib/util/variant-prices"
import MobileActions from "./mobile-actions"
import { useRouter } from "next/navigation"

type ProductActionsProps = {
  product: HttpTypes.StoreProduct
  region: HttpTypes.StoreRegion
  disabled?: boolean
}

const optionsAsKeymap = (
  variantOptions: HttpTypes.StoreProductVariant["options"]
) => {
  return variantOptions?.reduce((acc: Record<string, string>, varopt) => {
    if (varopt.option_id) acc[varopt.option_id] = varopt.value
    return acc
  }, {})
}

export default function ProductActions({
  product,
  disabled,
}: ProductActionsProps) {
  const router = useRouter()
  const pathname = usePathname()
  // 初始不預選任何選項，價格區間由其他元件顯示
  const [options, setOptions] = useState<Record<string, string | undefined>>({})
  const [isUrlVariantApplied, setIsUrlVariantApplied] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [quantity, setQuantity] = useState(1)
  const countryCode = useParams().countryCode as string

  const selectedVariant = useMemo(() => {
    if (!product.variants || product.variants.length === 0) {
      return
    }

    return product.variants.find((v) => {
      const variantOptions = optionsAsKeymap(v.options)
      return isEqual(variantOptions, options)
    })
  }, [product.variants, options])

  // 更新單一選項；換規格就從 1 件重新選，避免帶著超過新規格庫存的數量
  const setOptionValue = (optionId: string, value: string) => {
    setAddError(null)
    setQuantity(1)
    setOptions((prev) => ({
      ...prev,
      [optionId]: value,
    }))
  }

  // 清除所有選項
  const clearOptions = () => {
    setAddError(null)
    setQuantity(1)
    setOptions({})
  }

  // 是否已選取任何選項
  const hasAnyOption = useMemo(
    () => (product.options ?? []).some((o) => !!options[o.id]),
    [product.options, options]
  )

  //check if the selected options produce a valid variant
  const isValidVariant = useMemo(() => {
    if (!selectedVariant) {
      return false
    }

    return (product.options ?? []).every((o) => !!options[o.id])
  }, [selectedVariant, product.options, options])

  // 每個選項都選了卻沒有對應變體（只選一半時不提示）
  const allOptionsChosen = (product.options ?? []).every((o) => !!options[o.id])
  const showNoMatch = allOptionsChosen && !selectedVariant

  // 單一變體商品自動選取，不顯示選項列
  useEffect(() => {
    if ((product.variants?.length ?? 0) > 1) {
      return
    }

    const variant = product.variants?.[0]
    if (!variant) {
      return
    }

    setOptions(optionsAsKeymap(variant.options) ?? {})
  }, [product.variants])

  // hydration 後套用 URL 上的 ?v_id=
  useEffect(() => {
    const variantId = new URLSearchParams(window.location.search).get("v_id")
    const variant = product.variants?.find((v) => v.id === variantId)
    if (variant) {
      setOptions(optionsAsKeymap(variant.options) ?? {})
    }
    setIsUrlVariantApplied(true)
  }, [product.variants])

  useEffect(() => {
    if (!isUrlVariantApplied) {
      return
    }

    const params = new URLSearchParams(window.location.search)
    const value = isValidVariant ? selectedVariant?.id : null

    if (params.get("v_id") === value) {
      return
    }

    if (value) {
      params.set("v_id", value)
    } else {
      params.delete("v_id")
    }

    router.replace(pathname + "?" + params.toString())
  }, [selectedVariant, isValidVariant, isUrlVariantApplied])

  const inStock = useMemo(
    () => isVariantInStock(selectedVariant),
    [selectedVariant]
  )

  const maxQuantity = useMemo(
    () => maxPurchasableQuantity(selectedVariant),
    [selectedVariant]
  )

  const changeQuantity = (next: number) => {
    setAddError(null)
    setQuantity(Math.min(Math.max(next, 1), Math.max(maxQuantity, 1)))
  }

  const actionsRef = useRef<HTMLDivElement>(null)

  const inView = useIntersection(actionsRef, "0px")

  // add the selected variant to the cart
  const handleAddToCart = async (): Promise<boolean> => {
    if (!selectedVariant?.id) return false

    setAddError(null)
    setIsAdding(true)

    try {
      await addToCart({
        variantId: selectedVariant.id,
        quantity,
        countryCode,
      })
      trackAddToCart(variantToTrackItem(product, selectedVariant, quantity))
      notifyCartUpdated()

      return true
    } catch {
      setAddError(
        quantity > 1
          ? "加入購物車失敗，可能是庫存不足，請減少數量後再試一次。"
          : "加入購物車失敗，請稍後再試一次。"
      )

      return false
    } finally {
      setIsAdding(false)
    }
  }

  // 加入購物車後前往結帳
  const handleBuyNow = async () => {
    if (!selectedVariant?.id) return

    const added = await handleAddToCart()
    if (!added) return

    router.push(`/${countryCode}/checkout?step=address`)
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    handleAddToCart()
  }

  const canPurchase =
    !!selectedVariant && isValidVariant && inStock && !disabled && !isAdding

  return (
    <>
      <div className="flex flex-col" ref={actionsRef}>
        <form
          method="post"
          action={`/${countryCode}/cart/add`}
          onSubmit={handleSubmit}
          {...{
            toolname: "add_to_cart",
            tooldescription:
              "Add the selected product variant to the shopping cart",
          }}
        >
          <input type="hidden" name="product_id" value={product.id} />
          <input
            type="hidden"
            name="variant_id"
            value={isValidVariant ? selectedVariant?.id ?? "" : ""}
          />

          <input type="hidden" name="quantity" value={quantity} />

          {(product.variants?.length ?? 0) > 1 && (
            <div className="flex flex-col gap-y-4 mt-2">
              {(product.options || []).map((option) => (
                <div key={option.id}>
                  <OptionSelect
                    option={option}
                    current={options[option.id]}
                    updateOption={setOptionValue}
                    title={option.title ?? ""}
                    name={`options[${option.id}]`}
                    data-testid="product-options"
                    disabled={!!disabled || isAdding}
                  />
                </div>
              ))}
              {hasAnyOption && (
                <button
                  type="button"
                  onClick={clearOptions}
                  className="self-start text-[12px] text-[#777] underline"
                >
                  清除
                </button>
              )}
              <Divider />
            </div>
          )}

          {isValidVariant && selectedVariant && (
            <div className="mt-4">
              {/* 全部規格同價時，標題下面已經有同一個價錢，不再重複 */}
              {hasVaryingVariantPrices(product) && (
                <ProductPrice product={product} variant={selectedVariant} />
              )}
              <p
                className={`mt-1 text-[13px] ${
                  inStock ? "text-[#333]" : "text-[#c0392b]"
                }`}
                data-testid="product-availability"
              >
                {!inStock
                  ? "已售完"
                  : isVariantPreorder(selectedVariant)
                  ? `${PREORDER_LABEL}｜${PREORDER_SHIP_TEXT}`
                  : "有庫存"}
              </p>
            </div>
          )}

          {isValidVariant && selectedVariant && inStock && (
            <div className="mt-4 flex items-center gap-x-3">
              <span className="text-[13px] text-[#333]">數量</span>
              <QuantityStepper
                value={quantity}
                max={maxQuantity}
                onChange={changeQuantity}
                disabled={!!disabled || isAdding}
                size="md"
                data-testid="product-quantity"
              />
              {quantity >= maxQuantity && (
                <span
                  className="text-[12px] text-[#777]"
                  data-testid="product-quantity-limit"
                >
                  已達可購買數量上限
                </span>
              )}
            </div>
          )}

          {showNoMatch && (
            <p className="mt-4 text-[13px] text-[#c0392b]">
              此組合目前沒有販售，請選擇其他選項。
            </p>
          )}

          <div className="mt-4 flex flex-col gap-y-2 pb-6">
            <Button
              type="submit"
              disabled={!canPurchase}
              variant="primary"
              className="w-full h-10"
              isLoading={isAdding}
              data-testid="add-product-button"
            >
              {!selectedVariant || !isValidVariant
                ? "請選擇規格"
                : !inStock
                ? "已售完"
                : "加入購物車"}
            </Button>
            <Button
              type="button"
              disabled={!canPurchase}
              variant="secondary"
              className="w-full h-10"
              onClick={handleBuyNow}
              data-testid="buy-now-button"
            >
              立即結帳
            </Button>
            {addError && (
              <p
                role="alert"
                className="text-[13px] text-[#c0392b]"
                data-testid="add-to-cart-error"
              >
                {addError}
              </p>
            )}
          </div>
        </form>
        <MobileActions
          product={product}
          variant={selectedVariant}
          options={options}
          updateOptions={setOptionValue}
          inStock={inStock}
          handleAddToCart={handleAddToCart}
          addError={addError}
          isAdding={isAdding}
          show={!inView}
          optionsDisabled={!!disabled || isAdding}
        />
      </div>
    </>
  )
}
