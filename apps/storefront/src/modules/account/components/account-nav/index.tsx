"use client"

import { ArrowRightOnRectangle, Heart } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { useParams, usePathname } from "next/navigation"
import { useEffect } from "react"

import { signout } from "@lib/data/customer"
import { notifyAccountChanged } from "@lib/util/account-events"
import { getCustomerGreeting } from "@lib/util/customer-name"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { clx } from "@modules/common/components/ui"
import ChevronDown from "@modules/common/icons/chevron-down"
import MapPin from "@modules/common/icons/map-pin"
import Package from "@modules/common/icons/package"
import User from "@modules/common/icons/user"

// 桌機左側選單每一項共用的樣式；目前所在頁用左邊的黑線和粗體標出來
const NAV_ITEM_CLASS =
  "block w-full -ml-px border-l-2 py-2 pl-4 text-left text-large-regular transition-colors"
const NAV_ITEM_IDLE_CLASS =
  "border-transparent text-ui-fg-subtle hover:text-ink"
const NAV_ITEM_ACTIVE_CLASS = "border-ink font-semibold text-ink"

// 手機選單每一列共用的樣式
const MOBILE_ROW_CLASS =
  "flex items-center justify-between py-4 border-b border-gray-200 px-2"

const AccountNav = ({
  customer,
}: {
  customer: HttpTypes.StoreCustomer | null
}) => {
  const route = usePathname()
  const { countryCode } = useParams() as { countryCode: string }

  // 這個選單只有登入後才會出現。從會員頁登入（不是頁首的浮動視窗）時，
  // 靠這裡通知我的最愛重讀，愛心才會馬上變成已收藏的樣子。
  useEffect(() => {
    notifyAccountChanged("signed-in")
  }, [])

  const handleLogout = async () => {
    notifyAccountChanged("signed-out")
    await signout(countryCode)
  }

  return (
    <div>
      <div className="small:hidden" data-testid="mobile-account-nav">
        {route !== `/${countryCode}/account` ? (
          <LocalizedClientLink
            href="/account"
            className="flex items-center gap-x-2 text-base-regular py-2"
            data-testid="account-main-link"
          >
            <>
              <ChevronDown className="transform rotate-90" />
              <span>我的帳號</span>
            </>
          </LocalizedClientLink>
        ) : (
          <>
            <div className="text-xl-semi mb-4">
              {getCustomerGreeting(customer)}
            </div>
            <div className="text-base-regular">
              <ul>
                <li>
                  <LocalizedClientLink
                    href="/account/profile"
                    className={MOBILE_ROW_CLASS}
                    data-testid="profile-link"
                  >
                    <>
                      <div className="flex items-center gap-x-2">
                        <User size={20} />
                        <span>個人資料</span>
                      </div>
                      <ChevronDown className="transform -rotate-90" />
                    </>
                  </LocalizedClientLink>
                </li>
                <li>
                  <LocalizedClientLink
                    href="/account/addresses"
                    className={MOBILE_ROW_CLASS}
                    data-testid="addresses-link"
                  >
                    <>
                      <div className="flex items-center gap-x-2">
                        <MapPin size={20} />
                        <span>收件地址</span>
                      </div>
                      <ChevronDown className="transform -rotate-90" />
                    </>
                  </LocalizedClientLink>
                </li>
                <li>
                  <LocalizedClientLink
                    href="/account/orders"
                    className={MOBILE_ROW_CLASS}
                    data-testid="orders-link"
                  >
                    <div className="flex items-center gap-x-2">
                      <Package size={20} />
                      <span>訂單紀錄</span>
                    </div>
                    <ChevronDown className="transform -rotate-90" />
                  </LocalizedClientLink>
                </li>
                <li>
                  <LocalizedClientLink
                    href="/account/wishlist"
                    className={MOBILE_ROW_CLASS}
                    data-testid="wishlist-link"
                  >
                    <div className="flex items-center gap-x-2">
                      {/* 這個圖示比上面幾個小，包一層同樣的寬度，文字才會對齊 */}
                      <span className="flex w-5 justify-center">
                        <Heart />
                      </span>
                      <span>我的最愛</span>
                    </div>
                    <ChevronDown className="transform -rotate-90" />
                  </LocalizedClientLink>
                </li>
                <li>
                  <button
                    type="button"
                    className={clx(MOBILE_ROW_CLASS, "w-full")}
                    onClick={handleLogout}
                    data-testid="logout-button"
                  >
                    <div className="flex items-center gap-x-2">
                      <ArrowRightOnRectangle />
                      <span>登出</span>
                    </div>
                    <ChevronDown className="transform -rotate-90" />
                  </button>
                </li>
              </ul>
            </div>
          </>
        )}
      </div>
      <nav
        className="hidden small:block"
        aria-label="我的帳號"
        data-testid="account-nav"
      >
        <h2 className="text-large-semi text-ink pb-4">我的帳號</h2>
        <ul className="flex flex-col border-l border-gray-200">
          <li>
            <AccountNavLink
              href="/account"
              route={route!}
              data-testid="overview-link"
            >
              帳號總覽
            </AccountNavLink>
          </li>
          <li>
            <AccountNavLink
              href="/account/profile"
              route={route!}
              data-testid="profile-link"
            >
              個人資料
            </AccountNavLink>
          </li>
          <li>
            <AccountNavLink
              href="/account/addresses"
              route={route!}
              data-testid="addresses-link"
            >
              收件地址
            </AccountNavLink>
          </li>
          <li>
            <AccountNavLink
              href="/account/orders"
              route={route!}
              data-testid="orders-link"
            >
              訂單紀錄
            </AccountNavLink>
          </li>
          <li>
            <AccountNavLink
              href="/account/wishlist"
              route={route!}
              data-testid="wishlist-link"
            >
              我的最愛
            </AccountNavLink>
          </li>
          <li>
            <button
              type="button"
              className={clx(NAV_ITEM_CLASS, NAV_ITEM_IDLE_CLASS)}
              onClick={handleLogout}
              data-testid="logout-button"
            >
              登出
            </button>
          </li>
        </ul>
      </nav>
    </div>
  )
}

type AccountNavLinkProps = {
  href: string
  route: string
  children: React.ReactNode
  "data-testid"?: string
}

const AccountNavLink = ({
  href,
  route,
  children,
  "data-testid": dataTestId,
}: AccountNavLinkProps) => {
  const { countryCode }: { countryCode: string } = useParams()

  // 去掉開頭的 /tw，剩下的才是站內路徑
  const path = route.startsWith(`/${countryCode}`)
    ? route.slice(countryCode.length + 1)
    : route
  // 「帳號總覽」只有剛好在 /account 才算目前頁；其他項目連子頁也算
  // （例如在訂單詳情時，「訂單紀錄」仍然標示為目前頁）
  const active =
    href === "/account"
      ? path === href
      : path === href || path.startsWith(`${href}/`)

  return (
    <LocalizedClientLink
      href={href}
      className={clx(
        NAV_ITEM_CLASS,
        active ? NAV_ITEM_ACTIVE_CLASS : NAV_ITEM_IDLE_CLASS
      )}
      aria-current={active ? "page" : undefined}
      data-testid={dataTestId}
    >
      {children}
    </LocalizedClientLink>
  )
}

export default AccountNav
