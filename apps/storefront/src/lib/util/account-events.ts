// 會員登入狀態相關的瀏覽器事件。頁面是靜態產生的，各個元件靠這些事件互相通知，
// 不用彼此引用（做法同 cart-events.ts）。

/** 請頁首打開會員浮動視窗（例如沒登入就按了愛心） */
export const OPEN_ACCOUNT_EVENT = "neverland:open-account"

/** 會員剛登入或登出，跟登入狀態有關的資料（我的最愛）要重讀 */
export const ACCOUNT_CHANGED_EVENT = "neverland:account-changed"

export type AccountChange = "signed-in" | "signed-out"

export const requestAccountPopover = () => {
  window.dispatchEvent(new Event(OPEN_ACCOUNT_EVENT))
}

export const notifyAccountChanged = (change: AccountChange) => {
  window.dispatchEvent(
    new CustomEvent<AccountChange>(ACCOUNT_CHANGED_EVENT, { detail: change })
  )
}
