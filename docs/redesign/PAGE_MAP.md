# Page map

One row per design screen from `design/screens/screens.json` (170 screens in 7 groups). "Route and file today" is where that screen's job is done in the app now; "new" means nothing exists yet. Paths under `src/app` drop the route-group folder, so `customer/page.tsx` means `src/app/(dashboard)/customer/page.tsx`.

## Summary

| Group | Screens | Have a page today | New page or state | Needs backend that doesn't exist |
|---|---|---|---|---|
| 1 Discovery | 28 | 21 | 7 (Deals, product page, sign-in sheet) | product slugs, deals with end times, admin banner, categories table, follows |
| 2 Buying | 26 | 15 | 11 (order details route, placed, report) | ready status, pickup code, collect-by date, 1-hour limit, stock/price re-check, reports |
| 3 Talking | 18 | 14 | 4 (followed shops, Looking-for views) | chat ↔ product/order link, order events in chat, saved items in DB, follows, 7-day Looking-for |
| 4 Shop owner | 30 | 26 | 4 (My shop hub, handover, walk-in sale) | 1-hour countdown, handover code, walk-in sales, promo end date, services |
| 5 Accounts | 28 | 18 | 10 (reset, SMS code, shop steps, privacy, delete) | phone sign-in and SMS, password reset, delete with 30 days, shop payment numbers, special hours |
| 6 Info | 16 | 1 | 15 (all info, legal, 404, error, maintenance) | maintenance switch, content pages, error codes |
| 7 Admin | 24 | 15 | 9 (2-step, reports, moderation, disputes, categories, deals, broadcasts, content, team) | admin 2FA, roles, reports, disputes, categories, deals/banners, SMS broadcasts, content pages |

Totals: 170 screens, 110 with a page today, 60 new. "Have a page today" includes partial matches (a modal, a section inside another page).

### 1-discovery Discovery (28 screens)

| Screen | What it shows | Size | Route and file today | Notes |
|---|---|---|---|---|
| `Home-out-phone` | Home · logged out | phone | `/` · `(landing)/page.tsx` → `landing/Storefront` | Today a product-grid storefront with hero and trust badges. Becomes the shared feed with the welcome banner (correction 7). `/feed` holds today's public feed. |
| `Home-in-phone` | Home · signed in | phone | `/customer` · `customer/page.tsx`; shop owners `/shop` (5a) | Today a dashboard (profile checklist, trending shops). Becomes the same feed as logged out. Followed shops first needs follows (backend). |
| `Signin-sheet-phone` | Sign-in sheet (logged out, after tapping Add) | phone | new (closest: `landing/GuestAccountPrompt`) | Sheet opened by Add/like/save when logged out; must return to the same place. |
| `Home-out-desktop` | Home · logged out | desktop | `/` | Sidebar 240 + feed 600 + rail 320. |
| `Home-in-desktop` | Home · signed in | desktop | `/customer` | Same layout as logged out. |
| `Search-start-phone` | Search · start | phone | `/customer/search` · `components/SearchOverlay`, `landing/StoreSearch` | Recent and trending searches exist (`search/history`, `search/trending`). Trending must filter junk (spec 11). |
| `Search-results-phone` | Search · results | phone | `/customer/search` (`api/search/v2`) | Search is under `/customer` today, so logged-out visitors can't use it; needs a public route. |
| `Filter-sheet-phone` | Search · filters sheet | phone | `/` filters inside `Storefront` (URL params) | Facets come from hard-coded `lib/storeCategories.ts`, not one admin list. |
| `Search-empty-phone` | Search · no results | phone | `/customer/search` empty state | Offer a Looking-for post from no results. |
| `Search-results-desktop` | Search · results | desktop | `/customer/search` |  |
| `Category-phone` | Category | phone | `/?category=` in `Storefront` | No category route today. Needs a category list in the DB (backend). |
| `Category-desktop` | Category | desktop | `/?category=` |  |
| `Deals-phone` | Deals | phone | new | No deals model. Products have `originalPrice`/`discount`; promo posts have no end date. Live admin banner on top (correction 3). |
| `Deals-empty-phone` | Deals · none running | phone | new |  |
| `Deals-desktop` | Deals | desktop | new | Deals and banners (backend). Fields must fit (correction 4). |
| `Markets-phone` | Markets | phone | `/customer/locations` | Rename Locations → Markets. Public route needed for logged-out visitors. |
| `Markets-desktop` | Markets | desktop | `/admin/locations` |  |
| `Market-phone` | Market page | phone | `/customer/locations/[locationId]` | Show display names, never slugs. |
| `Market-desktop` | Market page | desktop | `/customer/locations/[locationId]` |  |
| `Storefront-phone` | Shop storefront | phone | `/customer/profile/[userId]`, `/shop/profile/[userId]`; owner view `/shop/virtual-shop` | Shop page is keyed by owner user id today. A public `/s/<shop>` style route would need a redirect from the old ones. |
| `Storefront-desktop` | Shop storefront | desktop | same | Follow button needs follows (backend). |
| `Product-phone` | Product page | phone | new (today `components/ProductDetailModal`) | Product page with its own URL `/p/<slug>` (spec 11). Products have no slug column (backend). |
| `Product-more-phone` | Product page · scrolled | phone | new | Reviews come from `api/reviews`. |
| `Quickview-phone` | Quick view sheet (choose size) | phone | `ProductDetailModal` / `ProductPreview` | Choose size: products have free-form `attributes`/`color`, no variants model (question). |
| `Product-desktop` | Product page | desktop | new |  |
| `Quickview-desktop` | Quick view dialog (choose size) | desktop | `ProductDetailModal` |  |
| `Post-phone` | Post with comments | phone | `/post/[postId]` · `post/PostDetailView`, `post/CommentThread` | Likes/dislikes exist; design has thumbs-up like only. |
| `Post-desktop` | Post with comments | desktop | `/post/[postId]` |  |

