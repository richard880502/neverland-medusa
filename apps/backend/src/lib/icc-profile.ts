const ICC_TYPES = [
  Buffer.from("colrprof", "latin1"),
  Buffer.from("colrrICC", "latin1"),
]

/**
 * iPhone 的照片是 Display P3，少了 ICC profile 的 JPEG 在寬色域螢幕上
 * 會洗白。profile 藏在 colr box 裡，找不到就回傳 null（不影響轉檔成功與否）。
 */
export const extractIccProfile = (heic: Buffer): Buffer | null => {
  for (const type of ICC_TYPES) {
    let from = 0

    for (;;) {
      const hit = heic.indexOf(type, from)
      if (hit === -1) break
      from = hit + 1

      // box 起點在 type 前面 4 bytes（box size 欄位），profile 從 type 之後 8 bytes 開始
      if (hit < 4) continue
      const size = heic.readUInt32BE(hit - 4)
      const start = hit + 8
      const end = hit - 4 + size
      if (size < 12 || end > heic.length || end <= start) continue

      const profile = heic.subarray(start, end)
      if (profile.length < 128) continue
      // 資料裡隨機出現的 "colr" 沒有 acsp magic，用這個判斷真假
      if (profile.subarray(36, 40).toString("latin1") !== "acsp") continue

      return Buffer.from(profile)
    }
  }

  return null
}

const ICC_MARKER = 0xe2
const ICC_NAME = Buffer.from("ICC_PROFILE\0", "latin1")
// 單一 APP segment 的長度欄位只有 2 bytes，扣掉 marker、長度、名稱與編號，
// 一份 profile 最多只能放 65519 bytes，超過就要拆成多段。
const MAX_APP_PAYLOAD = 65519

export const insertIccProfile = (jpeg: Buffer, icc: Buffer): Buffer => {
  // 不是 JPEG 就不硬塞，原樣交回去（例如轉檔前就已經壞掉的檔）
  if (jpeg.length < 2 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg

  const total = Math.max(1, Math.ceil(icc.length / MAX_APP_PAYLOAD))
  const segments: Buffer[] = []

  for (let index = 0; index < total; index += 1) {
    const payload = icc.subarray(
      index * MAX_APP_PAYLOAD,
      (index + 1) * MAX_APP_PAYLOAD
    )
    const body = Buffer.concat([
      ICC_NAME,
      Buffer.from([index + 1, total]),
      payload,
    ])
    const length = Buffer.alloc(2)
    length.writeUInt16BE(body.length + 2)
    segments.push(
      Buffer.concat([Buffer.from([0xff, ICC_MARKER]), length, body])
    )
  }

  // 有 APP0（JFIF）時要排在它後面：部分檢視器只讀第一個 APPn。
  let offset = 2
  if (jpeg.length >= 6 && jpeg[2] === 0xff && jpeg[3] === 0xe0) {
    offset = 4 + jpeg.readUInt16BE(4)
  }

  return Buffer.concat([jpeg.subarray(0, offset), ...segments, jpeg.subarray(offset)])
}
