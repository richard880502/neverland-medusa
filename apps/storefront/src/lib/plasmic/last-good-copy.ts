/**
 * 外部服務連不上時，改用上次成功拿到的那一份，不讓客人一直等。
 *
 * 規則寫在 docs/plasmic-selfhost.md「Plasmic 連不上時」。這個檔案不認識 Plasmic，
 * 才能單獨測試（scripts/test-last-good-copy.mjs）。
 */
export type CopyStore<T> = {
  read(): Promise<T | null>
  write(data: T): Promise<void>
}

export type OutageRules = {
  /** 手上有存檔時，最多等多久 */
  waitMs: number
  /** 沒有存檔時多等一下，因為退路只剩程式內建的版面 */
  waitWithoutCopyMs: number
  /** 失敗之後，隔多久才再問一次；這段時間直接用存檔，不讓每個客人都等 */
  retryAfterMs: number
}

type Options<T> = {
  load: () => Promise<T>
  /** 內容沒變就不重存 */
  versionOf: (data: T) => string
  store: CopyStore<T>
  rules: OutageRules
  onFailure: (error: unknown, hasCopy: boolean) => void
}

/** 回傳的函式不會丟錯：拿不到、也沒有存檔時回 null，由呼叫端顯示內建的版面 */
export function withLastGoodCopy<T>({
  load,
  versionOf,
  store,
  rules,
  onFailure,
}: Options<T>) {
  let copy: T | null = null
  let savedCopy: Promise<T | null> | null = null
  let retryAt = 0

  const loadAndKeep = async () => {
    const data = await load()
    const isNewVersion = !copy || versionOf(copy) !== versionOf(data)
    copy = data
    retryAt = 0
    if (isNewVersion) {
      void store.write(data)
    }
    return data
  }

  return async (): Promise<T | null> => {
    if (!copy) {
      savedCopy ??= store.read()
      const saved = await savedCopy
      // 讀檔的空檔可能已經拿到更新的一份，別用舊檔蓋掉
      copy ??= saved
    }
    if (Date.now() < retryAt) {
      return copy
    }

    try {
      // 逾時後才回來的結果，loadAndKeep 還是會存起來
      return await withTimeout(
        loadAndKeep(),
        copy ? rules.waitMs : rules.waitWithoutCopyMs
      )
    } catch (error) {
      retryAt = Date.now() + rules.retryAfterMs
      onFailure(error, copy !== null)
      return copy
    }
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`no answer within ${ms} ms`)),
      ms
    )
    promise.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}
