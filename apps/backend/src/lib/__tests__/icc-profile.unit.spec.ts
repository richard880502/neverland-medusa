import { extractIccProfile, insertIccProfile } from "../icc-profile"

const fourcc = (value: string): Buffer => Buffer.from(value, "latin1")

// ftyp box：size(4) + "ftyp" + major(4) + 相容 brand（每個 4 bytes）
const ftyp = (major: string, compatible: string[] = []): Buffer => {
  const body = Buffer.concat([
    fourcc("ftyp"),
    fourcc(major),
    ...compatible.map((brand) => fourcc(brand)),
  ])
  const size = Buffer.alloc(4)
  size.writeUInt32BE(4 + body.length)

  return Buffer.concat([size, body])
}

const iccProfile = (length = 132): Buffer => {
  const profile = Buffer.alloc(length)
  profile.write("acsp", 36, "latin1")

  return profile
}

const colrBox = (
  profile: Buffer,
  options: { subtype?: string; size?: number } = {}
): Buffer => {
  const size = Buffer.alloc(4)
  size.writeUInt32BE(options.size ?? 12 + profile.length)

  return Buffer.concat([
    size,
    fourcc("colr"),
    fourcc(options.subtype ?? "prof"),
    profile,
  ])
}

const segment = (marker: number, body: Buffer): Buffer => {
  const length = Buffer.alloc(2)
  length.writeUInt16BE(body.length + 2)

  return Buffer.concat([Buffer.from([0xff, marker]), length, body])
}

// JPEG 開頭是 SOI，後面可能接著 APP0（JFIF）
const jpegStart = (withApp0: boolean): Buffer => {
  const soi = Buffer.from([0xff, 0xd8])
  if (!withApp0) return soi

  return Buffer.concat([
    soi,
    segment(0xe0, Buffer.concat([fourcc("JFIF\0"), Buffer.alloc(14)])),
  ])
}

// 抓出 SOI／APP0 之後的所有 APP2 區段（含 marker 與長度欄位）
const app2Segments = (jpeg: Buffer): Buffer[] => {
  const segments: Buffer[] = []
  let offset = 2

  if (jpeg[2] === 0xff && jpeg[3] === 0xe0) {
    offset = 4 + jpeg.readUInt16BE(4)
  }

  while (
    offset + 4 <= jpeg.length &&
    jpeg[offset] === 0xff &&
    jpeg[offset + 1] === 0xe2
  ) {
    const length = jpeg.readUInt16BE(offset + 2)
    segments.push(jpeg.subarray(offset, offset + 2 + length))
    offset += 2 + length
  }

  return segments
}

describe("extractIccProfile", () => {
  it("找到 colrprof 裡的 profile", () => {
    const profile = iccProfile()

    expect(extractIccProfile(colrBox(profile))?.equals(profile)).toBe(true)
  })

  it("rICC subtype 也找得到", () => {
    const profile = iccProfile()

    expect(
      extractIccProfile(colrBox(profile, { subtype: "rICC" }))?.length
    ).toBe(profile.length)
  })

  it("沒有 colr box 回傳 null", () => {
    expect(extractIccProfile(ftyp("heic", ["mif1"]))).toBeNull()
  })

  it("box size 超出檔案時回傳 null", () => {
    expect(
      extractIccProfile(colrBox(iccProfile(), { size: 99_999 }))
    ).toBeNull()
  })

  it("沒有 acsp magic 時回傳 null", () => {
    expect(extractIccProfile(colrBox(Buffer.alloc(132)))).toBeNull()
  })
})

describe("insertIccProfile", () => {
  it("插在 APP0 之後，原本的內容不變", () => {
    const jpeg = jpegStart(true)
    const result = insertIccProfile(jpeg, iccProfile())

    expect(result.subarray(0, jpeg.length).equals(jpeg)).toBe(true)
    expect(app2Segments(result)).toHaveLength(1)
    expect(app2Segments(result)[0].subarray(4, 16).toString("latin1")).toBe(
      "ICC_PROFILE\0"
    )
  })

  it("沒有 APP0 時直接接在 SOI 後面", () => {
    const result = insertIccProfile(jpegStart(false), iccProfile())

    expect(app2Segments(result)).toHaveLength(1)
  })

  it("超過 65519 bytes 會拆成兩段並正確編號", () => {
    const profile = iccProfile(100_000)
    const segments = app2Segments(insertIccProfile(jpegStart(false), profile))

    expect(segments).toHaveLength(2)
    expect(segments[0].subarray(16, 18)).toEqual(Buffer.from([1, 2]))
    expect(segments[1].subarray(16, 18)).toEqual(Buffer.from([2, 2]))
    // 第一段塞滿 65519，第二段放剩下的
    expect(segments[0].length).toBe(18 + 65_519)
    expect(segments[1].length).toBe(18 + (100_000 - 65_519))
    expect(
      Buffer.concat([segments[0].subarray(18), segments[1].subarray(18)]).equals(
        profile
      )
    ).toBe(true)
  })

  it("不是 JPEG 就原樣回傳", () => {
    const buffer = Buffer.from("definitely not a jpeg")

    expect(insertIccProfile(buffer, iccProfile()).equals(buffer)).toBe(true)
  })
})
