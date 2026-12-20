import LocalizedClientLink from "@modules/common/components/localized-client-link"
import SectionHeading from "@modules/common/components/section-heading"
import { Heading } from "@modules/common/components/ui"
import React from "react"

type HelpProps = {
  /** 會員頁用：小標題跟同一頁其他段落一樣大；訂單完成頁維持原本的大標題 */
  compact?: boolean
}

const Help = ({ compact }: HelpProps) => {
  return (
    <div className="mt-6">
      {compact ? (
        <SectionHeading>需要協助嗎？</SectionHeading>
      ) : (
        <Heading className="text-base-semi text-ink">需要協助嗎？</Heading>
      )}
      <div className="text-base-regular my-2">
        <ul className="gap-y-2 flex flex-col">
          <li>
            <LocalizedClientLink href="/contact">聯絡我們</LocalizedClientLink>
          </li>
          <li>
            <LocalizedClientLink href="/contact">
              退換貨服務
            </LocalizedClientLink>
          </li>
        </ul>
      </div>
    </div>
  )
}

export default Help