### 2-buying Buying (26 screens)

| Screen | What it shows | Size | Route and file today | Notes |
|---|---|---|---|---|
| `Cart-phone` | Cart · 2 shops | phone | `/cart` (landing) and `/customer/cart`; `landing/CartSheet` | Cart is a Zustand store. Split by shop already matches one-order-per-shop. |
| `Cart-issue-phone` | Cart · stock changed | phone | new state | Re-check stock and price when the cart opens (backend endpoint). |
| `Cart-empty-phone` | Cart · empty | phone | `/cart` empty |  |
| `Cart-desktop` | Cart · 2 shops | desktop | `/cart` |  |
| `Cart-empty-desktop` | Cart · empty | desktop | `/cart` |  |
| `Checkout-phone` | Checkout · pickup and contact | phone | `/customer/checkout` · `checkout/CheckoutPage` | Pickup and contact. Collect-by date is new (backend). |
| `Checkout-pay-phone` | Checkout · payment (scrolled) | phone | `/customer/checkout` | Cash or mobile money at pickup; online "Coming soon". Airtel Money/escrow flow exists today (question). |
| `Checkout-error-phone` | Checkout · phone number missing | phone | `/customer/checkout` | Phone number missing error. |
| `Checkout-desktop` | Checkout | desktop | `/customer/checkout` |  |
| `Placed-phone` | Order placed | phone | new (today redirects after placing) |  |
| `Placed-desktop` | Order placed | desktop | new |  |
| `Orders-phone` | My orders · active | phone | `/customer/orders` (filter active) |  |
| `Orders-past-phone` | My orders · past | phone | `/customer/orders` (filter completed/cancelled) |  |
| `Orders-empty-phone` | My orders · none yet | phone | `/customer/orders` empty |  |
| `Orders-desktop` | My orders | desktop | `/customer/orders` |  |
| `Order-ready-phone` | Order details · ready for pickup | phone | new route `/customer/orders/[orderId]` (today expanded inside the list, `orders/PickupJourney`, `OrderLifecycle`) | Pickup code (backend). There is no "ready" status today. |
| `Order-awaiting-phone` | Order details · awaiting shop | phone | new route | 1-hour reply countdown (backend). |
| `Order-completed-phone` | Order details · collected | phone | new route | Review entry point (reviews exist). |
| `Order-cancelled-phone` | Order details · cancelled by shop | phone | new route | Wording must not mention escrow/couriers (spec 11). |
| `Order-desktop` | Order details · ready for pickup | desktop | new route |  |
| `Cancel-sheet-phone` | Cancel order sheet | phone | cancel action in `/customer/orders` | Reason optional; `cancellationReason` exists. |
| `Report-phone` | Report a problem | phone | new | No reports model (backend). |
| `Report-sent-phone` | Report sent (toast on order) | phone | new |  |
| `Review-sheet-phone` | Review sheet | phone | review prompt in `/customer/orders` (`api/reviews`) |  |
| `Cancel-desktop` | Cancel order dialog | desktop | cancel action in `/customer/orders` |  |
| `Report-desktop` | Report a problem | desktop | new |  |

