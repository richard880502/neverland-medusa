// Run: node apps/storefront/scripts/test-sanitize-html.mjs
import assert from "node:assert/strict"
import { sanitizeHtml } from "../src/lib/util/sanitize-html.ts"

const t = (name, input, check) => {
  const out = sanitizeHtml(input)
  try {
    check(out)
  } catch (e) {
    console.error("FAIL", name, "\n", out)
    throw e
  }
  console.log("ok  ", name)
}
const has = (s) => (o) => assert.ok(o.includes(s), `expected ${s} in ${o}`)
const lacks = (s) => (o) =>
  assert.ok(!o.toLowerCase().includes(s), `unexpected ${s} in ${o}`)

t("keeps basic", '<h2 style="text-align: center">T</h2>', (o) =>
  assert.equal(o, '<h2 style="text-align: center">T</h2>')
)
t(
  "table style",
  '<table style="border-collapse: collapse;width: 100%"><tbody><tr><td style="width: 25%;text-align: center">L</td></tr></tbody></table>',
  (o) => {
    has("border-collapse: collapse; width: 100%")(o)
    has("width: 25%; text-align: center")(o)
  }
)
t("drops script", "<p>a</p><script>alert(1)</script><p>b</p>", (o) => {
  lacks("script")(o)
  lacks("alert")(o)
  has("<p>b</p>")(o)
})
t("drops onerror", '<img src="https://x.test/a.jpg" onerror="alert(1)">', (o) => {
  lacks("onerror")(o)
  has('src="https://x.test/a.jpg"')(o)
})
t("blocks http img", '<img src="http://x.test/a.jpg">', (o) => lacks("src")(o))
t("blocks js href", '<a href="javascript:alert(1)">x</a>', (o) => lacks("href")(o))
t("blocks obfuscated js href", '<a href="jav&#x09;ascript:alert(1)">x</a>', (o) =>
  lacks("href")(o)
)
t("blocks data href", '<a href="data:text/html;base64,AAA">x</a>', (o) =>
  lacks("href")(o)
)
t(
  "allows https href + noopener",
  '<a href="https://a.test/?a=1&amp;b=2" target="_blank">x</a>',
  (o) => {
    has('href="https://a.test/?a=1&amp;b=2"')(o)
    has("noopener")(o)
  }
)
t(
  "style: drops position/url",
  '<p style="position:fixed;background:url(javascript:1);text-align:center">x</p>',
  (o) => {
    lacks("position")(o)
    lacks("url")(o)
    has("text-align: center")(o)
  }
)
t("style: bad width", '<td style="width: expression(alert(1))">x</td>', (o) =>
  lacks("expression")(o)
)
t("strips class/id", '<p class="a" id="b">x</p>', (o) => assert.equal(o, "<p>x</p>"))
t("unknown tag stripped, text kept", "<custom>hi</custom>", (o) =>
  assert.equal(o, "hi")
)
t("closes unclosed", "<p><b>x", (o) => assert.equal(o, "<p><b>x</b></p>"))
t("ignores stray close", "x</p>y", (o) => assert.equal(o, "xy"))
t("escapes stray <", "1 < 2 & 3", (o) => assert.equal(o, "1 &lt; 2 &amp; 3"))
t("drops comments", "a<!-- <script> -->b", (o) => assert.equal(o, "ab"))
t("iframe dropped", '<iframe src="https://e.test"></iframe>ok', (o) =>
  assert.equal(o, "ok")
)
t("quote breakout", '<a href="https://a.test/&quot; onclick=&quot;x">y</a>', (o) =>
  lacks('onclick="')(o)
)
t("empty", null, (o) => assert.equal(o, ""))
console.log("all passed")
