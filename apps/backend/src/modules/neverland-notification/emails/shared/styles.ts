/** 通知信共用的樣式。只有某一封信用得到的顏色或框，留在那封信自己的檔案。 */

const BRAND = "#2c2c2c"

export const page = {
  backgroundColor: "#f6f6f6",
  fontFamily:
    '-apple-system,BlinkMacSystemFont,"PingFang TC","Microsoft JhengHei",sans-serif',
}

export const container = {
  backgroundColor: "#ffffff",
  margin: "0 auto",
  padding: "32px 24px",
  maxWidth: "560px",
}

export const heading = {
  fontSize: "20px",
  fontWeight: 700,
  color: BRAND,
  margin: "0 0 24px",
}

export const paragraph = {
  fontSize: "14px",
  lineHeight: "1.6",
  color: "#333333",
}

export const button = {
  backgroundColor: BRAND,
  borderRadius: "6px",
  color: "#ffffff",
  fontSize: "14px",
  fontWeight: 700,
  textDecoration: "none",
  textAlign: "center" as const,
  display: "block",
  padding: "12px 20px",
  margin: "20px 0",
}

export const divider = {
  borderColor: "#eaeaea",
  margin: "20px 0",
}

export const infoBox = {
  backgroundColor: "#f9f9f7",
  border: "1px solid #eaeaea",
  borderRadius: "6px",
  padding: "12px 16px",
  margin: "16px 0",
}

export const infoText = {
  fontSize: "13px",
  lineHeight: "1.6",
  color: "#555555",
  margin: "2px 0",
}

export const productRow = {
  marginBottom: "12px",
}

export const productImageCell = {
  width: "76px",
  verticalAlign: "top" as const,
}

export const productImage = {
  borderRadius: "4px",
  objectFit: "cover" as const,
}

export const productTextCell = {
  verticalAlign: "top" as const,
}

export const productTitle = {
  fontSize: "14px",
  lineHeight: "1.6",
  color: BRAND,
  margin: 0,
}

export const productNote = {
  fontSize: "12px",
  lineHeight: "1.6",
  color: "#666666",
  margin: 0,
}

export const footer = {
  fontSize: "12px",
  lineHeight: "1.6",
  color: "#999999",
}