### 3-talking Talking (18 screens)

| Screen | What it shows | Size | Route and file today | Notes |
|---|---|---|---|---|
| `Messages-phone` | Messages | phone | `/customer/chat`, `/shop/chat` (`ChatListSimple`) | Rename Chat → Messages. |
| `Messages-empty-phone` | Messages · none yet | phone | `/customer/chat` empty |  |
| `Messages-desktop` | Messages | desktop | `/customer/chat` |  |
| `Chat-product-phone` | Chat · about a product | phone | `/customer/chat?chatId=` | Chat has no product/order link (backend). Safety line and quick replies are front end. |
| `Chat-order-phone` | Chat · about an order | phone | `/customer/chat?chatId=` | Pinned order and grey order-event lines need backend. |
| `Chat-attach-phone` | Chat · attach sheet | phone | `MessageInput` (image, file, voice exist) |  |
| `Chat-order-desktop` | Chat · about an order | desktop | `/customer/chat` |  |
| `Notifications-phone` | Notifications | phone | `/customer/notifications`, `/shop/notifications` | Group by Today / This week. |
| `Notifications-empty-phone` | Notifications · all caught up | phone | `/customer/notifications` empty |  |
| `Notifications-desktop` | Notifications | desktop | `/customer/notifications` |  |
| `Saved-phone` | Saved · products | phone | `/saved` (landing) and `/customer/saved` | Saved products are localStorage only today; price-drop and sold-out warnings need them in the DB (backend). |
| `Saved-shops-phone` | Saved · shops you follow | phone | new | Follows (backend). |
| `Saved-empty-phone` | Saved · nothing yet | phone | `/saved` empty |  |
| `Saved-desktop` | Saved | desktop | `/saved` |  |
| `Looking-compose-phone` | Looking for · write a post | phone | partly: `api/demand` used from search (`DemandRecord`) | Looking-for posts exist as demand records (30-day expiry today; design says 7). |
| `Looking-post-phone` | Looking for · your post and replies | phone | new view (`DemandResponse` holds shop replies with a product) |  |
| `Looking-compose-desktop` | Looking for · write a post (dialog) | desktop | new dialog |  |
| `Looking-post-desktop` | Looking for · your post and replies | desktop | new |  |

### 4-shop-owner Shop owner tools (30 screens)

| Screen | What it shows | Size | Route and file today | Notes |
|---|---|---|---|---|
| `Owner-home-phone` | Shop home | phone | `/shop` (5a; `/shop/feed` redirects; `/shop/overview` still separate) | Needs-you-now block, today's numbers, composer, last post with results. |
| `Owner-home-desktop` | Shop home | desktop | `/shop` (5a) |  |
| `Compose-type-phone` | Post · choose a type | phone | composer in `/shop` (5a) | 4 post types map onto today's 8 DB types (question). |
| `Compose-promo-phone` | Post · promotion | phone | composer in `/shop` (5a) | Promo end date is new (backend). |
| `Compose-preview-phone` | Post · preview | phone | new step |  |
| `Compose-desktop` | Post · promotion (dialog) | desktop | composer in `/shop` (5a) |  |
| `Products-phone` | Products | phone | `/shop/products` (5b) |  |
| `Products-empty-phone` | Products · none yet | phone | `/shop/products` empty |  |
| `Products-desktop` | Products | desktop | `/shop/products` | Table component. |
| `Product-add-photos-phone` | Add product · 1 photos | phone | `/shop/products/new` (5b) | Single modal today → 3 steps. Services (no stock) are new (question). |
| `Product-add-details-phone` | Add product · 2 details | phone | `/shop/products/new` (5b) | Category from the one admin list (backend). |
| `Product-add-stock-phone` | Add product · 3 stock | phone | `/shop/products/new` (5b) |  |
| `Product-edit-desktop` | Edit product | desktop | `/shop/products/<id>` (5b) |  |
| `Sorders-phone` | Shop orders · new | phone | `/shop/orders` | 1-hour countdown (correction 1, backend auto-cancel). Built in 5c. |
| `Sorder-new-phone` | Shop order · new | phone | `/shop/orders/<id>` (new page) | Built in 5c; notifications open it. |
| `Sorder-decline-phone` | Shop order · decline sheet | phone | decline/cancel in `/shop/orders` and `/shop/orders/<id>` | Reason on the order; optional message to the buyer's chat; optional sold out. Built in 5c. |
| `Sorder-handover-phone` | Shop order · hand over with code | phone | `/shop/orders/<id>` when ready | Pickup code + payment method at handover. Built in 5c. |
| `Sorders-desktop` | Shop orders | desktop | `/shop/orders` | Built in 5c. |
| `Myshop-phone` | My shop | phone | `/shop/my-shop` (new; `/shop/overview` and `/shop/virtual-shop` redirect) | Built in 5d. |
| `Analytics-phone` | Analytics | phone | `/shop/analytics` | Top shops → Top products. Built in 5d. |
| `Analytics-desktop` | Analytics | desktop | `/shop/analytics` | Built in 5d. |
| `Salesbook-phone` | Sales book | phone | `/shop/sales` | Built in 5e (no profit or capital in the design). |
| `Salesbook-add-phone` | Sales book · record a sale | phone | sheet on `/shop/sales` | Walk-in sales lowering stock, 10-minute undo. Built in 5e. |
| `Smart-phone` | Smart products | phone | `/shop/smart-products` | Built in 5e. |
| `Salesbook-desktop` | Sales book | desktop | `/shop/sales` | Built in 5e; Download is a CSV of the chosen sales. |
| `Setup-phone` | Setup checklist | phone | `/shop/setup` | Built in 5f; the hours step now checks real opening hours. |
| `Verify-upload-phone` | Verification · upload | phone | `/shop/verify` | Built in 5f: NRC front/back, shop sign, owner in shop, optional papers; private uploads. |
| `Verify-pending-phone` | Verification · being checked | phone | `/shop/verify` | Built in 5f. |
| `Verify-rejected-phone` | Verification · needs a new photo | phone | `/shop/verify` (`rejectedReason`) | Built in 5f; one reason, not per photo. |
| `Verify-desktop` | Setup and verification | desktop | `/shop/verify` with the setup rail | Built in 5f. |

