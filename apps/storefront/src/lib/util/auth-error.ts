/** 登入相關的錯誤訊息和密碼規則。後端回的是英文，不能直接給客人看。 */
export const MIN_PASSWORD_LENGTH = 8

export const AUTH_ERRORS = {
  wrongCredentials: "Email 或密碼不正確，請再試一次。",
  emailTaken: "這個 Email 已經註冊過了。請切換到「登入」，忘記密碼可以重設。",
  passwordTooShort: `密碼至少需要 ${MIN_PASSWORD_LENGTH} 個字元。`,
  unsupported: "這個帳號沒辦法在這裡登入，請聯絡客服。",
  unknown: "系統暫時沒有回應，請稍後再試。",
}

/** 後端對「已經註冊過」回的固定字串 */
const IDENTITY_EXISTS = "Identity with email already exists"
const WRONG_CREDENTIALS = "Invalid email or password"

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const isIdentityExistsError = (error: unknown): boolean =>
  messageOf(error) === IDENTITY_EXISTS

export function authErrorMessage(error: unknown): string {
  if (messageOf(error).includes(WRONG_CREDENTIALS)) {
    return AUTH_ERRORS.wrongCredentials
  }

  if (isIdentityExistsError(error)) {
    return AUTH_ERRORS.emailTaken
  }

  // 其他錯誤的內容對客人沒有意義，也可能透露系統細節
  return AUTH_ERRORS.unknown
}
