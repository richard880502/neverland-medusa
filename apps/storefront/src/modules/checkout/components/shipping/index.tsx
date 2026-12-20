"use client"
import { Radio, RadioGroup } from "@headlessui/react"
import { setShippingMethod } from "@lib/data/cart"
import {
  calculatePriceForShippingOption,
} from "@lib/data/fulfillment"
import type { ShippingOptionWithMeta } from "@lib/data/ecpay-logistics"
import { recipientSaved } from "@lib/util/checkout-readiness"
import {
  buildCvsMapUrl,
  cartCvsSelection,
  cvsStoreMatches,
  cvsSubTypeOf,
} from "@lib/util/ecpay-cvs"
import { convertToLocale } from "@lib/util/money"
import {
  isCvsAddress,
  isOutlyingIslandPostalCode,
} from "@lib/util/taiwan-address"
import { CheckCircleSolid, Loader } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import ErrorMessage from "@modules/checkout/components/error-message"
import Divider from "@modules/common/components/divider"
import MedusaRadio from "@modules/common/components/radio"
import { Button, clx, Heading, Text } from "@modules/common/components/ui"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"

type ShippingProps = {
  cart: HttpTypes.StoreCart
  availableShippingMethods: ShippingOptionWithMeta[] | null
}

/**
 * 運送方式。收件方式（宅配／超商取貨）在上一步的收件資料決定：
 * 宅配只列非超商選項；超商取貨只列帶 metadata.ecpay_logistics_sub_type 的選項，
 * 選了之後必須透過綠界電子地圖選好同一種超商的門市才能繼續。
 */