### 5-accounts Accounts and settings (28 screens)

| Screen | What it shows | Size | Route and file today | Notes |
|---|---|---|---|---|
| `Signin-phone` | Sign in | phone | `/login` | Built in 6a with email (phone waits for SMS, B22). |
| `Signin-error-phone` | Sign in · wrong password | phone | `/login` error | Built in 6a; no lockout (Davy). |
| `Forgot-phone` | Forgot password | phone | `/forgot-password` + `api/auth/password-reset` | Built in 6a: link by email. |
| `Reset-phone` | Reset password · new password | phone | `/reset-password?token=` | Built in 6a (link, not a code). |
| `Signin-desktop` | Sign in | desktop | `/login` | Built in 6a. |
| `Signup-choose-phone` | Sign up · buy or sell | phone | `/signup` | Built in 6a. |
| `Signup-buyer-phone` | Sign up · buyer details | phone | `/signup` | Built in 6a with email; no Terms box until Phase 7. |
| `Signup-code-phone` | Sign up · phone code | phone | not built | Waits for an SMS provider (B22). |
| `Signup-desktop` | Sign up · buyer | desktop | `/signup` | Built in 6a. |
| `Shopup-about-phone` | Open a shop · 1 your shop | phone | `/shop/open` | Built in 6a. |
| `Shopup-location-phone` | Open a shop · 2 location | phone | `/shop/open` | Built in 6a (OpenStreetMap tiles). |
| `Shopup-payments-phone` | Open a shop · 3 payments | phone | `/shop/open` | Built in 6a: `shop_payment_methods`. |
| `Shopup-done-phone` | Open a shop · done | phone | `/shop/open` | Built in 6a. |
| `Shopup-desktop` | Open a shop · location | desktop | `/shop/open` | Built in 6a. |
| `Account-phone` | Account | phone | `/customer/settings` | Built in 6c. |
| `Profile-edit-phone` | Edit profile | phone | `/customer/settings/profile` | Built in 6c; email read-only. |
| `Alerts-phone` | Notification settings | phone | `/customer/settings/notifications` | Built in 6c: push per kind (no SMS or email yet). |
| `Privacy-phone` | Privacy and security | phone | `/customer/settings/privacy` (+ `/password`) | Built in 6c; Sign out everywhere else instead of devices. |
| `Appearance-phone` | Appearance | phone | `/customer/settings/appearance` | Built in 6c (theme only). |
| `Delete-sheet-phone` | Delete account sheet | phone | not built | Davy: not in 6c (B24). |
| `Settings-desktop` | Settings · notifications | desktop | `/customer/settings/*` with the section list | Built in 6c. |
| `Shopsettings-phone` | Shop settings | phone | `/shop/settings` | Built in 6d; saved location now loads. |
| `Location-phone` | Shop settings · location | phone | `/shop/settings/location` | Built in 6d. |
| `Hours-phone` | Shop settings · opening hours | phone | `/shop/settings/hours` | Built in 6d with special days. |
| `Payments-phone` | Shop settings · payments | phone | `/shop/settings/payments` | Built in 6d. |
| `Shopsettings-desktop` | Shop settings · profile | desktop | `/shop/settings/profile` | Built in 6d; link is /s/<id>. |
| `Public-profile-phone` | Public profile | phone | `/customer/profile/[userId]` | Built in 6e. |
| `Public-profile-desktop` | Public profile | desktop | `/customer/profile/[userId]` (+ `/shop/profile/[userId]`) | Built in 6e. |

