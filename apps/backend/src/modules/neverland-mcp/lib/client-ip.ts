import { BlockList, isIP } from "net"

/**
 * Cloudflare 節點網段，來源 https://www.cloudflare.com/ips/（2026-11-20 取得）。
 * 只有「實際連進來的那一跳」落在這些網段時，才採信 CF-Connecting-IP；
 * 直接連主機的人沒辦法用這個 header 偽造 IP。
 */
const CLOUDFLARE_RANGES = [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22",
  "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20",
  "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
  "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
  "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32",
  "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
]

const cloudflare = new BlockList()
for (const range of CLOUDFLARE_RANGES) {
  const [network, prefix] = range.split("/")
  cloudflare.addSubnet(network, Number(prefix), network.includes(":") ? "ipv6" : "ipv4")
}

export function isCloudflareIp(ip: string): boolean {
  const family = isIP(ip)
  if (!family) {
    return false
  }
  return cloudflare.check(ip, family === 6 ? "ipv6" : "ipv4")
}

function header(headers: Record<string, string | string[] | undefined>, name: string) {
  const value = headers[name]
  return Array.isArray(value) ? value.join(",") : value
}

/**
 * 訪客 IP。
 *
 * Coolify 的 Traefik 沒設 trustedIPs，會把 X-Forwarded-For 覆寫成實際連進來的
 * 位址，所以最後一跳就是真正的對端；Express 預設沒開 trust proxy，req.ip 只會是
 * Traefik 容器自己的 IP。對端是 Cloudflare 節點時，訪客 IP 在 CF-Connecting-IP；
 * 否則對端本身就是訪客。
 */
export function getClientIp(req: {
  headers: Record<string, string | string[] | undefined>
  ip?: string
}): string {
  const hops = (header(req.headers, "x-forwarded-for") ?? "")
    .split(",")
    .map((hop) => hop.trim())
    .filter(Boolean)
  const peer = hops.at(-1) || req.ip || "unknown"
  if (isCloudflareIp(peer)) {
    const visitor = header(req.headers, "cf-connecting-ip")?.trim()
    if (visitor && isIP(visitor)) {
      return visitor
    }
  }
  return peer
}
