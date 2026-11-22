<?php
/**
 * Plugin Name:       Neverland Medusa Bridge
 * Plugin URI:        https://neverland-shop.com
 * Description:       Medusa commerce bridge for WordPress, OceanWP, and Elementor. Provides product templates, cart, guest and member checkout, Medusa-backed customer accounts, order history, and ECPay payment handoff without WooCommerce.
 * Version:           1.0.0
 * Requires PHP:      7.4
 * Author:            Neverland
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       neverland-medusa
 *
 * Customer authentication uses a WordPress BFF session backed by Medusa
 * Auth. Guests can still check out without registering. ECPay payment
 * sessions are created by the Medusa payment provider and completed by its
 * signed server-to-server callback.
 *
 * NOTE: Phase 3 added a Category filter control to the "Medusa Product
 * Grid" widget (backward compatible — unset means "show all", same as
 * before) and a new "Medusa Single Product" widget with per-option variant
 * selection and add-to-cart, reusing the Phase 2 admin-post.php flow. See
 * includes/class-elementor-widget.php and
 * includes/class-single-product-widget.php.
 *
 * 2026-08-26: added "Cart Drawer" and "Member Popup" Elementor widgets
 * (includes/class-cart-drawer-widget.php, class-member-popup-widget.php) —
 * click-triggered slide panels reusing the existing mini-cart AJAX endpoint
 * and member login/register admin-post.php actions unchanged, just with a
 * different trigger/container. Intended for a site-wide Elementor "Header"
 * template (an elementor_library post, not a file — see
 * docs/FRAGILE_DEPENDENCIES.md section 六 for what that means for backups/
 * host migrations) that takes over OceanWP's native header via its built-in
 * Elementor Theme Builder support, with automatic fallback to the original
 * header if that template is unpublished or missing.
 *
 * 2026-09-07: added guest order claiming — a logged-in member can attach a
 * past guest order (identified by its order_code + checkout email, see
 * class-order-history-shortcode.php's claim form) to their account via
 * Medusa's built-in order-transfer workflow. See
 * includes/class-order-transfer-shortcode.php for the guest-facing
 * confirmation landing page ([medusa_accept_order_transfer], requires a
 * manually-created /accept-order-transfer/ page — not created by this
 * plugin, same as /reset-password/ and /verify-email/).
 *
 * 2026-09-07: fixed a bug where a member session whose Medusa customer
 * record had been deleted (a validly-signed token, but
 * GET /store/customers/me / POST /store/carts/:id/customer returning 404)
 * blocked every cart operation — including removing a line item — because
 * only HTTP 401 was treated as "session invalid, degrade to guest". See
 * class-cart-controller.php::maybe_attach_member() for the full story.
 *
 * 2026-09-08: added [medusa_order_status] — a guest order-status lookup
 * (order_code + checkout email → current payment/fulfillment status, no
 * login required). Before this, a guest who left the one-time checkout
 * confirmation page had no way at all to check on their order again (not
 * even a link in the confirmation email) — see
 * includes/class-order-status-shortcode.php and the backend's
 * workflows/lookup-order-status.ts for why this is a separate lookup from
 * the existing order-transfer/claim flow, not a shared one.
 *
 * 2026-09-08: added an out-of-stock policy the storefront never had before —
 * a variant whose Store API `inventory_quantity` is missing (inventory
 * tracking was never turned on for it) or is <= 0 is now treated as sold
 * out everywhere (grid cards, single-product page, quick view), disabling
 * add-to-cart instead of silently letting a visitor add something Medusa's
 * own cart API would only reject for variants that DO have tracking turned
 * on. See includes/functions.php's neverland_medusa_is_variant_sold_out()/
 * neverland_medusa_is_product_sold_out() for the policy itself.
 *
 * 2026-09-08: added a "要求取消訂單" action to the order-history table
 * ([medusa_order_history]) — a logged-in member can request cancellation of
 * one of their own orders. This only records the request (order metadata +
 * an admin feed notification) and never cancels anything itself; the actual
 * cancellation, and for credit-card orders an automatic ECPay refund via the
 * DoAction API, only happens once an admin reviews the request in Medusa and
 * performs the native "Cancel order" action there. See
 * class-member-controller.php::handle_request_cancellation() and the
 * backend's workflows/steps/request-order-cancellation.ts +
 * ecpay-payment/service.ts's refundPayment().
 *
 * 2026-09-09: added a self-service "更改密碼" form to the logged-in
 * account page ([medusa_member_account]) — deliberately does NOT reuse
 * Medusa's built-in /auth/customer/emailpass/update (that route only
 * accepts the short-lived JWT from the forgot-password flow; a normal
 * login session token gets rejected with `401 Invalid token`, confirmed
 * by direct testing). Calls a new backend endpoint instead
 * (POST /store/customers/me/change-password, see
 * class-medusa-client.php::change_password() and the backend's
 * workflows/steps/change-customer-password.ts) that re-verifies the
 * current password server-side before writing the new one. Also
 * restructured the account page's logged-in markup into a card with
 * divided sections (nvmd-account-card/nvmd-account-section in
 * widget.css) — it was previously one long unstyled stack of headings.
 *
 * 2026-09-09: replaced that single-page card layout with a real
 * WooCommerce-style two-column "My Account" (left nav + right content),
 * reusing WooCommerce's own `.woocommerce-MyAccount-navigation` markup/
 * CSS classes (confirmed against
 * themes/oceanwp/assets/css/woo/woocommerce.css — the list styling,
 * icons, and `.is-active` state are all real theme CSS; the two-column
 * flex layout itself is ours, since that rule lives in WooCommerce
 * core's own stylesheet, which isn't loaded — WooCommerce is disabled
 * on this site). Not a real WooCommerce endpoint (would need a rewrite
 * rule, which this plugin has always avoided) — tab switching is a
 * `?nvmd_tab=orders` query arg on the same /my-account/ URL, same
 * pattern the page's own `?nvmd_auth=register` toggle already used.
 *
 * 2026-09-09: email verification now goes through a new backend endpoint
 * (POST /store/customers/confirm-email-verification, see
 * class-medusa-client.php::confirm_email_verification()) instead of
 * calling Medusa's built-in /auth/verification/confirm directly. This
 * fixes a real bug — `email_verified_at` used to only get written when
 * the visitor still had an active login session at the moment they
 * clicked the verification link (see the old render_verify_email()),
 * silently doing nothing if they verified from a different device/
 * browser. It also triggers automatic guest-order reattachment: any
 * order placed as a guest under the same (now-verified) email gets its
 * `customer_id` re-pointed to the real member account, and the leftover
 * guest customer record is deleted — Medusa never merges a guest and a
 * registered customer record that share an email (confirmed directly),
 * so this has to happen at the order level. Runs asynchronously via a
 * `customer.email_verified` event/subscriber on the worker, not inline
 * in the verification API call. See the backend's
 * workflows/steps/{confirm-customer-email-verification,reattach-guest-orders}.ts
 * and subscribers/customer-email-verified.ts.
 *
 * 2026-09-09: fixed order-history table ([medusa_order_history]) layout on
 * both desktop and mobile. It borrows WooCommerce's real
 * `shop_table_responsive` class and `data-title` attributes, but the CSS
 * that actually reads `data-title` to collapse the table into stacked
 * cards on small screens lives in WooCommerce core's own stylesheet — not
 * loaded, since WooCommerce is disabled site-wide (same root cause as the
 * two-column My Account layout above). Confirmed live at 375px width: all
 * five columns squeezed into a single un-collapsed table, the 商品 column
 * compressed to ~50px (one Chinese character per line), and the 動作
 * column's cancellation button pushed almost entirely off-screen. Also
 * fixed a desktop issue: an unbounded 商品 column stretches to fit a long
 * product title and steals space from 動作, wrapping the "要求取消訂單"
 * button's text into an unreadable multi-line block. Added our own
 * responsive CSS (widget.css, same 767px breakpoint as the account-layout
 * fix) plus width/white-space constraints on the order-number, items, and
 * actions cells. See templates/order-history.php (added a
 * `woocommerce-orders-table__cell-order-items` class for CSS targeting).
 *
 * 2026-09-09: fixed a regression from the fix above, found immediately by
 * live testing — `white-space: nowrap` was applied to the whole 動作 `<td>`
 * to keep the "要求取消訂單" button on one line, but that property inherits
 * into the `<details>` form it expands into (textarea + submit button),
 * forcing the entire form to stay unwrapped and blowing up the whole
 * table's width, squeezing every other column in that row. Scoped the
 * `nowrap` down to just the collapsed `<summary>` button instead, and gave
 * the expanded form its own `white-space: normal` + `max-width`. See
 * widget.css's 2026-09-09 order-history section.
 *
 * 2026-09-09: fixed the guest-order-claim lookup
 * (POST /store/order-transfer/lookup, class-order-history-shortcode.php's
 * claim form) silently failing whenever a member pasted the order code
 * exactly as displayed elsewhere in the UI — every order-code display in
 * this plugin (order-history table, order-confirmation page) shows it with
 * a leading `#` (e.g. `#NL20260815-X7K2P9`), but the lookup's format
 * validation required the code to start with `NL`, so a pasted `#`-prefixed
 * code always failed validation and returned the generic "not found"
 * response — indistinguishable from an actually-wrong code. Backend now
 * strips a leading `#` before validating (see the new
 * normalizeOrderCode() in workflows/steps/lookup-order-for-transfer.ts).
 *
 * 2026-09-10: fixed [medusa_verify_email] confirming the verification code
 * on plain GET page load. Caught live: a real account
 * (afreedom1345@gmail.com) got "驗證碼無效" on two consecutive attempts,
 * each only ~20 seconds after requesting a fresh code — far too soon for
 * the 15-minute expiry, pointing instead at something (mail client link
 * scanning, security software, etc.) pre-fetching the emailed link and
 * consuming the one-time code before the real click. Standard fix: GET
 * now only renders a landing page with a button; the actual confirmation
 * only happens on the POST that button triggers (new
 * CONFIRM_EMAIL_ACTION / handle_confirm_email() in
 * class-member-controller.php), so a passive prefetch can no longer
 * consume the code.
 *
 * 2026-09-10: while adding temporary diagnostic logging to verify the fix
 * above, caught the ACTUAL root cause of every "驗證碼無效" report from a
 * real site visit (the prefetch theory above was a reasonable hypothesis
 * but not what was actually happening) — class-medusa-client.php's
 * confirm_email_verification() has been calling
 * POST /store/customers/confirm-email-verification without the
 * x-publishable-api-key header ever since that endpoint was switched from
 * Medusa's core /auth/verification/confirm (2026-09-09 entry above),
 * which doesn't need that header. Every /store/* route does, so every
 * single verification confirmation coming from the real website has
 * been failing with "400 Publishable API key required" since that
 * switch — completely invisible to `medusa exec` or direct API testing
 * with manually-set headers, only reproducible from the actual site.
 * Fixed by passing `true` instead of `false` for that call's
 * include-publishable-key argument.
 *
 * 2026-09-11: redesigned [medusa_order_status]'s shipping section as an
 * Apple-style four-stage progress bar (headline + fill bar + stage labels,
 * per a screenshot the user provided of Apple's own order-status page),
 * replacing the old plain "出貨狀態"/"物流狀態" table rows. Stage labels
 * are type-aware — CVS pickup orders show 下達訂單/正在處理/備妥待取/
 * 已取貨, home-delivery orders (Medusa native fulfillment) show 下達訂單/
 * 正在處理/已出貨/已送達 — computed entirely on the backend
 * (deriveProgress() in workflows/steps/lookup-order-status.ts, unit
 * tested) so this template just renders whatever `$order['progress']`
 * says. Canceled orders and CVS "逾期未取，已退回" don't fit a linear
 * progress bar, so those render as a plain error notice instead.
 *
 * 2026-09-11: centered [medusa_order_status] and [medusa_order_history] —
 * both pages' outer wrapper `<div>` had no width constraint, so on wide
 * desktop viewports the content sat flush against the left edge with a
 * large blank area on the right (user-reported: "感覺必須得要置中不能偏
 * 左"). Added `max-width` + `margin: 0 auto` to
 * `.neverland-medusa-order-status` (720px, matching `.nvmd-account-card`)
 * and `.neverland-medusa-order-history` (960px, matching
 * `.nvmd-account-layout` — it has more table columns) in widget.css.
 *
 * 2026-09-11: [medusa_order_history]'s "訂單編號" cell is now a link to
 * [medusa_order_status] (`/track-order/?nvmd_order_code=...&nvmd_order_
 * email=...`) — a member could see an order in their own list but had no
 * way to view its shipping progress bar, since that only existed on the
 * separate guest-facing query page. Reuses that same page/template, so a
 * member sees exactly the same Apple-style progress bar the guest query
 * page shows (user request: "我覺得也要做的跟查詢訂單一樣"). Uses the
 * order's own `email` field, not the logged-in member's current email —
 * they're normally the same, but for a claimed old guest order the
 * order's original checkout email is what the query endpoint actually
 * matches against (see lookup-order-status.ts). Falls back to plain text
 * (no link) if either `order_code` or `email` is missing, rather than
 * linking to a query that can't resolve.
 *
 * 2026-09-11: [medusa_order_status] no longer shows the guest "enter your
 * order code + email" lookup form to a logged-in member — that form only
 * makes sense for someone with no account, and having it sit above the
 * order they just clicked into (from [medusa_order_history]) looked
 * redundant/undesigned (user: "會員頁面要分開不要顯示上面的框框"). A
 * logged-in member instead sees a "‹ 返回訂單記錄" link. Confirmed against
 * a real screenshot of Apple's own order-detail page (reached only by
 * clicking an order from your Apple order history) — it has no lookup
 * form either, just the order itself. Branches purely on login state
 * (`Neverland_Medusa_Member_Session::get_token()`), not on how the visitor
 * arrived at the page — simpler than a separate "came from order history"
 * flag, and a logged-in member should go through their own order list
 * anyway rather than hand-typing a lookup. Guests (not logged in) see the
 * form exactly as before.
 *
 * 2026-09-11: widened the "訂單記錄" (orders) tab of /my-account/ on
 * desktop (user: "電腦版的訂單紀錄區域我覺得可以再寬一些") — added a
 * `nvmd-account-layout--wide-content` modifier class, only applied when
 * `$active_tab === 'orders'` (member-account.php), bumping
 * `.nvmd-account-layout`'s max-width from 960px to 1100px and removing
 * `.nvmd-account-card`'s 720px cap for that tab only. Other tabs
 * (dashboard/profile/password/addresses) are unaffected. Mobile (<=767px,
 * where the sidebar already stacks above the content) needs no separate
 * handling — it's already constrained by the actual viewport width.
 *
 * 2026-09-11: [medusa_order_status]'s result header redesigned to match
 * Apple's real order-detail page layout — confirmed directly (via Claude
 * in Chrome, connected to the user's own logged-in Apple account) rather
 * than just from a screenshot this time: order number + order date moved
 * out of the big heading into a small right-aligned meta block
 * (`.nvmd-order-status__meta`), heading changed from "訂單 #xxx" to a
 * generic "訂單詳細資訊" so the code isn't shown twice. Removed the now-
 * redundant "訂購日期" row from the summary table. User: "對啊這樣比較
 * 好看" after seeing the real Apple page confirmed this arrangement.
 *
 * 2026-09-11: fixed "訂單總計" showing NT$0 for some canceled orders
 * (user: "訂單總計的金額為什麼怪怪的") — confirmed via real order data
 * (sharmy0131@gmail.com's 5 orders) that Medusa's `order.total` drops to 0
 * whenever the order's `payment_collections[0].status` is "canceled",
 * even though the item/shipping amounts are unchanged; `subtotal` (=
 * item_total + shipping_total - discount_total) is unaffected and always
 * reflects what the order was actually for. Switched
 * [medusa_order_status] (backend: workflows/steps/lookup-order-status.ts),
 * [medusa_order_history] (class-medusa-client.php's get_customer_orders()
 * + order-history.php), and order-confirmation.php to display `subtotal`
 * instead of `total`, each with a `?? total` fallback in case that field
 * is ever unavailable.
 *
 * 2026-09-11: added a coupon/promotion code form to the checkout page
 * (user: "結帳頁面沒有輸入折價卷的地方") — this UI already existed on
 * templates/cart.php but was missing on templates/checkout-form.php.
 * Reuses the exact same backend action as the cart page
 * (`Neverland_Cart_Controller::CART_FORM_ACTION`'s `nvmd_apply_coupon`
 * branch, `REMOVE_COUPON_ACTION`) — no new PHP controller code needed,
 * since that handler already operates on "the current cart" (not
 * "the cart page specifically") and redirects back via `wp_get_referer()`.
 * Placed as a separate `<form>` before the main `<form name="checkout">`
 * rather than nesting it inside — browsers don't support nested forms;
 * real WooCommerce places its own checkout coupon form
 * (`woocommerce_checkout_coupon_form()`) the same way, as a sibling on
 * `woocommerce_before_checkout_form`, not nested. Also added the missing
 * "折扣" (discount) row to the order-review totals table, matching what
 * cart.php already shows.
 *
 * 2026-09-11: added a full member coupon wallet (user: "全部都要" after
 * seeing a screenshot of Uniqlo's 優惠券 page) — new
 * [medusa_coupon_wallet] shortcode (class-coupon-wallet-shortcode.php +
 * templates/coupon-wallet.php), a new "優惠券" tab in /my-account/
 * (member-account.php), a new claim-code handler on
 * Neverland_Medusa_Member_Controller (CLAIM_COUPON_ACTION), and checkout
 * auto-apply of any wallet-available coupons in
 * class-cart-shortcodes.php's render_checkout() (reuses the existing
 * add_promotion_code() mechanism, doesn't reimplement it). Backend: new
 * `neverland-coupon-wallet` Medusa module tracking which promotions each
 * customer has claimed (self-service or admin-issued), a new
 * customer-detail-page admin widget to issue a coupon directly, and an
 * `order.placed` subscriber that marks wallet entries used. See the
 * backend's own module docblock for the technical details (Medusa has no
 * native "list my available coupons" API or per-customer promotion
 * targeting — this is entirely new tracking on top of the Promotion
 * module, not something Medusa provided).
 *
 * 2026-09-11: moved the checkout coupon input from a separate `<form>`
 * above the whole checkout page into the "您的訂單" order-summary box
 * itself, between the totals table and the payment method list (user:
 * "折價卷或是折扣碼輸入想要在這一區不用在上面") — the previous separate
 * `<form>` placement was a direct consequence of browsers not supporting
 * nested `<form>` elements, but it meant the coupon box couldn't live
 * inside `#order_review`, whose two-column floated layout comes from the
 * theme's real WooCommerce CSS (`.woocommerce-checkout #order_review
 * {float:right}`) — that rule only matches elements actually inside
 * `<form class="woocommerce-checkout">`, confirmed by reading the live
 * page's matched CSS rules directly. Fixed by making the coupon apply/
 * remove controls part of the *same* checkout `<form>` instead of a
 * separate one — using dedicated submit-button names
 * (`nvmd_apply_coupon`/`nvmd_remove_coupon`, the button's own value
 * doubles as the code to remove, same technique already used by
 * `nvmd_remove_line_item` in class-cart-controller.php) so
 * `handle_checkout()` can tell a coupon action apart from a real order
 * submission and intercept it before the order-processing logic runs,
 * without needing a second nonce or action.
 *
 * 2026-09-12: centered `[medusa_verify_email]`'s message/button (previously
 * bare `<p>`/`<form>` with no wrapping container — nothing to center against)
 * by wrapping all four of its return paths in a new `.nvmd-verify-email` div
 * and enqueuing `neverland-medusa-widget` on that shortcode (it wasn't
 * enqueued there before). Also closed a real gap found while investigating
 * why a member's guest-order claim succeeded before their email was
 * verified: `handle_claim_order()` now requires
 * `customer.metadata.email_verified_at` to be set before transferring a
 * guest order, since the claim uses the checkout email as its proof of
 * ownership — an unverified email hasn't actually been proven to belong to
 * the member yet. Deliberately scoped to just this one action, not a
 * blanket login/registration gate (that's an already-confirmed separate
 * decision — see handle_register()'s docblock).
 *
 * 2026-09-12: polished [medusa_coupon_wallet]'s layout per user feedback on
 * a screenshot — the claim form's input + "領取" button now sit in one
 * flex row instead of two independent `<p>` elements (the button wasn't
 * aligned with the input before), and the 可使用／已使用／已失效 lists are
 * now click-to-switch tabs instead of three always-visible stacked
 * sections. Generalized panel-toggle.js's tab-switch helper (previously
 * hardcoded to the login/register popup's `.nvmd-panel`) to also work on
 * any section opting in via `data-nvmd-tabs`, rather than writing a second
 * copy of the same toggle logic.
 *
 * 2026-09-16: class-cache-flush-endpoint.php's webhook handler now also
 * purges the site's full-page HTML cache, not just the transient cache it
 * already flushed. Found while investigating a user report that the
 * "已售完" badge doesn't update in real time. Checked this environment
 * directly instead of trusting docs/FRAGILE_DEPENDENCIES.md's WP Rocket
 * description: WP Rocket isn't actually active here — Jetpack Boost's
 * Page Cache module is what's really generating the stale full-page
 * snapshots (`wp-content/boost-cache/`). Fires both `rocket_clean_domain()`
 * (guarded, for environments where WP Rocket really is active) and
 * Jetpack Boost's `jetpack_boost_clear_page_cache_all` action (a no-op
 * when that module isn't present), so guests stop seeing a stale
 * "in stock" page for hours after a product actually sells out.
 *
 * 2026-09-16 (same day, follow-up): the above turned out not to be the
 * actual cause on this environment — Jetpack Boost's Page Cache module is
 * present but its own config shows `"enabled":false`, and neither it nor
 * WP Rocket was ever actually serving a stale full-page snapshot here.
 * The real bug, found from a concrete repro (grid showed a product
 * 已售完, its own single-product page did not): this site has **Redis
 * Cache** active as a persistent object cache, and once that's active,
 * `get_transient()`/`set_transient()` route entirely through Redis
 * instead of `wp_options` — so `Neverland_Medusa_Client::flush_cache()`'s
 * direct `DELETE FROM wp_options` (class-medusa-client.php) was silently
 * deleting zero rows on every webhook-triggered flush, no error, nothing
 * to notice. The grid and single-product page cache the same product
 * under different transient keys (md5 of the full request URL, which
 * differs by `fields`/`limit`/etc.), so each was drifting independently,
 * only ever refreshing on its own 5-minute TTL. Fixed by adding a
 * `CACHE_KEY_REGISTRY_OPTION` that records every cache key `request()`
 * sets (capped/FIFO, see its docblock), so `flush_cache()` can call the
 * proper `delete_transient()` API on each one — which correctly reaches
 * whatever backend is actually active, Redis or not. The old direct SQL
 * sweep is kept alongside it for environments with no object cache.
 *
 * 2026-09-20: fixed a real "can't place a CVS order" report — reproduced
 * directly in a browser: pick a CVS (超商取貨) shipping option, pick a
 * store via ECPay's map page, and the round trip back to checkout (a real
 * page reload) silently re-checked 郵局宅配 (the first shipping option)
 * instead of the CVS option the customer just finished picking a store
 * for — even though the "取貨門市：..." line correctly kept showing under
 * the CVS option the whole time. Root cause in templates/checkout-form.php:
 * the shipping radio's `checked` state was hardcoded `checked(0, $index)`
 * — always the first option, completely ignoring both the customer's
 * actual choice and `$ecpay_cvs_selection` (the store choice, which
 * *is* correctly persisted in the cart's metadata and survives the
 * reload). A customer who didn't notice the radio had silently flipped
 * back and submitted anyway would place the order under the wrong
 * shipping method. Fixed by checking whichever option's
 * `ecpay_logistics_sub_type` matches `$ecpay_cvs_selection`'s, falling
 * back to the first option only when no CVS store has been chosen yet.
 *
 * 2026-09-21: fixed a second, separate checkout failure a customer hit
 * right after the fix above — a raw "Server returned HTTP 404: Customer
 * with id: X was not found" error leaking straight onto the checkout
 * page. Root cause confirmed directly against Medusa: some carts have a
 * stored `customer_id` pointing at a customer that no longer exists
 * (this project's own reattach-guest-orders workflow deletes duplicate
 * guest customers once a member's email verifies, and the 30-day
 * `nvmd_cart_id` cookie can easily outlive that cleanup). Medusa's core
 * `updateCartWorkflow` always resolves the customer by that stored id
 * first and throws NOT_FOUND immediately if it's gone — there's no Store
 * API way to clear a cart's bad `customer_id` once set, so the same cart
 * fails the same way on every future checkout attempt.
 * class-cart-controller.php::handle_checkout() now detects exactly this
 * error (is_stale_cart_customer_error()), and instead of surfacing it,
 * transparently migrates the cart to a fresh one
 * (migrate_cart_to_fresh_customer(): new cart in the same region, line
 * items and metadata — including any already-chosen 超商取貨 store —
 * carried over, cookie swapped) and retries once. Also hardened
 * class-coupon-wallet-shortcode.php to treat a 404 from
 * list_coupon_wallet() the same as a 401 (destroy the dead session)
 * instead of only handling expired tokens, since a customer-deleted
 * account looks the same shape of "this session can't go back."
 *
 * 2026-09-21: [medusa_order_status] now shows the CVS pickup store name
 * and logistics/dispatch number (user: "物流資訊其實也需要物流編號")
 * — previously the query page only showed the semantic Apple-style
 * progress (e.g. "已到店"), with no actual reference number a customer
 * could use at the counter, even though the admin's own "綠界物流資訊"
 * widget always had it. Backend (workflows/steps/lookup-order-status.ts)
 * now also returns `logistics_number` (ECPay's CVSPaymentNo — the
 * customer-facing dispatch number per ECPay's own docs, deliberately not
 * `all_pay_logistics_id`, which is ECPay's internal transaction id) and
 * `pickup_store_name` from the matching ecpay_logistics_order row.
 *
 * 2026-09-21: guests no longer lose everything they typed when a checkout
 * submission fails (user: "訪客如果下單失敗的話資料要重新填,這樣設計是
 * 合理的嗎") — this form has no JS/AJAX or session state of its own
 * (deliberate, see checkout-form.php's docblock), so every failure was a
 * full page redirect back to a freshly-rendered, blank form; only a
 * logged-in member's saved address ever repopulated anything, and even
 * that was their permanent profile, not what they'd just typed.
 * Considered both browser-side (autofill/localStorage — unreliable for
 * first-time visitors and fields browsers don't autofill; would also
 * introduce JS into a deliberately JS-free flow) and a full async
 * pre-validation architecture (the real fix in principle, but the
 * successful path still requires a genuine full-page POST to ECPay's
 * payment page per their own requirements, so async could only ever cover
 * the failure path — at the cost of a second, parallel dry-run validation
 * endpoint duplicating handle_checkout()'s own checks). Went with the
 * smaller fix instead: class-cart-controller.php now snapshots the
 * submitted billing/shipping/additional field values (and the "ship to
 * different address" checkbox state) into a short-lived transient keyed
 * by the cart id, saved once right after the form is parsed and before
 * any validation can fail, so every failure branch benefits without
 * touching each one. class-cart-shortcodes.php's render_checkout() reads
 * (and deletes) it once to prefill the form, taking priority over a
 * logged-in member's saved-address defaults.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit; // Exit if accessed directly.
}

define( 'NEVERLAND_MEDUSA_VERSION', '1.0.57' );
define( 'NEVERLAND_MEDUSA_PATH', plugin_dir_path( __FILE__ ) );
define( 'NEVERLAND_MEDUSA_URL', plugin_dir_url( __FILE__ ) );

require_once NEVERLAND_MEDUSA_PATH . 'includes/functions.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-medusa-client.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/functions-cart-tracker-bridge.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-settings-page.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-shortcode.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-checkout-fields.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-checkout-field-renderer.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-checkout-assets.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-cart-controller.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-cart-shortcodes.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-mini-cart-widget.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-member-session.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-member-controller.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-oceanwp-cart-icon.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-order-history-shortcode.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-coupon-wallet-shortcode.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-order-transfer-shortcode.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-order-status-shortcode.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-search-shortcode.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-rewrite-routes.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-current-product.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-oceanwp-product-layout.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-quick-view.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-cache-flush-endpoint.php';

/**
 * Bootstrap the settings page, Phase 1 shortcode, and the Phase 2 cart
 * controller + cart/checkout shortcodes. None of these depend on
 * Elementor being active, so they are wired up unconditionally.
 */