### 6-info Info and system pages (16 screens)

| Screen | What it shows | Size | Route and file today | Notes |
|---|---|---|---|---|
| `Sell-phone` | Sell on Pakalale | phone | `/sell` | Built in 7a. |
| `Sell-desktop` | Sell on Pakalale | desktop | `/sell` | Built in 7a. |
| `How-phone` | How it works (buyers) | phone | `/how-it-works` | Built in 7a. |
| `How-desktop` | How it works (buyers) | desktop | `/how-it-works` | Built in 7a. |
| `Help-phone` | Help centre | phone | `/help` | Built in 7b. |
| `Help-article-phone` | Help article | phone | `/help/[slug]` | Built in 7b (draft articles). |
| `Contact-phone` | Contact Pakalale Help | phone | `/contact` | Built in 7b; no phone number yet. |
| `Help-desktop` | Help centre · article | desktop | `/help`, `/help/[slug]` | Built in 7b. |
| `Legal-phone` | Legal pages · returns | phone | `/legal/[slug]` | Built in 7b; undecided text marked. |
| `Legal-desktop` | Legal pages · returns | desktop | `/legal/[slug]` | Built in 7b. |
| `Notfound-phone` | Page not found (404) | phone | `src/app/not-found.tsx` | Built in 7c. |
| `Error-phone` | Something went wrong | phone | `src/app/error.tsx`, `global-error.tsx` | Built in 7c. |
| `Offline-phone` | Offline (cached feed) | phone | offline bar in AppFrame + `public/offline.html` | Built in 7c; no cached feed after reload. |
| `Maintenance-phone` | Maintenance | phone | `MAINTENANCE_MODE=1` (root layout) | Built in 7c. |
| `Notfound-desktop` | Page not found (404) | desktop | `src/app/not-found.tsx` | Built in 7c. |
| `Maintenance-desktop` | Maintenance | desktop | `MAINTENANCE_MODE=1` (root layout) | Built in 7c. |

### 7-admin Admin (24 screens)

