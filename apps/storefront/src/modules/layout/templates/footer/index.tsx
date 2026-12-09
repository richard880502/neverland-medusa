import { Text } from "@modules/common/components/ui"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

// Matches neverland-shop.com's real 3-column footer (About / Customer
// Service / Contact Us) - no dynamic category/collection nav, same as the
// real site.
export default function Footer() {
  return (
    <footer className="border-t border-ui-border-base w-full">
      <div className="content-container flex flex-col w-full">
        <div className="flex flex-col gap-y-10 xsmall:flex-row items-start justify-between py-40">
          <div className="flex flex-col gap-y-2">
            <span className="txt-small-plus txt-ui-fg-base">About</span>
            <a
              href="https://www.instagram.com/neverland.studio_/"
              target="_blank"
              rel="noreferrer"
              className="hover:text-ui-fg-base text-ui-fg-subtle txt-small uppercase"
            >
              NEVERLAND
            </a>
            <span className="text-ui-fg-subtle txt-small">統一編號 60343390</span>
          </div>

          <div className="flex flex-col gap-y-2">
            <span className="txt-small-plus txt-ui-fg-base">
              Customer Service
            </span>
            <ul className="grid grid-cols-1 gap-y-2 text-ui-fg-subtle txt-small">
              <li>
                <LocalizedClientLink
                  className="hover:text-ui-fg-base"
                  href="/shipping"
                >
                  付款與運送方式
                </LocalizedClientLink>
              </li>
              <li>
                <LocalizedClientLink
                  className="hover:text-ui-fg-base"
                  href="/returns"
                >
                  退貨政策
                </LocalizedClientLink>
              </li>
              <li>
                <LocalizedClientLink
                  className="hover:text-ui-fg-base"
                  href="/privacy"
                >
                  隱私權政策
                </LocalizedClientLink>
              </li>
              <li>
                <LocalizedClientLink
                  className="hover:text-ui-fg-base"
                  href="/terms"
                >
                  購物須知
                </LocalizedClientLink>
              </li>
            </ul>
          </div>

          <div className="flex flex-col gap-y-2">
            <span className="txt-small-plus txt-ui-fg-base">Contact Us</span>
            <ul className="grid grid-cols-1 gap-y-2 text-ui-fg-subtle txt-small">
              <li>
                <a
                  href="mailto:neverland1332@gmail.com"
                  className="hover:text-ui-fg-base"
                >
                  E-mail: neverland1332@gmail.com
                </a>
              </li>
              <li>Customer Service － Opening Hour</li>
              <li>Mon.－Sat. 10:00 a.m. - 18:00 p.m.</li>
            </ul>
          </div>
        </div>
        <div className="flex w-full mb-16 justify-between text-ui-fg-muted">
          <Text className="txt-compact-small">
            Copyright 2019 NEVERLAND- ALL RIGHTS RESERVED
          </Text>
        </div>
      </div>
    </footer>
  )
}
