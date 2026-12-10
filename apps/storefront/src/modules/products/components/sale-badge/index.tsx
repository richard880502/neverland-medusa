import type { CSSProperties } from "react"

/** 正式站 OceanWP 的 .onsale 圓標：深紅底、白字「-15%」，貼在商品圖左上角 */
const BADGE_STYLE: CSSProperties = {
  position: "absolute",
  top: 12.5,
  left: 12.5,
  zIndex: 2,
  width: 50,
  height: 50,
  borderRadius: "50%",
  background: "#9d0606",
  color: "#ffffff",
  fontFamily: "'Open Sans', Arial, sans-serif",
  fontSize: 12,
  fontWeight: 600,
  lineHeight: "50px",
  textAlign: "center",
  pointerEvents: "none",
}

export default function SaleBadge({ percent }: { percent: number | null }) {
  if (!percent) return null
  return (
    <span style={BADGE_STYLE} data-testid="sale-badge">
      -{percent}%
    </span>
  )
}
