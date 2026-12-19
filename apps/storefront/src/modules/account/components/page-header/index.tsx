import React from "react"

type AccountPageHeaderProps = {
  title: React.ReactNode
  description?: React.ReactNode
  /** 標題右邊的動作，例如「返回訂單列表」 */
  action?: React.ReactNode
}

/**
 * 會員各頁共用的標題區。標題大小、說明文字的樣式只在這裡定義，
 * 各頁不要自己寫 h1。
 */
const AccountPageHeader = ({
  title,
  description,
  action,
}: AccountPageHeaderProps) => {
  return (
    <div className="mb-8 flex flex-col gap-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-xl-semi text-ink">{title}</h1>
        {action}
      </div>
      {description && (
        <p className="text-base-regular text-ui-fg-subtle">{description}</p>
      )}
    </div>
  )
}

export default AccountPageHeader
