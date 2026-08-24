import {
  classifyAddress,
  detectImageMimeFromMagicBytes,
  fetchImageSafely,
  isAllowedImageUrl,
} from "../lib/ssrf-safe-fetch"

describe("classifyAddress", () => {
  it("loopback（127.0.0.1／::1）不是 unicast", () => {
    expect(classifyAddress("127.0.0.1")).not.toBe("unicast")
    expect(classifyAddress("::1")).not.toBe("unicast")
  })

  it("private 網段（RFC1918）不是 unicast", () => {
    expect(classifyAddress("10.0.0.1")).not.toBe("unicast")
    expect(classifyAddress("172.16.0.1")).not.toBe("unicast")
    expect(classifyAddress("192.168.1.1")).not.toBe("unicast")
  })

  it("link-local（含雲端 metadata 網段 169.254.0.0/16）不是 unicast", () => {
    expect(classifyAddress("169.254.169.254")).not.toBe("unicast")
    expect(classifyAddress("fe80::1")).not.toBe("unicast")
  })

  it("carrier-grade NAT（100.64.0.0/10，Alibaba Cloud metadata 網段也在這裡）不是 unicast", () => {
    expect(classifyAddress("100.64.0.1")).not.toBe("unicast")
    expect(classifyAddress("100.100.100.200")).not.toBe("unicast")
  })

  it("IPv4-mapped IPv6（::ffff:127.0.0.1 這種常見繞過手法）不是 unicast", () => {
    expect(classifyAddress("::ffff:127.0.0.1")).not.toBe("unicast")
    expect(classifyAddress("::ffff:10.0.0.1")).not.toBe("unicast")
  })

  it("一般公開位址是 unicast", () => {
    expect(classifyAddress("8.8.8.8")).toBe("unicast")
    expect(classifyAddress("1.1.1.1")).toBe("unicast")
  })

  it("解析不出來的字串不會拋例外，回報 unparseable", () => {
    expect(classifyAddress("not-an-ip")).toBe("unparseable")
  })
})

describe("isAllowedImageUrl", () => {
  it("接受 http/https 網址", () => {
    expect(isAllowedImageUrl("https://example.com/a.png").ok).toBe(true)
    expect(isAllowedImageUrl("http://example.com/a.png").ok).toBe(true)
  })

  it("拒絕非 http/https 的 scheme", () => {
    const result = isAllowedImageUrl("file:///etc/passwd")
    expect(result.ok).toBe(false)
  })

  it("拒絕內嵌帳號密碼的網址", () => {
    const result = isAllowedImageUrl("https://user:pass@example.com/a.png")
    expect(result.ok).toBe(false)
  })

  it("拒絕不是合法網址的字串", () => {
    expect(isAllowedImageUrl("not a url").ok).toBe(false)
  })

  // 實測發現：hostname 本身就是 IP 字面值時，Node 的 net.connect() 完全
  // 不會呼叫 lookup 做 DNS 解析，safeLookup 因此永遠不會被觸發——等於
  // 整套 SSRF 防護被繞過。這幾個測試鎖住這個修正，不能再回歸。
  it("拒絕 URL 裡直接寫內部網段 IP 字面值（繞過 DNS 解析，safeLookup 不會被呼叫）", () => {
    expect(isAllowedImageUrl("http://169.254.169.254/latest/meta-data/").ok).toBe(
      false
    )
    expect(isAllowedImageUrl("http://127.0.0.1/x").ok).toBe(false)
    expect(isAllowedImageUrl("http://10.0.0.1/x").ok).toBe(false)
  })

  it("拒絕 URL 裡直接寫內部網段 IPv6 字面值（含中括號寫法）", () => {
    expect(isAllowedImageUrl("http://[::1]/x").ok).toBe(false)
    expect(isAllowedImageUrl("http://[fe80::1]/x").ok).toBe(false)
  })

  it("接受 URL 裡直接寫公開 IP 字面值", () => {
    expect(isAllowedImageUrl("http://8.8.8.8/x").ok).toBe(true)
  })
})

describe("detectImageMimeFromMagicBytes", () => {
  it("認得 PNG", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
    expect(detectImageMimeFromMagicBytes(png)).toBe("image/png")
  })

  it("認得 JPEG", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])
    expect(detectImageMimeFromMagicBytes(jpeg)).toBe("image/jpeg")
  })

  it("認得 GIF", () => {
    const gif = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
    expect(detectImageMimeFromMagicBytes(gif)).toBe("image/gif")
  })

  it("認得 WebP（RIFF....WEBP）", () => {
    const webp = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
    ])
    expect(detectImageMimeFromMagicBytes(webp)).toBe("image/webp")
  })

  it("不是支援的圖片格式回傳 null（例如 SVG／HTML 文字內容）", () => {
    const svg = Buffer.from("<svg></svg>", "utf8")
    expect(detectImageMimeFromMagicBytes(svg)).toBeNull()
  })

  it("空 buffer 回傳 null", () => {
    expect(detectImageMimeFromMagicBytes(Buffer.from([]))).toBeNull()
  })
})

describe("fetchImageSafely — 真的驗證 hook 在建立連線前就生效", () => {
  // 故意不用 port 1——fetch() 規格本身就有一份「禁用 port」清單（1 剛好
  // 在裡面），用那種 port 測不出我們自己的 SSRF guard 有沒有生效，只會
  // 測到 fetch() 內建的另一層保護。59999 不在那份清單裡。
  it("打 localhost 在真正發出連線前就被擋下來，不是連線逾時/被拒絕", async () => {
    const result = await fetchImageSafely("http://localhost:59999/x")
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toContain("拒絕存取內部/私有網段位址")
    }
  })

  it("打 127.0.0.1 一樣被擋下來", async () => {
    const result = await fetchImageSafely("http://127.0.0.1:59999/x")
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toContain("拒絕存取內部/私有網段位址")
    }
  })

  it("打雲端 metadata 位址（169.254.169.254）在發出請求前就被擋下來", async () => {
    const result = await fetchImageSafely(
      "http://169.254.169.254/latest/meta-data/"
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toContain("拒絕存取內部/私有網段位址")
    }
  })

  it("網址格式不合法時直接拒絕，不會嘗試連線", async () => {
    const result = await fetchImageSafely("not a url")
    expect(result.ok).toBe(false)
  })
})