function neverland_medusa_bootstrap() {
	// WooCommerce 的 wc_template_redirect()（includes/wc-template-functions.php）
	// 在結帳頁偵測到「WooCommerce 自己的購物車」是空的，就會把訪客導回
	// /cart/，不會先讓頁面內容渲染。橋接期間所有真實的購物車活動都發生在
	// Medusa，WooCommerce 自己的購物車永遠是空的——不停用這個 filter，
	// 訪客一進 /checkout/（已經換成 [medusa_checkout] 短代碼）就會被導回
	// /cart/，看不到我們的結帳頁。這是 WooCommerce 官方提供的關閉點，
	// 不用改核心檔案。
	add_filter( 'woocommerce_checkout_redirect_empty_cart', '__return_false' );

	new Neverland_Medusa_Settings_Page();
	new Neverland_Medusa_Shortcode();

	$cart_controller = new Neverland_Cart_Controller();
	new Neverland_Cart_Shortcodes( $cart_controller );
	new Neverland_Mini_Cart_Widget();

	// 結帳版面沿用 WooCommerce 的 class 以相容 OceanWP 模板；這個類別
	// 負責在 WooCommerce 停用後接手載入佈景的 woo 樣式，避免版面裸奔。
	new Neverland_Checkout_Assets();
	new Neverland_Medusa_Member_Controller();
	Neverland_Medusa_Member_Session::register_renewal();

	new Neverland_OceanWP_Cart_Icon();
	new Neverland_Order_History_Shortcode();
	new Neverland_Coupon_Wallet_Shortcode();
	new Neverland_Medusa_Order_Transfer_Shortcode();
	new Neverland_Medusa_Order_Status_Shortcode();
	new Neverland_Search_Shortcode();
	new Neverland_Rewrite_Routes();
	new Neverland_Medusa_OceanWP_Product_Layout();
	new Neverland_Medusa_Quick_View();
	new Neverland_Medusa_Cache_Flush_Endpoint();
}
add_action( 'plugins_loaded', 'neverland_medusa_bootstrap' );

