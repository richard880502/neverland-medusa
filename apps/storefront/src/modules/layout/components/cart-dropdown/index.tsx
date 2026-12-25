"use client"

import {
  Popover,
  PopoverButton,
  PopoverPanel,
  Transition,
} from "@headlessui/react"
import { countCartItems, useBrowserCart } from "@lib/hooks/use-browser-cart"
import { convertToLocale } from "@lib/util/money"
import { HttpTypes } from "@medusajs/types"
import { Button } from "@modules/common/components/ui"
import DeleteButton from "@modules/common/components/delete-button"
import LineItemOptions from "@modules/common/components/line-item-options"
import LineItemPrice from "@modules/common/components/line-item-price"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import Thumbnail from "@modules/products/components/thumbnail"
import { usePathname } from "next/navigation"
import { Fragment, useEffect, useRef, useState } from "react"

const BagIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    aria-hidden
  >
    <path d="M5 8h14l-1 13H6L5 8Z" strokeLinejoin="round" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" strokeLinecap="round" />
  </svg>
)

const CartDropdown = ({
  cart: serverCart,
  variant = "text",
}: {
  cart?: HttpTypes.StoreCart | null
  /** "icon"：購物袋圖示＋件數（正式站頁首的樣子）；"text"：「購物車 (n)」 */
  variant?: "text" | "icon"
}) => {
  // Statically rendered pages can't read the cart cookie, so the cart is loaded in the browser.
  const { cart: clientCart, loaded: clientCartLoaded } = useBrowserCart(
    !serverCart
  )
  const cartState = serverCart ?? clientCart
  const [activeTimer, setActiveTimer] = useState<NodeJS.Timeout | undefined>(
    undefined
  )
  const [cartDropdownOpen, setCartDropdownOpen] = useState(false)

  const open = () => setCartDropdownOpen(true)
  const close = () => setCartDropdownOpen(false)

  const totalItems = countCartItems(cartState)

  const subtotal = cartState?.subtotal ?? 0
  const itemRef = useRef<number>(totalItems || 0)

  // Don't auto-open the dropdown for items that were already in the cart.
  // Declared before the auto-open effect below so it runs first.
  useEffect(() => {
    if (clientCartLoaded) {
      itemRef.current = countCartItems(clientCart)
    }
    // Only on the first load; later changes should open the dropdown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientCartLoaded])

  const timedOpen = () => {
    open()

    const timer = setTimeout(close, 5000)

    setActiveTimer(timer)
  }

  const openAndCancel = () => {
    if (activeTimer) {
      clearTimeout(activeTimer)
    }

    open()
  }

  // Clean up the timer when the component unmounts
  useEffect(() => {
    return () => {
      if (activeTimer) {
        clearTimeout(activeTimer)
      }
    }
  }, [activeTimer])

  const pathname = usePathname()

  // open cart dropdown when modifying the cart items, but only if we're not on the cart page
  useEffect(() => {
    if (itemRef.current !== totalItems && !pathname.includes("/cart")) {
      timedOpen()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalItems, itemRef.current])

  return (
    <div
      className="h-full z-50"
      onMouseEnter={openAndCancel}
      onMouseLeave={close}
    >
      <Popover className="relative h-full">
        {/* 按鈕和連結都要 flex，圖示才會照高度置中；預設的文字排版會跟著基線往上偏 */}
        <PopoverButton className="flex h-full items-center">
          <LocalizedClientLink
            className="flex items-center hover:text-ui-fg-base"
            href="/cart"
            data-testid="nav-cart-link"
            aria-label={
              variant === "icon" ? `購物車 (${totalItems})` : undefined
            }
          >
            {variant === "icon" ? (
              <span className="relative flex items-center">
                <BagIcon />
                <span className="ml-1 text-[11px] leading-none">
                  {totalItems}
                </span>
              </span>
            ) : (
              `購物車 (${totalItems})`
            )}
          </LocalizedClientLink>
        </PopoverButton>
        <Transition
          show={cartDropdownOpen}
          as={Fragment}
          enter="transition ease-out duration-200"
          enterFrom="opacity-0 translate-y-1"
          enterTo="opacity-100 translate-y-0"
          leave="transition ease-in duration-150"
          leaveFrom="opacity-100 translate-y-0"
          leaveTo="opacity-0 translate-y-1"
        >
          {/* 外層透明、用 padding 墊出跟選單列的間距：滑鼠從圖示移到視窗時才不會因為經過空隙而關掉。
              卡片外觀（圓角、陰影）跟會員視窗共用，數值在 tailwind.config.js 的 popover。 */}
          <PopoverPanel
            static
            className="hidden small:block absolute top-full right-0 pt-2 w-[420px]"
            data-testid="nav-cart-dropdown"
          >
            <div className="overflow-hidden rounded-popover bg-white shadow-popover text-ui-fg-base">
              <div className="px-6 pt-6 pb-4">
                <h3 className="text-[20px] font-bold text-[#333]">購物車</h3>
              </div>
              {cartState && cartState.items?.length ? (
                <>
                  <div className="overflow-y-scroll max-h-[402px] px-6 grid grid-cols-1 gap-y-8 no-scrollbar">
                    {cartState.items
                      .sort((a, b) => {
                        return (a.created_at ?? "") > (b.created_at ?? "")
                          ? -1
                          : 1
                      })
                      .map((item) => (
                        <div
                          className="grid grid-cols-[96px_1fr] gap-x-4"
                          key={item.id}
                          data-testid="cart-item"
                        >
                          <LocalizedClientLink
                            href={`/products/${item.product_handle}`}
                            className="w-24"
                          >
                            <Thumbnail
                              thumbnail={item.thumbnail}
                              images={item.variant?.product?.images}
                              size="square"
                            />
                          </LocalizedClientLink>
                          <div className="flex min-w-0 flex-col justify-between flex-1">
                            <div className="flex min-w-0 flex-col flex-1">
                              <div className="flex min-w-0 items-start justify-between">
                                <div className="flex min-w-0 flex-1 flex-col overflow-hidden whitespace-nowrap mr-4">
                                  <h3 className="text-base-regular overflow-hidden text-ellipsis">
                                    <LocalizedClientLink
                                      href={`/products/${item.product_handle}`}
                                      data-testid="product-link"
                                    >
                                      {item.title}
                                    </LocalizedClientLink>
                                  </h3>
                                  <LineItemOptions
                                    variant={item.variant}
                                    data-testid="cart-item-variant"
                                    data-value={item.variant}
                                  />
                                  <span
                                    data-testid="cart-item-quantity"
                                    data-value={item.quantity}
                                  >
                                    數量：{item.quantity}
                                  </span>
                                </div>
                                <div className="flex shrink-0 justify-end">
                                  <LineItemPrice
                                    item={item}
                                    style="tight"
                                    currencyCode={cartState.currency_code}
                                  />
                                </div>
                              </div>
                            </div>
                            <DeleteButton
                              id={item.id}
                              className="mt-1"
                              data-testid="cart-item-remove-button"
                            >
                              移除
                            </DeleteButton>
                          </div>
                        </div>
                      ))}
                  </div>
                  <div className="p-6 flex flex-col gap-y-4 text-small-regular">
                    <div className="flex items-center justify-between">
                      <span className="text-ui-fg-base font-semibold">
                        小計 <span className="font-normal">（未含稅）</span>
                      </span>
                      <span
                        className="text-large-semi"
                        data-testid="cart-subtotal"
                        data-value={subtotal}
                      >
                        {convertToLocale({
                          amount: subtotal,
                          currency_code: cartState.currency_code,
                        })}
                      </span>
                    </div>
                    <LocalizedClientLink href="/cart" passHref>
                      <Button
                        className="w-full"
                        size="large"
                        data-testid="go-to-cart-button"
                      >
                        查看購物車
                      </Button>
                    </LocalizedClientLink>
                  </div>
                </>
              ) : (
                <div>
                  <div className="flex py-16 flex-col gap-y-4 items-center justify-center">
                    <div className="bg-gray-900 text-small-regular flex items-center justify-center w-6 h-6 rounded-full text-white">
                      <span>0</span>
                    </div>
                    <span>您的購物車目前是空的。</span>
                    <div>
                      <LocalizedClientLink href="/store">
                        <>
                          <span className="sr-only">前往全部商品頁面</span>
                          <Button onClick={close}>繼續購物</Button>
                        </>
                      </LocalizedClientLink>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </PopoverPanel>
        </Transition>
      </Popover>
    </div>
  )
}

export default CartDropdown