| Screen | What it shows | Size | Route and file today | Notes |
|---|---|---|---|---|
| `Admin-signin-desktop` | Admin sign-in | desktop | `/chickenpoop` · `admin/AdminLoginClient` (`api/auth/admin-login`) | Hidden URL kept? (question). |
| `Admin-code-desktop` | Admin sign-in · 2-step code | desktop | new | Authenticator 2-step code (backend, ask first). |
| `Admin-home-desktop` | Admin dashboard | desktop | `/admin` · `admin/AdminShell`, `AdminCharts` | "No reply after 30 minutes" queue (corrections 1, 2). |
| `Admin-home-phone` | Admin dashboard | phone | `/admin` |  |
| `Verify-queue-desktop` | Verification queue | desktop | `/admin/shops` ("Shop Verification") |  |
| `Verify-review-desktop` | Verification · review a shop | desktop | `/admin/shops` detail | "Opened papers" audit entry is new. |
| `Verify-review-phone` | Verification · review a shop | phone | `/admin/shops` |  |
| `Shops-desktop` | Shops | desktop | `/admin/shops` |  |
| `Shop-admin-desktop` | Shop · admin view | desktop | `/admin/shops` detail | Suspend exists (`suspendedReason`). |
| `Users-desktop` | Users · with person panel | desktop | `/admin/users` | Masked phone numbers with logged reveal. |
| `Reports-desktop` | Reports queue | desktop | new | Reports (backend). |
| `Reports-phone` | Report · decide | phone | new |  |
| `Moderation-desktop` | Moderation (auto-flagged) | desktop | new | Auto-flagging (backend). |
| `Orders-admin-desktop` | Orders (all shops) | desktop | `/admin/transactions` | Rename to Orders. |
| `Dispute-desktop` | Dispute · decide a case | desktop | new | Disputes (backend). |
| `Markets-desktop` | Markets manager | desktop | `/admin/locations` |  |
| `Categories-desktop` | Categories manager (the one list) | desktop | new | Category table (backend). |
| `Deals-desktop` | Deals and banners | desktop | new | Deals and banners (backend). Fields must fit (correction 4). |
| `Broadcast-desktop` | Broadcasts (push and SMS) | desktop | new (`/admin/notifications` is an alert inbox, not broadcasts) | Push exists; SMS needs a provider. |
| `Analytics-admin-desktop` | Platform analytics | desktop | `/admin/revenue`, `/admin/opportunities` |  |
| `Content-desktop` | Content pages editor | desktop | new | Content pages stored in the DB (backend). |
| `Team-desktop` | Team and roles | desktop | partly: `AdminSubRole` + `lib/adminPermissions.ts` | Design roles Owner/Admin/Support/Moderator vs today super/finance/verification/support (question). |
| `Audit-desktop` | Audit log | desktop | `/admin/logs` (`AdminLog`) | Must be append-only. |
| `Settings-admin-desktop` | Platform settings | desktop | partly: `api/admin/rental-config` (`PlatformConfig`), no page |  |

## Pages in the app with no design

These stay working and keep their routes until Davy decides. None will be removed without asking.

| Route | What it is | Suggestion |
|---|---|---|
| `/feed` (landing) | Public community feed | Becomes the home feed; redirect `/feed` → `/`. |
| `/customer/cart`, `/customer/saved` | Signed-in copies of `/cart` and `/saved` | Keep one route each; redirect the other. |
| `/shop/overview` | Shop dashboard numbers | Becomes "Overview" under My shop. |
| `/shop/virtual-shop` | Owner's own storefront view | Becomes "Storefront" under My shop. |
| `/shop/visitors` | Who looked at the shop | No design. Keep, restyle with shared components, link from Analytics? |
| `/post/[postId]/likes`, `/post/[postId]/shares` | People who liked or shared | No design. Restyle as ListRow lists. |
| `/track/[token]` | Public delivery tracking link for Yango/inDrive drivers | Design says delivery is "Coming soon". Keep working, restyle minimally? |
| `/verify-email`, `/google-done` | Email link landing, Google popup hand-off | Keep; restyle in the auth layout. |
| `/admin/revenue`, `/admin/opportunities` | Monetisation: commissions, subscriptions, missed opportunities | Design's Platform analytics has no revenue/subscription view. Keep as extra admin pages? |
| `/admin/notifications` | Admin alert inbox | Design has Broadcasts instead. Keep both? |
| Delivery (Yango, inDrive) in checkout and orders (`DeliveryMap`, `DeliveryTracker`, `api/delivery/*`) | Live delivery booking | Design: delivery "Coming soon". Hide behind a flag or keep? |
| Airtel Money payment and escrow (`lib/escrow.ts`) | Online payment | Design: pay at pickup only, online "Coming soon". |
| Post dislikes, voice messages, shop subscriptions/rental, newsletter | Features without a design | Keep and restyle, or drop? |

## Design pages that need backend work

Full list with what each needs: `BACKEND_TODO.md`. In short:

- **Buying:** a "ready for pickup" status and the status-word mapping; pickup code; collect-by date; 1-hour auto-cancel; stock and price re-check endpoint; reports.
- **Discovery:** product slug and `/p/<slug>` route; deals with start/end times and live admin banners; one categories table; follows.
- **Talking:** chat linked to a product or order, order events as system messages; saved items stored server-side with alerts; Looking-for 7-day expiry and closing.
- **Shop owner:** handover (code + payment method, writes the sales book); walk-in sales with undo; promo end date; services without stock; per-shop payment numbers; special opening days.
- **Accounts:** phone-first sign-up and SMS codes (needs an SMS provider); working password reset; lockout; delete account with 30 days to undo; devices list; per-kind notification settings.
- **Info and system:** maintenance switch; content pages; error codes.
- **Admin:** 2-step code; new roles; masked phone reveal logged; reports, moderation, disputes; categories, deals and banners, broadcasts (SMS), content editor; platform settings page.