/**
 * Make clean product/category URLs available immediately after activation.
 * New Medusa products do not need a new WordPress page or another flush;
 * every handle is matched by the same generic rule.
 */
function neverland_medusa_activate() {
	$routes = new Neverland_Rewrite_Routes();
	$routes->add_rewrite_rules();
	flush_rewrite_rules();
}
register_activation_hook( __FILE__, 'neverland_medusa_activate' );

function neverland_medusa_deactivate() {
	flush_rewrite_rules();
}
register_deactivation_hook( __FILE__, 'neverland_medusa_deactivate' );

/**
 * Register the Elementor widgets ("Medusa Product Grid" and, since Phase 3,
 * "Medusa Single Product"), but only if Elementor is active. Guarding on
 * class_exists() prevents a fatal error when this plugin is activated
 * without Elementor present.
 *
 * @param \Elementor\Widgets_Manager $widgets_manager
 */
function neverland_medusa_register_elementor_widget( $widgets_manager ) {
	if ( ! class_exists( '\Elementor\Widget_Base' ) ) {
		return;
	}

	require_once NEVERLAND_MEDUSA_PATH . 'includes/class-elementor-widget.php';
	require_once NEVERLAND_MEDUSA_PATH . 'includes/class-single-product-widget.php';
	require_once NEVERLAND_MEDUSA_PATH . 'includes/class-product-component-widgets.php';
	require_once NEVERLAND_MEDUSA_PATH . 'includes/class-cart-drawer-widget.php';
	require_once NEVERLAND_MEDUSA_PATH . 'includes/class-member-popup-widget.php';

	$widgets_manager->register( new \Neverland_Medusa_Product_Grid_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Single_Product_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Title_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Navigation_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Gallery_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Price_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Purchase_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Meta_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Tabs_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Related_Products_Widget() );
	$widgets_manager->register( new \Neverland_Cart_Drawer_Widget() );
	$widgets_manager->register( new \Neverland_Member_Popup_Widget() );
}
add_action( 'elementor/widgets/register', 'neverland_medusa_register_elementor_widget' );

/**
 * Register the Phase 7C "Medusa Product" dynamic tag group (Title,
 * Description, Price, Thumbnail), guarded the same way as the widgets
 * above — only if Elementor is active.
 *
 * @param \Elementor\Core\DynamicTags\Manager $manager
 */
function neverland_medusa_register_elementor_dynamic_tags( $manager ) {
	if ( ! class_exists( '\Elementor\Core\DynamicTags\Tag' ) ) {
		return;
	}

	require_once NEVERLAND_MEDUSA_PATH . 'includes/class-elementor-dynamic-tags.php';

	neverland_medusa_register_dynamic_tags( $manager );
}
add_action( 'elementor/dynamic_tags/register', 'neverland_medusa_register_elementor_dynamic_tags' );
