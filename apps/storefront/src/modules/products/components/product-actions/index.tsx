"use client"

import { addToCart } from "@lib/data/cart"
import { useIntersection } from "@lib/hooks/use-in-view"
import { notifyCartUpdated } from "@lib/util/cart-events"
import { isVariantInStock } from "@lib/util/inventory"
import { HttpTypes } from "@medusajs/types"
import OptionSelect from "@modules/products/components/product-actions/option-select"
import { isEqual } from "lodash"
import { useParams, usePathname } from "next/navigation"
import {
  ChangeEvent,
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import ProductPrice from "../product-price"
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
  const [quantity, setQuantity] = useState(1)
  const [isUrlVariantApplied, setIsUrlVariantApplied] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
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

  // 更新單一選項
  const setOptionValue = (optionId: string, value: string) => {
    setOptions((prev) => ({
      ...prev,
      [optionId]: value,
    }))
  }

  // 清除所有選項
  const clearOptions = () => setOptions({})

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

  // 已選選項但無對應變體
  const showNoMatch = hasAnyOption && !isValidVariant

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

  const actionsRef = useRef<HTMLDivElement>(null)

  const inView = useIntersection(actionsRef, "0px")

  // add the selected variant to the cart
  const handleAddToCart = async () => {
    if (!selectedVariant?.id) return null

    setIsAdding(true)

    await addToCart({
      variantId: selectedVariant.id,
      quantity,
      countryCode,
    })
    notifyCartUpdated()

    setIsAdding(false)
  }

  // 加入購物車後前往結帳
  const handleBuyNow = async () => {
    if (!selectedVariant?.id) return

    await handleAddToCart()
    router.push(`/${countryCode}/checkout?step=address`)
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    handleAddToCart()
  }

  // 數量夾在 1–10 之間
  const handleQuantityChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = parseInt(event.target.value, 10)

    if (Number.isNaN(next)) {
      setQuantity(1)
      return
    }

    setQuantity(Math.min(Math.max(next, 1), 10))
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

          {(product.variants?.length ?? 0) > 1 && (
            <div data-testid="product-options">
              {(product.options || []).map((option) => {
                return (
                  <OptionSelect
                    key={option.id}
                    option={option}
                    current={options[option.id]}
                    updateOption={setOptionValue}
                    title={option.title ?? ""}
                    name={`options[${option.id}]`}
                    disabled={!!disabled || isAdding}
                  />
                )
              })}
              {hasAnyOption && (
                <button
                  type="button"
                  onClick={clearOptions}
                  className="mt-2 text-[12px] text-[#777] underline"
                >
                  清除
                </button>
              )}
            </div>
          )}

          {isValidVariant && selectedVariant && (
            <div className="mt-4">
              <ProductPrice product={product} variant={selectedVariant} />
              <p
                className={`mt-1 text-[13px] ${
                  inStock ? "text-[#333]" : "text-[#c0392b]"
                }`}
                data-testid="product-availability"
              >
                {inStock ? "有庫存" : "已售完"}
              </p>
            </div>
          )}

          {showNoMatch && (
            <p className="mt-4 text-[13px] text-[#c0392b]">
              此組合目前沒有販售，請選擇其他選項。
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-[10px] pb-6">
            <div className="flex">
              <button
                type="button"
                aria-label="減少數量"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="h-[43px] w-[30px] border border-[#e6e6e6] bg-white text-[13px] text-[#333]"
              >
                −
              </button>
              <input
                type="number"
                name="quantity"
                min={1}
                max={10}
                value={quantity}
                onChange={handleQuantityChange}
                data-testid="product-quantity"
                className="h-[43px] w-[40px] -ml-px border border-[#e6e6e6] bg-white text-center text-[13px] text-[#333] [appearance:textfield]"
              />
              <button
                type="button"
                aria-label="增加數量"
                onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                className="h-[43px] w-[30px] -ml-px border border-[#e6e6e6] bg-white text-[13px] text-[#333]"
              >
                ＋
              </button>
            </div>
            <button
              type="submit"
              disabled={!canPurchase}
              className="h-[43px] rounded-none bg-[#53565a] px-5 text-[12px] font-semibold text-white hover:bg-[#333] disabled:cursor-not-allowed disabled:bg-[#aaaaaa]"
              data-testid="add-product-button"
            >
              {isAdding
                ? "處理中…"
                : selectedVariant && !inStock
                ? "已售完"
                : "加入購物車"}
            </button>
            <button
              type="button"
              disabled={!canPurchase}
              onClick={handleBuyNow}
              className="h-[43px] rounded-none bg-[#53565a] px-5 text-[12px] font-semibold text-white hover:bg-[#333] disabled:cursor-not-allowed disabled:bg-[#aaaaaa]"
              data-testid="buy-now-button"
            >
              立即結帳
            </button>
          </div>
        </form>
        <MobileActions
          product={product}
          variant={selectedVariant}
          options={options}
          updateOptions={setOptionValue}
          inStock={inStock}
          handleAddToCart={handleAddToCart}
          isAdding={isAdding}
          show={!inView}
          optionsDisabled={!!disabled || isAdding}
        />
      </div>
    </>
  )
}
