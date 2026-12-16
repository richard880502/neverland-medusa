import { randomBytes } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { Modules } from "@medusajs/framework/utils"
import sharp from "sharp"

import {
  createAdmin,
  httpSuite,
  seedStore,
  type Headers,
} from "../helpers/store"

const iphoneP3 = readFileSync(
  join(process.cwd(), "integration-tests", "fixtures", "iphone-p3.heic")
)

// 送給路由的是 base64 字串，存檔模組收到的是解回來的位元組
type Upload = {
  filename: string
  mimeType: string
  content: string
  access: "public"
}

type StoredFile = {
  filename: string
  mimeType: string
  content: Buffer
  access: "public"
}

const uploadOf = (
  filename: string,
  mimeType: string,
  buffer: Buffer
): Upload => ({
  filename,
  mimeType,
  content: buffer.toString("base64"),
  access: "public",
})

httpSuite(({ api, getContainer }) => {
  let admin: { userId: string; headers: Headers }
  let createFiles: jest.Mock

  beforeAll(async () => {
    await seedStore(getContainer())
    admin = await createAdmin(api, getContainer())
  })

  // 宣告測試時 getContainer() 還是 null，模組與 spy 都要等到 beforeEach
  beforeEach(() => {
    const fileService = getContainer().resolve(Modules.FILE)

    // 存檔模組不打真的：這個測試只驗證 middleware 交出去的是什麼。
    createFiles = jest.fn((files: StoredFile[]) =>
      Promise.resolve(
        files.map((file, index) => ({
          id: `file_${index}`,
          url: `https://cdn.test/${index}.jpg`,
        }))
      )
    )
    jest
      .spyOn(fileService, "createFiles")
      .mockImplementation(createFiles as unknown as typeof fileService.createFiles)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  const upload = async (files: Upload[]) => {
    const form = new FormData()
    for (const file of files) {
      form.append(
        "files",
        new Blob([new Uint8Array(Buffer.from(file.content, "base64"))], {
          type: file.mimeType,
        }),
        file.filename
      )
    }

    return api.post("/admin/uploads", form, {
      headers: admin.headers,
      validateStatus: () => true,
    })
  }

  const sentFile = (call = 0): StoredFile => createFiles.mock.calls[call][0][0]

  it("iPhone 的 HEIC 換成 JPEG，ICC 色彩描述檔留著", async () => {
    const response = await upload([
      uploadOf("IMG_0001.HEIC", "image/heic", iphoneP3),
    ])

    expect(response.status).toBe(200)

    const file = sentFile()
    expect(file.filename).toBe("IMG_0001.jpg")
    expect(file.mimeType).toBe("image/jpeg")
    expect(file.content.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]))
    expect(file.content.includes(Buffer.from("ICC_PROFILE"))).toBe(true)
  })

  it("3000x2400 的照片縮到最長邊 2000，而且真的變小", async () => {
    const original = await sharp(randomBytes(3000 * 2400 * 3), {
      raw: { width: 3000, height: 2400, channels: 3 },
    })
      .jpeg({ quality: 95 })
      .toBuffer()

    const response = await upload([
      uploadOf("photo.jpg", "image/jpeg", original),
    ])

    expect(response.status).toBe(200)

    const content = sentFile().content
    const metadata = await sharp(content).metadata()

    expect(metadata.width).toBe(2000)
    expect(content.length).toBeLessThan(original.length)
  })

  it("SVG 原封不動，副檔名也不改", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'
    )

    const response = await upload([
      uploadOf("logo.svg", "image/svg+xml", svg),
    ])

    expect(response.status).toBe(200)
    expect(sentFile().filename).toBe("logo.svg")
    expect(sentFile().mimeType).toBe("image/svg+xml")
    expect(sentFile().content).toEqual(svg)
  })

  it("偽造的 HEIC 直接退件，不會進到存檔", async () => {
    const header = Buffer.alloc(12)
    header.writeUInt32BE(12, 0)
    header.write("ftypheic", 4, "latin1")

    const response = await upload([
      uploadOf(
        "broken.heic",
        "image/heic",
        Buffer.concat([header, randomBytes(32)])
      ),
    ])

    expect(response.status).toBe(400)
    expect(createFiles).not.toHaveBeenCalled()
  })
})
