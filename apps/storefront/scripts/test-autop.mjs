// Run: node apps/storefront/scripts/test-autop.mjs
import assert from "node:assert/strict"
import { autop } from "../src/lib/util/autop.ts"

const t = (name, input, expected) => {
  assert.equal(autop(input), expected, name)
  console.log("ok  ", name)
}

t("blank line starts a new paragraph", "a\n\nb", "<p>a</p>\n<p>b</p>")
t("single newline becomes a line break", "a\r\nb", "<p>a<br />\nb</p>")
t(
  "newlines between table tags add nothing",
  '<table>\r\n<tbody>\r\n<tr>\r\n<td style="width: 25%">M</td>\r\n<td>62</td>\r\n</tr>\r\n</tbody>\r\n</table>',
  '<table><tbody><tr><td style="width: 25%">M</td><td>62</td></tr></tbody></table>'
)
t(
  "newlines between list tags add nothing",
  "<ul>\n<li>a</li>\n<li>b</li>\n</ul>",
  "<ul><li>a</li><li>b</li></ul>"
)
t(
  "line breaks inside a cell are kept",
  "<table>\n<tr>\n<td>a\nb</td>\n</tr>\n</table>",
  "<table><tr><td>a<br />\nb</td></tr></table>"
)
t(
  "text around a table keeps its own paragraphs",
  "Size\n<table>\n<tr>\n<td>M</td>\n</tr>\n</table>\nModel",
  "<p>Size</p>\n<table><tr><td>M</td></tr></table>\n<p>Model</p>"
)