const Shipping: React.FC<ShippingProps> = ({
  cart,
  availableShippingMethods,
}) => {
  const [isLoading, setIsLoading] = useState(false)
  const [isLoadingPrices, setIsLoadingPrices] = useState(true)
  const [calculatedPricesMap, setCalculatedPricesMap] = useState<
    Record<string, number>
  >({})
  const [error, setError] = useState<string | null>(null)
  const serverShippingOptionId =
    cart.shipping_methods?.at(-1)?.shipping_option_id || null
  const [shippingMethodId, setShippingMethodId] = useState<string | null>(
    serverShippingOptionId
  )

  // 改收件地址後，後端會依地址重新檢查運送方式（外島／本島運費不同），
  // 不符的會被移除；本地選取狀態要跟著購物車走，不能停在舊的選項。
  const [seenServerOptionId, setSeenServerOptionId] = useState(
    serverShippingOptionId
  )
  if (seenServerOptionId !== serverShippingOptionId) {
    setSeenServerOptionId(serverShippingOptionId)
    setShippingMethodId(serverShippingOptionId)
  }

  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const isOpen = searchParams.get("step") === "delivery"

  const isCvsMode = isCvsAddress(cart.shipping_address)
  const isIsland =
    !isCvsMode && isOutlyingIslandPostalCode(cart.shipping_address?.postal_code)
  const options = (availableShippingMethods ?? []).filter((o) =>
    isCvsMode ? !!cvsSubTypeOf(o) : !cvsSubTypeOf(o)
  )

  const chosen = options.find((o) => o.id === shippingMethodId) ?? null
  const chosenSubType = cvsSubTypeOf(chosen)
  const selection = cartCvsSelection(cart)
  const storeOk = cvsStoreMatches(cart, chosenSubType)
  const canContinue = !!chosen && storeOk

  useEffect(() => {
    setIsLoadingPrices(true)
    const promises = options
      .filter((sm) => sm.price_type === "calculated")
      .map((sm) => calculatePriceForShippingOption(sm.id, cart.id))

    if (!promises.length) {
      setIsLoadingPrices(false)
      return
    }

    Promise.allSettled(promises).then((res) => {
      const pricesMap: Record<string, number> = {}
      res.forEach((p) => {
        if (p.status === "fulfilled" && p.value?.id) {
          pricesMap[p.value.id] = p.value.amount ?? 0
        }
      })
      setCalculatedPricesMap(pricesMap)
      setIsLoadingPrices(false)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableShippingMethods])

  const handleEdit = () => {
    router.push(pathname + "?step=delivery", { scroll: false })
  }

  const handleSubmit = () => {
    router.push(pathname + "?step=payment", { scroll: false })
  }

  const handleSetShippingMethod = async (id: string) => {
    setError(null)

    let currentId: string | null = null
    setIsLoading(true)
    setShippingMethodId((prev) => {
      currentId = prev
      return id
    })

    await setShippingMethod({ cartId: cart.id, shippingMethodId: id })
      .catch((err) => {
        setShippingMethodId(currentId)
        setError(err.message)
      })
      .finally(() => {
        setIsLoading(false)
      })
  }

  // 同一個分頁導轉到綠界地圖（官方限制：不可 iframe、iOS 不可開新視窗）
  const goToMap = (subType: string) => {
    const returnUrl = `${window.location.origin}${pathname}?step=delivery`
    window.location.assign(
      buildCvsMapUrl({
        cartId: cart.id,
        subType,
        returnUrl,
      })
    )
  }

  useEffect(() => {
    setError(null)
  }, [isOpen])

  const price = (option: ShippingOptionWithMeta) =>
    option.price_type === "flat" ? (
      convertToLocale({
        amount: option.amount!,
        currency_code: cart?.currency_code,
      })
    ) : calculatedPricesMap[option.id] !== undefined ? (
      convertToLocale({
        amount: calculatedPricesMap[option.id],
        currency_code: cart?.currency_code,
      })
    ) : isLoadingPrices ? (
      <Loader />
    ) : (
      "-"
    )

  const summaryMethod = cart.shipping_methods?.at(-1)

  return (
    <div className="bg-white">
      <div className="flex flex-row items-center justify-between mb-6">
        <Heading
          level="h2"
          className={clx(
            "flex flex-row text-3xl-regular gap-x-2 items-baseline text-ink",
            {
              "opacity-50 pointer-events-none select-none":
                !isOpen && cart.shipping_methods?.length === 0,
            }
          )}
        >
          運送方式
          {!isOpen && (cart.shipping_methods?.length ?? 0) > 0 && (
            <CheckCircleSolid />
          )}
        </Heading>
        {/* 收件資料真的存過才能跳到運送方式（會員的購物車一開始就有 Email 和空地址） */}
        {!isOpen && recipientSaved(cart) && (
          <Text>
            <button
              onClick={handleEdit}
              className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
              data-testid="edit-delivery-button"
            >
              編輯
            </button>
          </Text>
        )}
      </div>
      {isOpen ? (
        <>
          <div className="grid">
            <div className="flex flex-col">
              <span className="font-medium txt-medium text-ui-fg-base">
                {isCvsMode ? "超商取貨" : "運送方式"}
              </span>
              <span className="mb-4 text-ui-fg-muted txt-medium">
                請選擇您希望的到貨方式
              </span>
              {isIsland && (
                <span
                  className="mb-4 text-ui-fg-subtle txt-medium"
                  data-testid="outlying-island-notice"
                >
                  外島地區（連江、澎湖、金門、綠島、蘭嶼）郵局宅配運費固定
                  NT$220，不適用滿額免運。
                </span>
              )}
            </div>
            <div data-testid="delivery-options-container">
              <div className="pb-8 md:pt-0 pt-2">
                {options.length === 0 && (
                  <p className="text-ui-fg-muted txt-medium">
                    目前沒有可用的運送方式，請返回上一步調整收件方式。
                  </p>
                )}
                <RadioGroup
                  value={shippingMethodId}
                  onChange={(v) => {
                    if (v) {
                      return handleSetShippingMethod(v)
                    }
                  }}
                >
                  {options.map((option) => {
                    const subType = cvsSubTypeOf(option)
                    const isChosen = option.id === shippingMethodId
                    const hasStore =
                      !!subType && cvsStoreMatches(cart, subType)

                    return (
                      <div key={option.id}>
                        <Radio
                          value={option.id}
                          data-testid="delivery-option-radio"
                          className={clx(
                            "flex items-center justify-between text-small-regular cursor-pointer py-4 border rounded-rounded px-8 mb-2 hover:shadow-borders-interactive-with-active",
                            { "border-ui-border-interactive": isChosen }
                          )}
                        >
                          <div className="flex items-center gap-x-4">
                            <MedusaRadio checked={isChosen} />
                            <span className="text-base-regular">
                              {option.name}
                            </span>
                          </div>
                          <span className="justify-self-end text-ui-fg-base">
                            {price(option)}
                          </span>
                        </Radio>

                        {subType && isChosen && (
                          <div
                            className="mb-4 border border-ui-border-base px-8 py-4 text-small-regular"
                            data-testid="cvs-store-box"
                          >
                            {hasStore && selection ? (
                              <div className="flex flex-col gap-y-1">
                                <span className="txt-medium-plus text-ui-fg-base">
                                  已選擇門市：
                                  {selection.store_name || selection.store_id}
                                </span>
                                {selection.address && (
                                  <span className="text-ui-fg-subtle">
                                    {selection.address}
                                  </span>
                                )}
                                <span className="text-ui-fg-subtle">
                                  店號：{selection.store_id}
                                </span>
                                <div className="mt-2">
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    onClick={() => goToMap(subType)}
                                    data-testid="cvs-reselect-button"
                                  >
                                    重新選擇門市
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-col gap-y-2">
                                <span className="text-ui-fg-subtle">
                                  請先選擇取貨門市，才能繼續前往付款。
                                </span>
                                <div>
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    onClick={() => goToMap(subType)}
                                    data-testid="cvs-select-button"
                                  >
                                    選擇取貨門市
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </RadioGroup>
              </div>
            </div>
          </div>

          <div>
            <ErrorMessage
              error={error}
              data-testid="delivery-option-error-message"
            />
            {chosen && !storeOk && (
              <p className="text-rose-500 text-small-regular mb-2">
                請先選擇超商取貨的門市，再繼續前往付款。
              </p>
            )}
            <Button
              size="large"
              className="mt"
              onClick={handleSubmit}
              isLoading={isLoading}
              disabled={!canContinue}
              data-testid="submit-delivery-option-button"
            >
              繼續前往付款
            </Button>
          </div>
        </>
      ) : (
        <div>
          <div className="text-small-regular">
            {cart && summaryMethod && (
              <div className="flex flex-col w-1/2">
                <Text className="txt-medium-plus text-ui-fg-base mb-1">
                  運送方式
                </Text>
                <Text className="txt-medium text-ui-fg-subtle">
                  {summaryMethod.name}{" "}
                  {convertToLocale({
                    amount: summaryMethod.amount!,
                    currency_code: cart?.currency_code,
                  })}
                </Text>
                {selection && isCvsMode && (
                  <Text className="txt-medium text-ui-fg-subtle">
                    {selection.store_name || selection.store_id}
                    {selection.address ? `（${selection.address}）` : ""}
                  </Text>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      <Divider className="mt-8" />
    </div>
  )
}

export default Shipping
