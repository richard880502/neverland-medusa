"use client"
import { RadioGroup } from "@headlessui/react"
import {
  COD_INFO,
  COD_PROVIDER_ID,
  ECPAY_METHOD_INFO,
  ECPAY_PROVIDER_ID,
  ecpayOptionId,
  getPaymentInfo,
  isCod,
  isEcpay,
  isManual,
  isStripeLike,
  parsePaymentOption,
} from "@lib/constants"
import { initiatePaymentSession } from "@lib/data/cart"
import {
  EcpayPaymentMethodView,
  isCartCvsShipping,
  listEcpayPaymentMethods,
} from "@lib/data/ecpay"
import { CheckCircleSolid, CreditCard } from "@medusajs/icons"
import ErrorMessage from "@modules/checkout/components/error-message"
import PaymentContainer, {
  StripePaymentContainer,
} from "@modules/checkout/components/payment-container"
import Divider from "@modules/common/components/divider"
import {
  Button,
  Container,
  Heading,
  Text,
  clx,
} from "@modules/common/components/ui"
import { HttpTypes } from "@medusajs/types"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useState } from "react"

const TEST_PAYMENT_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_TEST_PAYMENT === "true"

const Payment = ({
  cart,
  availablePaymentMethods,
}: {
  cart: HttpTypes.StoreCart
  availablePaymentMethods: { id: string }[]
}) => {
  const activeSession = cart.payment_collection?.payment_sessions?.find(
    (paymentSession) => paymentSession.status === "pending"
  )

  // ECPay sessions are identified in the UI as `pp_ecpay_ecpay:<ChoosePayment>`.
  const activeOptionId = activeSession
    ? isEcpay(activeSession.provider_id)
      ? ecpayOptionId(String(activeSession.data?.payment_method ?? "Credit"))
      : activeSession.provider_id
    : ""

  const [ecpayMethods, setEcpayMethods] = useState<EcpayPaymentMethodView[]>([])
  const [isCvsShipping, setIsCvsShipping] = useState(false)

  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [paymentComplete, setPaymentComplete] = useState(false)
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState(
    activeOptionId
  )

  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const isOpen = searchParams.get("step") === "payment"

  const hasEcpay = availablePaymentMethods.some((m) => isEcpay(m.id))
  const hasCod = availablePaymentMethods.some((m) => isCod(m.id))
  const shippingKey = (cart.shipping_methods ?? [])
    .map((m) => m.shipping_option_id)
    .join(",")

  useEffect(() => {
    if (hasEcpay) {
      listEcpayPaymentMethods().then(setEcpayMethods)
    }
  }, [hasEcpay])

  // Cash on delivery is only offered with an ECPay CVS pickup shipping option.
  useEffect(() => {
    if (!hasCod) {
      setIsCvsShipping(false)
      return
    }
    isCartCvsShipping(cart.id).then(setIsCvsShipping)
  }, [hasCod, cart.id, shippingKey])

  // Checkout options: every ECPay method is its own option (production order),
  // 貨到付款 only for CVS shipping, other providers pass through unchanged.
  const paymentOptions = availablePaymentMethods.flatMap(
    (m): { id: string; description?: string }[] => {
      if (m.id === ECPAY_PROVIDER_ID) {
        return [...ecpayMethods]
          .sort(
            (a, b) =>
              (ECPAY_METHOD_INFO[a.value]?.order ?? 99) -
              (ECPAY_METHOD_INFO[b.value]?.order ?? 99)
          )
          .map((method) => ({
            id: ecpayOptionId(method.value),
            description: ECPAY_METHOD_INFO[method.value]?.description,
          }))
      }
      if (m.id === COD_PROVIDER_ID) {
        return isCvsShipping
          ? [{ id: m.id, description: COD_INFO.description }]
          : []
      }
      // 「測試付款」不收錢；只有明確開啟時才顯示（後端在正式站也會擋）。
      if (isManual(m.id) && !TEST_PAYMENT_ENABLED) {
        return []
      }
      return [{ id: m.id }]
    }
  )

  const setPaymentMethod = async (method: string) => {
    setError(null)
    setSelectedPaymentMethod(method)
    if (isStripeLike(method)) {
      await initiatePaymentSession(cart, {
        provider_id: method,
      })
    }
  }

  const paidByGiftcard = !!(
    (cart as unknown as Record<string, unknown>)?.gift_cards && ((cart as unknown as Record<string, unknown>)?.gift_cards as unknown[])?.length > 0 && cart?.total === 0
  )

  const paymentReady =
    (activeSession && (cart?.shipping_methods?.length ?? 0) !== 0) || paidByGiftcard

  const createQueryString = useCallback(
    (name: string, value: string) => {
      const params = new URLSearchParams(searchParams)
      params.set(name, value)

      return params.toString()
    },
    [searchParams]
  )

  const handleEdit = () => {
    router.push(pathname + "?" + createQueryString("step", "payment"), {
      scroll: false,
    })
  }

  const handleSubmit = async () => {
    setIsLoading(true)
    try {
      const shouldInputPaymentDetails =
        isStripeLike(selectedPaymentMethod) && !activeSession

      const { providerId, ecpayMethod } = parsePaymentOption(
        selectedPaymentMethod
      )

      const checkActiveSession = activeOptionId === selectedPaymentMethod

      if (!checkActiveSession) {
        await initiatePaymentSession(cart, {
          provider_id: providerId,
          // ECPay: the chosen ChoosePayment value plus this storefront's own
          // return URLs (the backend only accepts allowlisted origins).
          ...(isEcpay(providerId)
            ? {
                data: {
                  payment_method: ecpayMethod,
                  order_result_url: `${window.location.origin}/api/ecpay/order-result`,
                  client_back_url: `${window.location.origin}${pathname}?step=payment`,
                },
              }
            : {}),
        })
      }

      if (!shouldInputPaymentDetails) {
        return router.push(
          pathname + "?" + createQueryString("step", "review"),
          {
            scroll: false,
          }
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    setError(null)
  }, [isOpen])

  return (
    <div className="bg-white">
      <div className="flex flex-row items-center justify-between mb-6">
        <Heading
          level="h2"
          className={clx(
            "flex flex-row text-3xl-regular gap-x-2 items-baseline text-ink",
            {
              "opacity-50 pointer-events-none select-none":
                !isOpen && !paymentReady,
            }
          )}
        >
          付款方式
          {!isOpen && paymentReady && <CheckCircleSolid />}
        </Heading>
        {!isOpen && paymentReady && (
          <Text>
            <button
              onClick={handleEdit}
              className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
              data-testid="edit-payment-button"
            >
              編輯
            </button>
          </Text>
        )}
      </div>
      <div>
        <div className={isOpen ? "block" : "hidden"}>
          {!paidByGiftcard && paymentOptions.length > 0 && (
            <>
              <RadioGroup
                value={selectedPaymentMethod}
                onChange={(value: string) => setPaymentMethod(value)}
              >
                {paymentOptions.map((paymentMethod) => (
                  <div key={paymentMethod.id}>
                    {isStripeLike(paymentMethod.id) ? (
                      <StripePaymentContainer
                        paymentProviderId={paymentMethod.id}
                        selectedPaymentOptionId={selectedPaymentMethod}
                        setError={setError}
                        setPaymentComplete={setPaymentComplete}
                      />
                    ) : (
                      <PaymentContainer
                        paymentProviderId={paymentMethod.id}
                        selectedPaymentOptionId={selectedPaymentMethod}
                      >
                        {paymentMethod.description &&
                          selectedPaymentMethod === paymentMethod.id && (
                            <Text className="txt-medium text-ui-fg-subtle">
                              {paymentMethod.description}
                            </Text>
                          )}
                      </PaymentContainer>
                    )}
                  </div>
                ))}
              </RadioGroup>
            </>
          )}

          {paidByGiftcard && (
            <div className="flex flex-col w-1/3">
              <Text className="txt-medium-plus text-ui-fg-base mb-1">
                付款方式
              </Text>
              <Text
                className="txt-medium text-ui-fg-subtle"
                data-testid="payment-method-summary"
              >
                禮物卡
              </Text>
            </div>
          )}

          <ErrorMessage
            error={error}
            data-testid="payment-method-error-message"
          />

          <Button
            size="large"
            className="mt-6"
            onClick={handleSubmit}
            isLoading={isLoading}
            disabled={
              (isStripeLike(selectedPaymentMethod) && !paymentComplete) ||
              (!selectedPaymentMethod && !paidByGiftcard)
            }
            data-testid="submit-payment-button"
          >
            {!activeSession && isStripeLike(selectedPaymentMethod)
              ? "輸入付款資訊"
              : "繼續確認訂單"}
          </Button>
        </div>

        <div className={isOpen ? "hidden" : "block"}>
          {cart && paymentReady && activeSession ? (
            <div className="flex items-start gap-x-1 w-full">
              <div className="flex flex-col w-1/3">
                <Text className="txt-medium-plus text-ui-fg-base mb-1">
                  付款方式
                </Text>
                <Text
                  className="txt-medium text-ui-fg-subtle"
                  data-testid="payment-method-summary"
                >
                  {getPaymentInfo(activeOptionId)?.title ||
                    activeSession?.provider_id}
                </Text>
              </div>
              <div className="flex flex-col w-1/3">
                <Text className="txt-medium-plus text-ui-fg-base mb-1">
                  付款詳情
                </Text>
                <div
                  className="flex gap-2 txt-medium text-ui-fg-subtle items-center"
                  data-testid="payment-details-summary"
                >
                  <Container className="flex items-center h-7 w-fit p-2 bg-ui-button-neutral-hover">
                    {getPaymentInfo(activeOptionId)?.icon || (
                      <CreditCard />
                    )}
                  </Container>
                  <Text>之後還有一個步驟</Text>
                </div>
              </div>
            </div>
          ) : paidByGiftcard ? (
            <div className="flex flex-col w-1/3">
              <Text className="txt-medium-plus text-ui-fg-base mb-1">
                付款方式
              </Text>
              <Text
                className="txt-medium text-ui-fg-subtle"
                data-testid="payment-method-summary"
              >
                禮物卡
              </Text>
            </div>
          ) : null}
        </div>
      </div>
      <Divider className="mt-8" />
    </div>
  )
}

export default Payment
