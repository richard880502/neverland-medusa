import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"

import type { CopyStore } from "./last-good-copy"

/** 把最後一份存成 JSON 檔。讀寫失敗都不影響網站，只是少一份存檔。 */
export function fileCopyStore<T>(file: string): CopyStore<T> {
  let writes = 0

  return {
    async read() {
      try {
        return JSON.parse(await readFile(file, "utf8")) as T
      } catch {
        return null
      }
    },
    async write(data) {
      // 先寫暫存檔再改名，寫到一半被中斷也不會留下壞掉的存檔
      const temporary = `${file}.${process.pid}-${writes++}.tmp`
      try {
        await mkdir(path.dirname(file), { recursive: true })
        await writeFile(temporary, JSON.stringify(data))
        await rename(temporary, file)
      } catch (error) {
        console.warn(`[last-good-copy] could not save ${file}`, error)
      }
    },
  }
}
