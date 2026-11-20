import { getClientIp, isCloudflareIp } from "../lib/client-ip"

describe("getClientIp", () => {
  it("uses CF-Connecting-IP when the peer is a Cloudflare edge", () => {
    expect(getClientIp({ headers: { "x-forwarded-for": "172.70.1.2", "cf-connecting-ip": "1.2.3.4" } })).toBe("1.2.3.4")
    expect(getClientIp({ headers: { "x-forwarded-for": "2a06:98c1:3120::5", "cf-connecting-ip": "2001:db8::1" } })).toBe("2001:db8::1")
  })

  it("ignores CF-Connecting-IP from a peer outside Cloudflare", () => {
    expect(getClientIp({ headers: { "x-forwarded-for": "45.9.9.9", "cf-connecting-ip": "6.6.6.6" } })).toBe("45.9.9.9")
    expect(getClientIp({ headers: { "x-forwarded-for": "162.158.10.10, 45.9.9.9", "cf-connecting-ip": "6.6.6.6" } })).toBe("45.9.9.9")
  })

  it("falls back to the peer, then req.ip", () => {
    expect(getClientIp({ headers: { "x-forwarded-for": "172.70.1.2", "cf-connecting-ip": "nope" } })).toBe("172.70.1.2")
    expect(getClientIp({ headers: {}, ip: "10.0.1.9" })).toBe("10.0.1.9")
    expect(getClientIp({ headers: {} })).toBe("unknown")
  })

  it("checks Cloudflare range edges", () => {
    expect(isCloudflareIp("104.23.255.1")).toBe(true)
    expect(isCloudflareIp("104.15.255.255")).toBe(false)
    expect(isCloudflareIp("garbage")).toBe(false)
  })
})
