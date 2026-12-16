import { Worker } from "worker_threads"

import { extractIccProfile, insertIccProfile } from "./icc-profile"

/**
 * iPhone 預設拍 HEIC，Chrome 顯示不出來，後台上傳前一律轉成 JPEG。
 *
 * 轉檔丟到 worker_threads：heic-convert 的解碼是同步 WebAssembly，幾十 MB
 * 的照片會把整個 event loop 檔住，同一個行程裡其他 API 請求全部卡住。
 */

const HEIC_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "hevm",
  "hevs",
])

// AVIF 與 HEIC 共用 ftyp／brand 結構，但這是另一種格式，不碰。
const AVIF_BRANDS = new Set(["avif", "avis"])

const fourcc = (buffer: Buffer, offset: number): string =>
  buffer.subarray(offset, offset + 4).toString("latin1")

/**
 * 看 bytes 而不是副檔名：副檔名是使用者可以任意修改的，brand 不行。
 * 短檔／空檔直接回傳 false，不拋錯（上傳流程不該因為一個壞檔中斷）。
 */
export const isHeic = (buffer: Buffer): boolean => {
  if (buffer.length < 12) return false
  if (fourcc(buffer, 4) !== "ftyp") return false

  const declared = buffer.readUInt32BE(0)
  const end = Math.min(declared, buffer.length)
  const brands = [fourcc(buffer, 8)]
  for (let offset = 16; offset + 4 <= end; offset += 4) {
    brands.push(fourcc(buffer, offset))
  }

  if (brands.some((brand) => AVIF_BRANDS.has(brand))) return false

  return brands.some((brand) => HEIC_BRANDS.has(brand))
}

// 用 eval 版本：TS 原始檔路徑與 build 後的路徑不同，寫死檔案路徑一定有一個是壞的。
const WORKER_SOURCE = `
const { workerData, parentPort } = require("worker_threads")
const convert = require(workerData.modulePath)

;(async () => {
  try {
    const data = await convert({
      buffer: Buffer.from(workerData.buffer),
      format: "JPEG",
      quality: 0.9,
    })
    parentPort.postMessage({ ok: true, data })
  } catch (error) {
    parentPort.postMessage({
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    })
  }
})()
`

const WORKER_TIMEOUT_MS = 60_000

type ConvertMessage =
  | { ok: true; data: Uint8Array | ArrayBuffer }
  | { ok: false; message: string }

const convertInWorker = (buffer: Buffer): Promise<Buffer> =>
  new Promise<Buffer>((resolve, reject) => {
    const worker = new Worker(WORKER_SOURCE, {
      eval: true,
      workerData: { modulePath: require.resolve("heic-convert"), buffer },
    })

    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    // 只結算一次：逾時、worker 錯誤、正常訊息可能前後腳一起到。
    const settle = (run: () => void): void => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      run()
      void worker.terminate()
    }

    timer = setTimeout(() => {
      settle(() => reject(new Error("HEIC 轉檔逾時（60 秒）")))
    }, WORKER_TIMEOUT_MS)

    worker.on("message", (message: ConvertMessage) => {
      if (!message.ok) {
        settle(() => reject(new Error(message.message || "HEIC 轉檔失敗")))
        return
      }

      const { data } = message
      const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data
      settle(() => resolve(Buffer.from(bytes)))
    })

    worker.on("error", (error: Error) => {
      settle(() => reject(error))
    })

    worker.on("exit", (code: number) => {
      // 正常路徑會先收到 message；非 0 又沒收到訊息就是 worker 直接掛了。
      if (code !== 0) {
        settle(() => reject(new Error(`HEIC 轉檔程序中斷（exit code ${code}）。`)))
      }
    })
  })

export const heicToJpeg = async (buffer: Buffer): Promise<Buffer> => {
  const jpeg = await convertInWorker(buffer)
  const icc = extractIccProfile(buffer)

  return icc ? insertIccProfile(jpeg, icc) : jpeg
}

// 輸出統一成 JPEG，名稱裡的舊副檔名一律換掉，否則存檔之後
// 附檔名與內容對不上，有些瀏覽器與圖庫會因此拒絕開啟。
const CONVERTIBLE_EXTENSIONS = /\.(heic|heif|png|webp|jpe?g)$/i

export const toJpegFilename = (name: string): string => {
  const known = CONVERTIBLE_EXTENSIONS.exec(name)
  if (known) return `${name.slice(0, known.index)}.jpg`

  return `${name}.jpg`
}
