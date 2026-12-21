# Redesign progress

Production branch: `main`  ·  Redesign branch: `redesign`
Hosting: **Vercel** (decided 15 Dec; the plan's Netlify steps don't apply)
Redesign preview: the Vercel branch URL for `redesign` (Vercel dashboard > Deployments, filtered to the branch). Each phase has its own preview link on its pull request.

| Phase | Branch | Pull request | Status |
|---|---|---|---|
| 0 Set up and survey | redesign-00-setup | #8 | merged |
| 1a Database tables | redesign-01-schema | #9 | merged |
| 1 Foundations | redesign-01-foundations | #10 | merged |
| 2a Home and app frame | redesign-02a-home | #11 | merged |
| 2b Search, category, deals | redesign-02b-search | #12 | merged |
| 2c Markets, market page, storefront | redesign-02c-markets | #13 | merged |
| 2d Product page, quick view, post | redesign-02d-product | #14 | merged |
| 3a Cart, checkout, order placed | redesign-03-buying | #15 | merged |
| 3b My orders, order details, cancel, report, review | redesign-03b-orders | #16 | merged |
| 4a Messages and chat | redesign-04a-messages | #17 | merged |
| 4b Notifications and saved | redesign-04b-notifications | #18 | merged |
| 4c Looking for | redesign-04c-looking | #19 | merged |
| 5a Shop frame, shop home, posting | redesign-05a-shop-home | #20 | merged |
| 5b Products, add and edit a product | redesign-05b-products | #21 | merged |
| 5c Shop orders | redesign-05c-orders | #22 | merged |
| 5d My shop and analytics | redesign-05d-my-shop | #23 | merged |
| 5e Sales book and smart products | redesign-05e-sales | #24 | merged |
| 5f Shop setup and verification | redesign-05f-setup | #25 | merged |
| 6a Sign in, sign up, reset password, open a shop | redesign-06a-sign-in | #26 | merged |
| 6b Open a shop | (built in 6a) | | folded into 6a |
| 6c Account, profile, alerts, privacy, appearance, delete | redesign-06c-account | #27 | merged |
| 6d Shop settings | redesign-06d-shop-settings | #28 | merged |
| 6e Public profile | redesign-06e-profile | #29 | merged |
| 7a Sell on Pakalale, How it works | redesign-07a-info | #30 | merged |
| 7b Help, contact and legal pages | redesign-07b-help | #31 | merged |
| 7c 404, error, offline, maintenance | redesign-07c-system | #32 | merged |
| 8a Admin frame, sign-in, dashboard, orders | redesign-08a-admin | #33 | merged |
| 8b Verification, shops, users | redesign-08b-admin-shops | #34 | merged |
| 8c Reports and contact messages | redesign-08c-admin-reports | #35 | merged |
| 8d Markets, categories, deals and banners, broadcasts | redesign-08d-admin-catalogue | #36 | merged |
| 8e Analytics, content, team, audit log, settings | redesign-08e-admin-settings | #37 | merged |
| 9 Fixes outside the design | one branch per fix (list #38, 9a #39, 9b #40, 9c #41, 9d #42, 9e #43, 9f #44, 9g #45) | #38–#45 | merged |
| 10a Final check, fixes, release notes | redesign-10a-check | #46 | merged |
| 10b Bring main's newer commits into redesign | redesign-10b-sync-main | #47 | merged |
| 10c Signed-out session check answers "no user" | redesign-10c-auth-me | #49 | merged |
| 11a New look: colours, font, filled icons, cards without borders | redesign-11a-look | #50 | merged |
| 11b Feed post: edge to edge, attached product bar, photo layouts | redesign-11b-post | #51 | merged |
| 11c Customer home, logged out and signed in | redesign-11c-customer-home | #52 | merged |
| 11d Seller home | redesign-11d-seller-home | #53 | merged |
| 11e Photo uploads: shrink, whole photos, data saver | redesign-11e-photos | #54 | merged |
| 11f Photo focus and cut-outs | redesign-11f-photo-focus | #55 | merged |
| 11g Phone home no longer zooms out; desktop right column scrolls | redesign-11g-fixes | #56 | merged |
| 11h Tapping a product post's photo opens the product page | redesign-11h-photo-tap | #57 | merged |
| 11i Product cards, deal strips and product page use photo focus and cut-out tile | redesign-11i-product-photos | #58 | merged |
| 10 Release | redesign → main (Davy merges; checks passed 21 Dec, `CRON_SECRET` still to set) | | ready |

## Phase 11: livelier home and discovery (20 Dec 2026)

Follows Davy's local folder `pakalale-design-handoff/` (not committed). Where it differs from the app, Davy decided:

- Names, figures and nav items in the handoff are placeholders. The bottom nav and sidebar keep today's items; only their look changes.
- Visitors still add to the cart without signing in.
- "Finish your shop" keeps the app's own steps and count.
- Liking a post stays a thumbs-up, with a short animation on the tap (the one exception to "no bouncing").
- Light and dark both get the new look. The handoff is dark only, so the light values in `tokens.css` are ours.
- Our logo stays; the yellow "PM" tile was a placeholder.
- Photos (11b, approved 20 Dec): a `media` table holds each photo's size and main colour, keyed by its address (migration `20261220210000_media`, applied to the shared database). Uploads fill it; `scripts/measure-photos.ts` measured the 71 photos already uploaded. Pages crop through Cloudinary (`c_lfill,g_auto`), so the product stays in view and small photos are never enlarged.
- Home (11c): the guest welcome card, category shortcuts, market and deal strips, and a "Following" feed tab for signed-in people. New API: `GET /api/customer/home` (the order on its way and followed shops, new posts first), `feed/v2?filter=following`, and an `open` flag on markets from `discover/rail` (now up to 8). No schema change. The phone top bar slides away while scrolling down; the feed tabs stay pinned.
- Seller home (11d): the shop home is now the shared feed with the shop's numbers above it (phones) or beside it (desktop): sales this week with a 7-day chart, needs you now, stat tiles, finish your shop (same steps as the setup page), and trending in the market. `/api/shop/home` adds `week`, `trending`, `pendingOrders`, `products` and `averageOrder` and drops `lastPost`; `feed/v2` adds `reach` to the reader's own shop posts. Trending groups this week's sales by top-level category and shows a category only when at least 3 shops in the market list products in it. No schema change.
- Photos (11e): every image upload shrinks on the phone first (`src/lib/shrinkPhoto.ts`: upright, long edge 2048px, WebP or JPEG, metadata and GPS dropped). "Show whole photos" in the post form sets `media.show_whole`, and those photos show fitted on a blurred copy of themselves. Data saver (Appearance; on by itself when the phone's data saver is on, `src/lib/dataSaver.ts`) caps feed photos at 640px and shows one photo of a multi-photo post until tapped. A seller-set focal point is not built: it needs new columns, and Cloudinary's subject crop (`g_auto`) covers it for now. No schema change.
- Photo focus (11f, approved 20 Dec): migration `20261220230000_media_focus` adds `focus_x`, `focus_y` and `has_alpha` to `media` (applied to the shared database). In the post form the seller taps a photo to mark the product; that point keeps it in view wherever the photo is cropped (the page crops with `object-position`, since Cloudinary's `g_auto` would pick its own subject). Photos with see-through pixels, found on the phone while shrinking, show fitted on a light tile. Both apply to post photos; product cards don't carry media details yet.

## Working rules added by Davy (15 Dec 2026)

These extend `design/REDESIGN_PLAN.md`:

1. **Backend is in scope.** If a page's backend exists, restyle the page. If it doesn't, build the backend with the page (not only a placeholder behind a flag), and improve the workflow where it helps. Plan each backend piece in `BACKEND_TODO.md` before building it. Still ask before any schema migration, change to sign-in, payments or user data, or anything that deletes data.
2. **Commits:** plain, direct messages of 2–3 lines: a `redesign(<group>): …` subject plus a short body. No `Co-Authored-By` trailer.
3. **Motion:** add animation wherever it makes the app feel alive, within the design's motion rules (120ms colour changes, 150–200ms sheets, menus and toasts, no bouncing or parallax, and everything stops under "reduce motion").

## Branch naming

Git can't have a branch called `redesign` and also branches called `redesign/00-setup`, because `redesign` would have to be both a branch and a folder of branches. Phase branches are therefore named `redesign-00-setup`, `redesign-01-foundations` and so on. `redesign` doesn't track `main`, so a plain `git push` from it can never reach production.

## Phase 0 checklist
- [x] Read the plan, the PDF (sections 2–9 and 12) and the design-system README
- [x] `SURVEY.md`: stack, deployment, local run, screenshot plan
- [x] `PAGE_MAP.md`: 170 screens mapped, pages with no design, backend gaps
- [x] `BACKEND_TODO.md`: 37 backend items with phase and what they need
- [x] `PROGRESS.md` (this file)
- [x] `CLAUDE.md` pointer to the redesign
- [x] `design/` kept local and git-ignored (decided 15 Dec)
- [x] `redesign` branch pushed; `redesign-00-setup` pull request opened
- [x] Previews: Vercel builds every branch automatically

## Phase 1 checklist
- [x] Tokens, `pk-` component styles and motion in `src/styles/pakalale/`, mapped into Tailwind and shadcn
- [x] Inter self-hosted; toasts at bottom centre above the bottom nav
- [x] Dark mode: Light, Dark, Same as phone (default)
- [x] Lucide 1.80 at stroke 1.75; `Icons` meaning map; market-stall icon
- [x] Logo by theme, favicon and app icons
- [x] `src/lib/format.ts`: money, dates, relative times, order IDs in Lusaka time
- [x] 32 components in `src/components/pk/` (import from `@/components/pk`)
- [x] `/dev/components` gallery (404 in production, noindex)
- [x] `scripts/redesign/shoot.ts` screenshot comparison (`.redesign-shots/`, git-ignored)
- [x] CI runs on `redesign` and its pull requests
- [x] Database tables for later phases: migration `20261215090000_redesign_tables` (#9), applied to the shared database
- [ ] Emoji removed from the UI: done page by page as each page is redesigned. Files with emoji today: `admin/page.tsx`, `login/page.tsx`, `shop/feed/page.tsx`, `AdminLoginClient`, `ChatListSimple`, `ContactModal`, `FeedPost`, `Feed`, `SearchOverlay`, `VerificationSection`, `useGlobalSocket`

## Current phase: pages

Phase 2 has 9 pages, so it ships in four parts (the plan's limit is about 8 pages per pull request).

### 2a Home and the app frame
- [x] App frame for the storefront and the customer area: sidebar (240, or a 72 rail at 1024–1279), bottom nav per role with counts, one sign-in sheet. Tabs whose page isn't built yet stay hidden: Deals until 2b, public Markets until 2c.
- [x] Home, logged out (`/`): welcome banner, For you / Promos / Nearby, feed, rail with Near you and Sell on Pakalale
- [x] Home, signed in (`/customer`): Looking-for composer (desktop), same feed, rail with Near you and Shops to follow
- [x] Sign-in sheet: opened by Like, Save and Comment when logged out; finishes the tap after sign-in. (Add opened it too until question 12 was answered; since 2d visitors add freely and sign in at checkout.)
- [x] Old links: `/feed` → `/`; `/?q=`, `/?category=`… → `/search`, which shows the old product grid until 2b
- [x] Loading skeletons, empty states per filter, "Choose your market" for Nearby, error with Try again, delete-post dialog

Not carried over from the old customer dashboard: the "Complete your profile" card goes to the Account page in Phase 6. Its quick links are now the sidebar, and trending shops became "Shops to follow".

Shop owners keep the old frame and `/shop/feed` until Phase 5 (Owner home has its own design).

### 2b Search, category and deals
- [x] One search page for everyone (`/search`): recent searches (account history when signed in, this browser otherwise, each removable), Popular this week, category tiles; results in Products / Shops / Markets tabs, Follow on shop results
- [x] Filters in the URL so a filtered page can be shared and Back works: desktop panel (market with counts, price, in stock, verified shops, on sale), phone chips plus a filter sheet that says "Show N products", sort menu
- [x] Category page (`/c/<slug>`): subcategory chips, breadcrumb, "N products · N shops", 404 for unknown categories
- [x] Deals (`/deals`): live admin banner, "N deals end today", chips for Ending soon, categories that have deals and Near me (your market, when it has deals); "Ending soon" sorts by end time; end times read "Ends today / tomorrow / Fri / 12 Dec"
- [x] Live admin banner also at the top of the home feed (correction 3)
- [x] Empty search offers "Post Looking for" and shorter searches; Deals with no deals shows only its empty state
- [x] Old links: `/customer/search` → `/search`; the old home's department links (`/?category=Electronics`…) → their category page; other `/?category=` names search for the name
- [x] Product cards open the current product window until the product page arrives in 2d

Not carried over: the old customer search page's "request this product" form; "Post Looking for" replaces it and still records the demand signal. Search results no longer show a separate shop-name match list above products; shops have their own tab.

The category seed migration was applied to the shared database on 15 Dec.

### 2c Markets, market page and storefront
- [x] Markets (`/markets`), public: search, Nearest first (from your market, or your phone's location when you allow it), Most shops, Open now, map of markets; markets with no shops last, with "Sell here" for visitors
- [x] Market page (`/markets/<slug>`): photo, area, open now and hours, shops and products, shop rating; Directions and Map; Shops (with Follow, and "Popular here" on desktop), Products, Posts tabs; "No shops here yet" state
- [x] Storefront (`/s/<shop>`), public: cover and logo, category · market · open until, products and followers; Follow, Message, Call; Products with category chips, Posts, Reviews, About (desktop: About and Reviews beside the products); "Not taking orders" banner
- [x] Opening hours read the way buyers do: "Open now", "Closes 22:00", "Open until 18:00", "Mon–Fri 08:00–18:00 · Sat 09:00–17:00". Hours a shop never set are not shown (the old storefront showed default times as if they were the shop's)
- [x] Phone numbers only for signed-in visitors, and never for a shop whose contact is hidden by the availability rules
- [x] Old links: `/customer/locations` → `/markets`; `/customer/locations/<market>` → `/markets/<market>`; `…?shopId=` (old notifications) → that storefront; a shop owner's `/customer/profile/<id>` → their storefront; market ids → slugs
- [x] Feed authors that are shops link to their storefront for everyone
- [x] A market's posts (its Posts tab, and Nearby on Home) include posts by its shops, not only posts tagged with the market
- [x] Fixed from 2a: post actions no longer push the page sideways on 320px phones

Not carried over: the old market page listed every shop's products inline and filtered them by specialty; the storefront and the market's Products tab replace that. Product links in old notifications (`&productId=`) open the shop; the product page arrives in 2d.

Shop owners and admins can't open the public storefront yet (the discovery pages send them to their dashboard); their own storefront view comes with My shop in Phase 5.

"Sell here" shows only to visitors: there is no way yet for a signed-in customer to open a shop (Phase 6, "Open your shop").

### 2d Product page, quick view and post
- [x] Product page (`/p/<slug>`), public: photos (swipe with dots and 1/4 on phones, thumbnails on desktop), price, stock, rating, colour and size, shop row, "Collect at", "Pay at pickup", "Delivery coming soon" (delivery is switched off at checkout today), about, details (brand, category, listed), reviews, more from the shop. Phones pin Message and "Add to cart · K…" in place of the bottom nav; the name moves into the top bar as you scroll. Share-preview tags (photo, name, price, shop)
- [x] Quick view ("Choose size"): sheet on phones, dialog with View details on desktop. Opens from Add on any product with options (cards, posts); sold-out choices struck through and said in words ("Size 46 is sold out in brown"); sizes are never picked for the buyer
- [x] Cart lines carry the chosen version ("Brown · 40"); existing cart pages keep working
- [x] Post with comments (`/post/<id>`), public now: the post in full, comments oldest first with one level of replies, Like · Reply, "Shop" on shops' comments, edit and delete your own, the post author or an admin can remove comments, a deep link from a notification scrolls to and lights the comment, tap a photo to see them all full screen. Desktop: "In this post" and shops to follow beside it. Guests are asked to sign in to like, save or comment
- [x] Product cards everywhere open the product page (the old product window is gone from the discovery pages); post product strips link to it
- [x] Old links: `/customer/locations/<market>?productId=` → that product page; product ids → the name address
- [x] Shop owners and admins can open posts and products (their notifications link to posts) without ordering buttons
- [x] Dialogs that are tasks (quick view, filters) have a close button

Not carried over: the comment Dislike button (dislikes stay in the database; question 4). Products have no "Condition" field, so the details table leaves it out.

## Phase 3: Buying

Phase 3 has 26 screens, so it ships in two parts: 3a (cart, checkout, order placed) and 3b (My orders, order details, cancel, report, review).

Migration `20261215190000_order_line_variants` (Davy said yes on 15 Dec; applied the same day): order lines carry the chosen size or colour, orders keep the name of who collects, and "mobile money" is a payment choice. Nothing was removed. An order placed from a preview with mobile money won't open on the live site until the redesign ships (test data only).

### 3a Cart, checkout and order placed
- [x] One cart for everyone at `/cart` (visitors and customers): a card per shop ("Pickup 1 of 2", subtotal), photo, size and colour, stock, "K950 each", quantity, remove with Undo; summary with items, pickups ("2 shops at Town Center"), Collect at the shop, total; Checkout pinned on phones; delivery coming soon (Yango) on desktop
- [x] The cart is checked against today's prices and stock when it opens, when lines change and when you come back to the tab (B5). Changes are applied and said on the line ("We changed it from 2 to 1", "The price changed from K1,000"), with "2 items changed since you added them" on top. Sold-out sizes stay in the cart, greyed, with "Choose another size" (the new size replaces the old line); lines that can't be bought say why and are "Not included"
- [x] Empty cart: Browse markets, and "You looked at these" (products this browser opened lately)
- [x] Visitors fill the cart and are asked to sign in at Checkout; they come back to checkout (question 12)
- [x] Checkout (`/customer/checkout`): Collect at the shop ("Free. Both shops are at Town Center.") or Delivery (coming soon); pickup cards with address, today's hours and items; when you'll collect (the next 3 days every shop is open, "Today, by 17:00" while there's time; closed days can't be picked, B4); your name and phone (+260, network shown, "Enter all 9 digits, like 97 123 4567."); Cash or Mobile money at pickup, Pay now online coming soon; note for the shops; summary; "Place 2 orders" pinned on phones, "Place 2 orders · K…" on desktop
- [x] Placing is one request for all shops, all or none: prices and stock are checked again, stock is taken per size and colour, promotion prices are charged (question 13), each order gets a 1-hour confirm-by time (correction 1) and the collect day. If anything changed, nothing is placed and the buyer goes back to the cart, which explains what changed
- [x] Order placed (`/customer/checkout/placed`): "Orders sent to 2 shops", each order with "Awaiting shop", what happens next (sent, each shop confirms within about an hour, we tell you it's ready, you collect and pay on the day you chose), See my orders, Keep shopping
- [x] Cancelling an order puts the size or colour back in stock too; the shop's current orders page shows the size, who is collecting and mobile money
- [x] Old links: `/customer/cart` → `/cart`; `/checkout` → `/customer/checkout` (unchanged)

Not carried over: the old checkout's Yango delivery step (address and courier price) isn't in the new checkout. Delivery is switched off, so buyers can't reach it today; it has to be rebuilt before delivery is switched on (BACKEND_TODO B43). "Terms" in the checkout's small print is plain text until the Terms page exists (Phase 7). The order page itself comes in 3b; until then links to one order open My orders.

### 3b My orders, order details, cancel, report, review
Migration `20261215210000_review_tags` (Davy said yes on 15 Dec; applied the same day): reviews keep the "What went well?" chips. Nothing was removed.

- [x] My orders (`/customer/orders`): Active and Past tabs on phones (the tab is kept in `?tab=past`), both lists from 1024px in two columns. Each card: order number, date, Pickup or Collected, the status word, the 4-step tracker on active orders, the first item ("Power bank and 1 more", "3 items", the chosen size and colour), the total, and the one next step: the pickup code and Directions when it's ready, "We'll tell you when it's ready" or "Usually confirms within 1 hour" with Message, Rate and Buy again when collected, the reason and Find similar when cancelled
- [x] Empty: "No orders yet" with Browse markets; an empty tab says what shows there
- [x] Order page (`/customer/orders/<id>`), every state:
  - Awaiting shop: "Sent to {shop}", confirm within 1 hour, and the time it's cancelled by if they don't (correction 1); collect by and payment
  - Confirmed: "{shop} confirmed your order … We'll tell you when it's ready" (no design; built like Ready)
  - Ready for pickup: "Your power bank is ready at {shop}", the 4-digit pickup code, the tracker, and **I'm at the shop**, which tells the shop you're waiting (At the shop, question 1)
  - The shop card (Directions to the pin, Call when the shop's phone may be shown, Message), items with "K180 each · × 2", Pay when you collect with the mobile money logos, History with times
  - Collected: "Collected on …", the review card (tapping a star opens the review sheet with that many stars) or your review, what you paid and how ("Airtel Money, Tue 15 Dec 15:23"), Get receipt, Buy again
  - Cancelled: who cancelled ("You cancelled this order", "{shop} cancelled this order", "{shop} didn't confirm in time"), "You have nothing to pay", ordered and cancelled times, the reason, and "Similar from other shops" (hidden when there are none)
  - Desktop: All orders, title and placed time, the shop and Need help (Report a problem, Cancel order) on the right; phones have the "…" menu (Report a problem, Copy order number, Get receipt, Cancel order)
- [x] Cancel: sheet on phones, dialog from 600px, with the optional reason (kept on the order and sent to the shop); the shop's stock comes back
- [x] Review sheet: stars with a word, "What went well?" chips, optional review, "Your name and review show on the shop's page"; the list's Rate opens it (`?review=1`)
- [x] Report a problem (`/customer/orders/<id>/report`): what went wrong, tell us more (needed for "Something else"), up to 4 photos, "We reply within 1 working day. {shop} will see your report." It goes to the admins with a reply due in 1 working day and the shop owner is told; one open report per order
- [x] Receipt (`/customer/orders/<id>/receipt`, no design): shop, items, when placed and paid, how, total; Print or save as PDF prints the page without the app's frame
- [x] Buy again puts the same items and sizes back in the cart and opens it, which checks today's price and stock
- [x] Ready for pickup is a real step now: the shop marks it ready (the buyer gets the code), and the shop's handover closes the order with the buyer's code (5 tries, then locked), recording how they paid and who handed it over (B3; the handover screen itself is Phase 5, today's shop orders page asks for the code). Orders made before codes existed are handed over as before
- [x] Orders the shop doesn't confirm in time are cancelled ("The shop didn't confirm in time"), stock goes back and both sides are told; this happens whenever the buyer or the shop opens their orders (B2; a scheduled job is still to do)

Not carried over (Davy to confirm):
- The buyer's live location while walking to the shop (the old "Share my location" pickup journey). "I'm at the shop" replaces it; the shop no longer sees a moving pin. The API still accepts location updates.
- "Confirm I collected it": the buyer no longer closes the order; the shop's handover with the code does, so a sale can't be closed without the buyer there. Older test orders the buyer had marked delivered read as Collected.
- The status filter chips (All, Pending, Confirmed…) on the old page; Active and Past replace them.
- The Yango delivery tracker on the order: delivery is off; delivery orders show On the way and Delivered with the delivery steps.
- The toast after sending a report has no "View": there is no page yet where buyers read replies (Phase 8, admin reports).

## Phase 4: Talking
Phase 4 has 18 screens, so it ships in three parts: 4a (messages and chat), 4b (notifications, saved products and followed shops) and 4c (Looking-for posts).

### 4a Messages and chat
No migration: the chat's `productId`, `orderId` and `messages.meta` columns came with Phase 1a.

- [x] Messages (`/customer/chat`): search, All / Unread (n) / Orders / Shops, one row per shop with the last message ("You: …" on your own, order steps worded for you), what the chat is about ("Order #D18026", or the product), the time (today's as 09:16, then the weekday) and an unread dot
- [x] Empty: "No messages yet" with Browse markets; a filter or search with nothing in it says so
- [x] A conversation has its own address (`/customer/chat/<id>`), so the phone hides the bottom bar and Back goes to the list. Old `?chatId=` links (and push notifications already sent) still open the chat. Desktop: the list and the chat side by side in one card, "Pick a conversation" until one is open
- [x] Header: the shop with its tick, market and today's hours, Call (only when the shop's phone may be shown) and Shop on desktop, a "…" menu with View shop and Hide this chat
- [x] What it's about: an order is pinned under the header (number, total, items, status, opens the order); a product shows as a card at the top with price and stock, plus "Pay only when you collect…", and the quick replies Add to cart, Where is the shop? and Is the price final?
- [x] Order steps as small lines both sides see: "You placed order #D18026", "Mwila Fabrics marked it ready", "Order #… cancelled: the shop didn't confirm in time". They are written whenever an order changes step (checkout, the shop, the buyer, expiry), arrive already read so they don't add to badges, and can't be edited or deleted. Opening a chat from an order writes its story so far at the times it happened (B13)
- [x] Message on an order (My orders, the order page) and on a product pins the chat to it; one chat per buyer and shop, as before
- [x] Days as Today, Yesterday, Thursday, then "Thu 12 Dec"; "· Sent" and "· Read" on your messages; typing dots; live through realtime, with a 20-second check while the page is open in case the connection drops
- [x] The "+" sheet: Photo, Camera, Product (search the shop's products and send one as a card), My order (your orders from this shop, as a card), Location (asks first, then sends a map link). The server checks each card belongs to the two people in the chat
- [x] Long-press (right-click on desktop) a message: Reply, Copy, and Edit and Delete on your own words
- [x] Voice notes: the yellow button records while the box is empty, as before; photos and voice notes play in the chat
- [x] After your first message we offer notifications, as before
- [x] The shop's chat page (redesigned in Phase 5) shows the order steps as grey lines, not as the shop's own messages

Not carried over (Davy to confirm):
- "Online" and "Last seen 2h ago" under the name. The design shows the market and today's hours there instead.
- The "Unread messages" divider, and opening a chat at the first unread message. It opens at the newest.
- Sending a video from the chat. Only photos now (the old chat sent videos as images).
- The design's "Pakalale Help" row: there is no support chat yet. Replies to reports come with the admin reports queue (Phase 8).
- "Usually replies within 1 hour" waits for the shop response time (B41, question 14).
- A conversation shows its newest 300 messages.

### 4b Notifications and Saved
Migration `20261215230000_notification_saved` (Davy said yes on 15 Dec; applied the same day): saved-product alerts get their own notification type. It only adds a value.

- [x] Notifications (`/customer/notifications`): All / Orders / Messages / Saved, grouped Today, This week, Earlier, each with an icon and tint for its kind (ready, confirmed, cancelled, reply, price drop, review, shop), the time (09:15 today, then the weekday) and an unread dot. Opening one marks it read; Mark all read clears them. Settings link at the foot ("push" only: no SMS, question 7)
- [x] Unread replies from shops show as "SUPPERTECH replied" with the message. They come from the chats, not a second copy, stay unread until the chat is opened, and count on the Messages badge, not this one
- [x] Empty: "You're all caught up"; a filter with nothing says what shows there
- [x] Saved (`/customer/saved`, and `/saved` for guests): Products, Shops and Posts tabs with counts (kept in `?tab=`), and desktop shows the shops you follow under the products
  - Products: the card grid with hearts and +, "We tell you when a saved item drops in price or comes back in stock"; unhearting removes the card
  - Shops you follow: Following / Follow, "New posts from shops you follow show first in your feed" (B11)
  - Posts: saved posts with the bookmark to remove them (no design; built like the shop rows) (B38)
  - Empty: "Nothing saved yet" with Browse deals; empty Shops and Posts tabs say how to fill them
  - Guests: hearts saved on this phone, with "Sign in to keep them"; Shops and Posts ask them to sign in
- [x] Saved products are kept on the account now (B12). The heart still answers at once; signed-in buyers' hearts also go to the server. The first sign-in on a phone adds that phone's hearts to the account; after that the account's list is shown, and signing out takes it off the phone
- [x] When a shop lowers the price of something you saved below what it was when you saved it, or it comes back in stock, you get a notification (at most one a day per product) with a link to the product
- [x] Notifications and Saved open with a back arrow on phones and hide the bottom bar, as the designs show

Not carried over (Davy to confirm):
- Notifications marked themselves all read when you opened the page. Now each one is read when you open it, or with Mark all read, as the design shows.
- Deleting a single notification (the bin on each row).
- The old page's shortcut cards (Messages, Locations, "Explore products").
- The quick view on the old Saved page: cards open the product page, as everywhere else.
- Price-drop alerts come from the shop changing the price and, since 5a, from a promotion starting.

### 4c Looking for
Migration `20261216090000_looking_for` (Davy said yes on 15 Dec; applied the same day): the demand record links to its feed post (set to null if the post is deleted, so shops' insights keep the request) and keeps the category and the budget; new requests come down after 7 days (B14). Existing rows keep their own dates.

- [x] Write a post: full page on phones (X, "Looking for", Post) and a dialog on desktop, as designed: what you want, category, budget from–to (optional), where you can collect (Any market, or one market; your own market is chosen first), a photo (optional), and "Shops reply with products in chat. Your phone number stays private. The post comes down after 7 days." Opens from the home composer (desktop) and from an empty search ("Post Looking for")
- [x] The post shows in the feed with the budget added ("Budget K150 to K300."), tagged with the market. Shops at that market are told (with Any market: shops selling that category, else the buyer's own market), at most 200
- [x] Your post (`/post/<id>` for the buyer who wrote it): "Your post" on phones, "Your Looking for post" with Home on desktop; "3 shop replies" on the card; Replies from shops, cheapest first, each with the shop, when it replied, its note, the product (price, stock) and Message / Add to cart. Desktop rail: Seen by, Shop replies, Comes down, Edit, Close post. On phones Edit and Close are in the … menu
- [x] Seen by counts people (signed in, other than you) who opened the post or scrolled past it in the feed; each person once
- [x] Edit reopens the composer filled in; Close asks first, takes it out of the feed and stops replies. Closed or expired posts leave the feed, their page says so, and they can't be edited or replied to
- [x] Shops (no design; built in the same style): a Looking-for post shows "Have it in your shop? Reply with a product". The sheet lists the shop's products with a search and an optional message. The reply goes to the buyer's chat with that shop (product card, then the note) and onto the buyer's post; the buyer gets a notification. Replying again replaces the reply on the post (Change)
- [x] Other people see the post and comments as before; replies from shops are only shown to the buyer, and each shop sees its own
- [x] Fixed on the way: the search box showed two clear buttons (the browser's own as well as ours)

Not carried over (Davy to confirm):
- Editing a Looking-for post with the general post editor (text and photos only). It now edits with its own form, so the budget and market stay right; the general editor refuses these posts.
- The old composer's "Your request" text box: the new form has the design's fields.

## Phase 5: Shop owner tools
Split into 5a–5f (table above). No migration in 5a.

### 5a Shop frame, shop home and posting
- [x] Shop owners get the app frame: on desktop a sidebar (Home, Orders, Products, Messages, Notifications, Analytics, Sales book, Smart products, My shop, Settings) with the shop's name and logo, and the owner's name under it; on phones the bottom bar (Home, Orders, Products, Messages, My shop). Badges count new orders, unread chats and notifications
- [x] Shop home `/shop` (new; `/shop/feed` redirects here, and signing in lands here): phone header with the shop, its market, the store and bell icons; desktop greeting with the date and today's hours, a search box for the shop's products, View my shop, the bell and New post
- [x] Tiles: Sales today (Pakalale orders plus walk-in sales), Orders today with how many are new, Shop views (last 7 days, with the change on the 7 before) and, on desktop, Sales this week
- [x] Needs you now: new orders with buyer names and how long they have waited, unread messages with the latest one, sold-out products that people are still viewing, and open Looking-for requests in the shop's market the shop hasn't replied to. Says so when nothing is waiting
- [x] Finish setting up: profile, location, hours, at least 3 products, verification, first promotion; on desktop it sits in the rail under Today's sales (Pakalale orders, walk-in, total, Open sales book)
- [x] Your last post with Seen by, Opened product and Orders under it
- [x] Posting (`POST /api/shop/posts`): New arrival, Promotion, Featured, Just a post. Phones: choose the type in a sheet, fill a full-screen form, preview ("This is how buyers will see your post in the feed"), Post now. Desktop: one dialog with type tabs and a live preview, Save draft, Cancel, Post
- [x] Promotion: pick the product, promo price under the normal price ("20% off K7,500"), ends next Sunday / in 1 week / in 2 weeks / a date up to 60 days out ("The price goes back to K7,500 at the end of Tue 22 Dec."). The feed, the post and Discover deals show the promo price with the old one crossed out and the end date; people who saved the product are told (B12)
- [x] Featured: one at a time, at most once every 7 days, lasts 48 hours (decided 15 Dec); the form says when the next one is allowed
- [x] Deleting or ending a promotion post stops its price (before, the lower price kept running until its end date)
- [x] Shop views now count each signed-in visitor once a day (the owner isn't counted)
- [x] Older shop pages (orders, products, analytics, settings…) sit inside the new frame until their own part is redesigned; their old tab bars are gone

Not carried over (Davy to confirm):
- The old shop feed page (`/shop/feed`: community feed, welcome card, quick links). It now redirects to the shop home; the community feed is still on Home for everyone.
- The old shop tab bar and sidebar (`ShopNav` tabs, `ShopBottomNav`, `AccountSidebar`): replaced by the frame.
- Changing the normal price inside a promotion: it is shown read-only and changed on the product.
- The desktop search box searches the shop's products only; orders and buyers join it in 5c.
- Save draft keeps the draft on this device only.
- Shop views start counting from this release; earlier days read 0.

### 5b Products, add and edit a product
Migration `20261217090000_product_stock_options` (Davy said yes on 15 Dec; applied the same day): products get `track_stock` (default on), `pickup_note` and `service_mode`. Existing products are unchanged.

- [x] Products `/shop/products`: phone list (photo, name, price and the stock line: "6 in stock", "Only 4 left", "Sold out", "Book a date", "Walk-in service", or "Customers can't see it") with a … menu; desktop table with Price, Stock, Sold in the last 30 days (Pakalale orders and walk-in sales), an In shop switch, Edit and …. Search, and All / Low stock / Sold out / Hidden with counts. The … menu: Edit, Change stock, Hide or Show, View in shop, Reviews, Delete
- [x] No products yet: "Add your first product" with Tips for good photos. Loading, error, no-match and no-shop states
- [x] Add a product `/shop/products/new`: on phones three steps (Photos, Details, Stock) with Save draft and Back/Next; on desktop one page like the edit page. Edit `/shop/products/<id>`: one page on phones (Save changes pinned at the bottom), two columns on desktop with View in shop and Save changes
- [x] Photos: up to 6, take one or pick from the gallery; the first is the cover; drag (mouse) or tap a photo to make it the cover, move or remove it
- [x] Details: A product / A service, name, category (the admin list), price, old price (shown crossed out; must be higher), what you paid (only the shop sees it; the sales book uses it), description
- [x] Stock: Track stock (off: never sells out, checkout doesn't count it), how many, sizes or colours (up to two kinds, up to 12 each, stock per version; versions that stay keep their id so carts and orders stay right), pickup note, Show in my shop, and "Also post it as a New arrival" when adding
- [x] Services: Book a date or Walk in, a note for buyers; no stock count. Buyers see no stock line and can always order one
- [x] Delete asks first and offers Hide instead; a product that has been ordered can only be hidden
- [x] Buyers: the product page shows the pickup note under "Collect at …"; old prices and versions show as before
- [x] Fixed on the way: a cancelled order put a hidden product back in the shop (restock no longer touches "Show in my shop"); the composer's product list showed hidden products

Not carried over (Davy to confirm):
- Tags on a product (the old form's "phone, apple, flagship"). Search uses the name, description and category.
- Videos as product media: the new form takes photos only. Existing videos stay on their products.
- The old page's category filter and the per-card rating link (reviews are in the … menu now).
- The old add and edit dialogs (`AddProductModal`, `EditProductModal`): replaced by the pages.
- A product with orders can't be deleted, only hidden (the database keeps orders pointing at their product).

### 5c Shop orders
No migration.

- [x] Orders `/shop/orders`: on phones Open / Completed / Cancelled tabs, a reminder to reply within the hour, then New and Active cards (buyer, order number, when, items, total, status, what to do next, and Decline/Confirm, Mark ready or Hand over on the card). On desktop a heading with the new and active counts, All / New / Active / Completed / Cancelled chips with counts, a search, and a table (Buyer, Items, Total, Status, the next step). Refreshes every 30 seconds, when the tab comes back, and when an order changes
- [x] One order `/shop/orders/<id>` (new; shop notifications about an order now open it): status card with what to do now, the reply countdown and the step tracker; the buyer (orders with this shop, year joined, Message, Call); the items, collect day, payment, the buyer's note, the product's pickup note, and what the shop gets at pickup. The buyer's phone shows only while the order is open
- [x] Confirm, Mark ready (the buyer gets the pickup code), Decline or Cancel. The card changes as soon as a step saves
- [x] Decline (new order) / Cancel (confirmed or ready): pick a reason (it goes on the order and in the buyer's chat), optionally mark the product sold out, and write a message that goes to the buyer's chat with the order attached (`POST /api/shop/orders/<id>/declined`)
- [x] Hand over: pick how the buyer paid (Cash, Airtel Money, MTN MoMo, Zamtel Kwacha), type the buyer's 4-digit code (paste works), Mark as collected. A wrong code says how many tries are left; too many locks it
- [x] The desktop search box searches orders and buyers on the orders pages (products elsewhere)
- [x] Tested on the shared database with four test orders from Maloz Dev to Technology Space (notes start "Test 5c"): confirmed, readied, declined with sold out and a message, wrong code, right code. They stay as completed or cancelled (orders can't be deleted); Mini Cameras stock is back to 8

Not carried over (Davy to confirm):
- The delivery tracker and rider location link on the old page (delivery is "coming soon"; pickup only).
- The live pickup map (`PickupJourney`): buyers stopped sharing their location in 3b.
- The Refresh button: the list refreshes by itself.
- The old status chips (Customer started off, Courier assigned…): now New / Active / Completed / Cancelled.
- One search box for everything: on desktop it searches orders on the orders pages and products elsewhere.
- "Collect today by 17:00": the card shows the day only; the shop's closing time isn't joined in yet.
- Old test orders placed before the reply limit existed have no reply-by time, so they stay "New" until someone confirms or declines them.

### 5d My shop and analytics
No migration.

- [x] My shop `/shop/my-shop` (new; the bottom bar's My shop, the sidebar's My shop and the shop name in the sidebar open it): cover, logo, name, category and market, Edit; Rating, Followers and Products (with how many are hidden); View my shop, Analytics (sales in the last 7 days), Sales book, Smart products, Finish setting up (while steps are left), Verification (Not verified / In review / Verified / Not accepted / Suspended), Shop settings. Share my shop in the header
- [x] Analytics `/shop/analytics`: 7 / 30 / 90 days. Sales (collected orders plus walk-in sales, change against the period before), Orders, Shop views (signed-in people who looked at the shop or its products) and Ordered (the share of those people who ordered)
- [x] Sales per day (per week for 90 days): bars with a tooltip on hover, focus or tap, the best bar labelled, and View as table
- [x] Where buyers found you: Feed, Search, Your shop page, and Links and other, from product opens in the period
- [x] Top products by sales in the period (sold or booked, and money taken), and What this means: the best day (and whether the shop posted that day), where most buyers come from, a product many people open but few order, or a nudge when nothing sold. Only things the numbers show
- [x] Product pages now record where the buyer came from (feed, search or category or market pages, a shop page; anything else counts as direct). Before, every view was "direct", so the sources start filling from this release
- [x] `/shop/overview` and `/shop/virtual-shop` redirect to My shop; the visitors page links back to it

Not carried over (Davy to confirm):
- The old analytics extras: profit and capital in stock, average order, sales by category, the six-month trend, orders by status, customers and repeat customers, response rate, most viewed products.
- The storefront preview inside the dashboard (`/shop/virtual-shop`): View my shop opens the real shop page instead.
- The visitors list keeps its old look (no design); the Shop views tile links to it.
- Finish setting up and Verification open Shop settings until their own pages come in 5f.
- Smart products says "Ideas from what buyers look at" rather than a count of ideas, until 5e.

### 5e Sales book and smart products
No migration.

- [x] Sales book `/shop/sales`: the month so far (total, number of sales, cash, mobile money, from Pakalale orders); Today / This week (from Monday) / the month / Pick dates; on phones the sales grouped by day with the time, item, how it was paid, Walk-in or the order (opens it) and the amount; on desktop a table with All / Orders / Walk-in and a total row. Download gives the chosen sales as a CSV file
- [x] Record a walk-in sale (new; the `walk_in_sales` table had no way in before): pick one of the shop's products (or "Something else" by name), which size or colour when it has them, how many, the total (filled from the price, can be changed) and how they paid. Counted stock goes down; more than is in stock is refused. Undo from the toast or the row for 10 minutes puts the stock back
- [x] Smart products `/shop/smart-products`: ideas worked out from the shop's own numbers each time the page opens: restock (selling out within 3 weeks at the last 4 weeks' pace), sold out but people still looked this week, many views but few sales (try a promotion), and searches by 3 or more people in the shop's market that match none of its products. Not now hides an idea for a week on this device. My shop shows how many ideas there are
- [x] The sidebar's profile picture no longer spills out when the sidebar shrinks to icons (1024 to 1279px): the name next to it now hides there as meant
- [x] Tested on the shared database: walk-ins recorded and undone through the API and the page (stock back to 8 and 11), refused over stock, wrong payment refused, CSV checked (cells starting with = are made safe). Undone test sales stay in the table marked undone and count nowhere

Not carried over (Davy to confirm):
- Profit and capital on the sales book (the design has none). Cost prices are still saved with each walk-in sale, so they can come back.
- The old sales search box and month dropdown: the range chips and Pick dates replace them.
- The old smart products tabs (Demand, Promote, Restock) and notices: one list of ideas now. Open Looking-for requests stay on the shop home.
- "Updated every Monday" from the design: ideas are worked out each time the page opens instead.
- Not now is remembered on this device only.
- Ideas could only be checked with little data on the test shop (it shows "Nothing to do right now"); the rules are written from the design's four examples.
- Walk-in sales of a size or colour keep the version in the item name; undo finds it by that name.

### 5f Shop setup and verification
No migration. New photos live in the shop's existing verification documents column.

- [x] Finish setting up `/shop/setup` (new; My shop opens it, and the shop home's Continue still goes straight to the next step, now including Verify your shop): six steps with how far along the shop is. Each step says what is left (for example "2 products so far", "Mon to Sat, 08:00 to 18:00") and opens the page that does it; the first step left gets the yellow Start. Verify shows "In review" while the photos are being checked
- [x] Verify your shop `/shop/verify` (new): NRC front and back, the shop front with its sign, the owner inside the shop, and PACRA or council papers if they have them (optional, photo or PDF). Each photo saves as soon as it is added (large photos are made smaller on the phone first), can be changed before sending, and the page remembers them if the owner leaves. Send for checking once the four photos are in
- [x] Being checked: when the photos were sent, then "Being checked", then the blue tick. Selling carries on meanwhile. Needs new photos: the admin's reason and Send new photos (the earlier photos stay, so only the bad one needs changing). Verified, and suspended, have their own screens. On desktop the setup list sits beside it
- [x] Verification photos are now private: new uploads are Cloudinary "authenticated" files and open only through `/api/shops/documents` for the owner and admins. The saved link opens nothing on its own. Before, ID photos were public links
- [x] The old way of sending papers (through Shop settings) is closed with a message pointing to Verify your shop; Shop settings now links there. Admin review accepts either the new photo set or the old papers set, and its decision notification opens Verify your shop
- [x] Tested on the shared database with placeholder images: wrong file type and unknown photo refused, sending with a photo missing refused, sent while being checked refused, sent again after a rejection (back to pending, reason cleared), owner can open the photos through the proxy, a buyer cannot, the Cloudinary link alone gets 401. The test shop, its history and the test uploads were put back afterwards. The admin decision itself was not run against the new set in this test

Not carried over (Davy to confirm):
- From the design, as decided: "within 2 working days", the SMS promise, "deleted 90 days after we decide", and the Help link. The page says "We'll send you a notification when we've checked" instead.
- "Finish the last 2 steps to show up higher in search" and "3 times more views": no ranking or numbers back these.
- A reason per photo when photos are refused: the admin's one reason is shown.
- The old documents (business licence, tax certificate, national ID scan) are no longer asked for. Shops verified with them stay verified, and admins can still open them.
- Photos not yet sent are kept per shop on the server, not per device.
- Deleting papers 90 days after a decision is still B34 (a scheduled job).

### 6a Sign in, sign up, reset password and open a shop
No migration. Decided by Davy (16 Dec): email now and phone later (no SMS provider yet), password reset by an email link, no lockout. Opening a shop came into this part because a seller's sign-up ends there: until now the only way to create a shop was inside sign-up.

- [x] Sign in `/login`: Welcome back, email and password with show/hide, Forgot password?, Continue with Google, Create an account. Wrong details say so above the form and on the password; an unconfirmed email offers the link again. The close button goes back to the last store page. Signed-in people are sent on to their own pages
- [x] Desktop sign-in and sign-up: the blue panel on the left ("Your market's shops in one feed", pickup paid at the shop, ask the shop), the form on the right
- [x] Sign up `/signup`: on phones "How will you use Pakalale?" (I want to buy / I want to sell), then Your details; on desktop one form with a buy/sell switch. Your name (one field), email, phone (optional), password, and for buyers Nearest market (optional, saved so Near me shows that market first). Google stays for buyers (it makes buyer accounts). An email already in use offers Sign in instead. "Sell on Pakalale" links (`?as=shop`) go straight to the seller form
- [x] Check your email after sign-up when confirmation is on; the link signs the person in and sends a seller on to open the shop. The confirmation page has the new look
- [x] Forgot password `/forgot-password` (new backend: it was a static page before): enter the email, get a link that works for 1 hour and once; same answer whether or not the email has an account; limited to 5 tries per 15 minutes. When the server can't send email it says so instead of pretending
- [x] Set a new password `/reset-password` (new): checks the link first (expired links say so and offer a new one), password with a Weak / Okay / Strong guide. Saving signs the person in here and out everywhere else; it also counts the email as confirmed
- [x] Open your shop `/shop/open` (new): 1 your shop (logo, name, what you sell from the category list, up to 3, about), 2 location (market, stall number, a pin by moving the map or Use my location, how to find you), 3 payments (cash, Airtel Money, MTN MoMo, Zamtel Kwacha with the number buyers pay to and the name on it). Then "{shop} is open" with Add 3 products, Verify your shop and Make your first post. The steps are kept on the device until the shop opens; desktop has the steps on the left and Save and finish later. Every "Open your shop" button in the shop pages now opens it (they pointed at Shop settings, which couldn't create a shop)
- [x] Maps: the map tiles we used (CARTO) now need an API key and showed "API KEY REQUIRED" on the Markets map and the pickup map. Those maps and the new pin use OpenStreetMap's tiles, as the delivery map already did
- [x] Tested on the shared database with example.com test accounts and a local mail catcher (no real email sent): sign-up (buyer and seller, with and without email confirmation), wrong password, email in use, reset link (sent, expired, used twice, old sessions signed out, old password refused), open a shop (each wrong input refused, map pin placed, shop and payment rows saved, a second shop refused). Test accounts and the test shop were deleted afterwards

Not carried over (Davy to confirm):
- Phone sign-in and sign-up, the SMS code screen (`Signup-code`), "get a call instead", and "After 2 more tries we'll send you a code": wait for an SMS provider (B22), as decided.
- The reset is a link by email, not a 6-digit code, and there is no lockout, as decided.
- "I agree to the Terms and the Privacy notice": there are no Terms or Privacy pages yet (Phase 7), so the box waits for them.
- Desktop panel: "Lusaka's markets in one feed" and the named markets became "Your market's shops in one feed" and "the markets near you"; the slide dots are not built (one panel only).
- "Open on Sundays" on the payments step: opening hours are set from Finish setting up.
- The done screen's "Shops with photos and prices get …" and "Takes 2 working days" lines: replaced with plain next steps.
- Confirm password, first and last name boxes, province and cluster pickers, a required shop description and typed-in categories from the old sign-up: one name, the eye button, one market list, an optional About, the category list.
- A buyer account can't open a shop (the page says so). Needs a decision: let buyers become sellers with the same account?
- "How to find you" is kept with the stall number in the shop's address ("Stall 41 · Second row from the main gate").
- OpenStreetMap's free tiles are fine for light use; a busy site should move to a keyed map provider later.

### 6c Account and settings
No migration. Decided by Davy (17 Dec): no Delete account in 6c, "Sign out everywhere else" instead of a devices list, the phone-sharing switch left out, email read-only.

- [x] Account `/customer/settings` (the Account tab): photo, name, phone and nearest market with Edit; My orders (how many are open), Saved (products and shops), Public profile; Notifications, Privacy and security, Appearance; Install the app (when the browser offers it); Sign out. On desktop the same sections sit in a "Settings" list on the left
- [x] Edit profile `/customer/settings/profile`: photo (add, change, remove), your name (one field), phone, About you, email shown but not editable, nearest market from the market list (an old typed-in place is shown so the person can pick the market it means). Saves with one button
- [x] Notifications `/customer/settings/notifications`: push on this device, then Order updates, New messages, Price drops and Back in stock, each on or off at once. The switches now really stop those pushes (orders, chat and saved-item alerts check them); everything still shows in Notifications
- [x] Privacy and security `/customer/settings/privacy`: Change password (or Set a password for Google-only accounts) on its own page with the strength guide; Sign out everywhere else, with a confirm; Show my nearest market on my profile (other people's view of the profile now respects it); Download my data (a JSON file of the person's orders, messages they sent, posts, comments, saved items and followed shops; other people's messages are left out)
- [x] Appearance `/customer/settings/appearance`: Light, Dark, Same as phone, saved on the device
- [x] Changing the password and Sign out everywhere else keep this device signed in and sign every other one out. Both use the existing "credentials changed" time on the account (no new column), so the password page doesn't show "Changed 3 months ago"
- [x] Tested on the shared database with an example.com account (deleted afterwards) and read-only with Maloz Dev: settings saved and refused (bad phone, unknown setting, outside photo link), market hidden from other viewers when switched off, data file downloaded, wrong current password, same password, other devices signed out while this one stays in

Not carried over (Davy to confirm):
- Delete my account (30 days to undo), as decided: still B24.
- Where you're signed in (the devices list) and Ask for a code on new phones: "Sign out everywhere else" instead, and no SMS yet.
- Let shops I've bought from see my phone number: left out, as decided; the page says shops see the checkout number only while an order is open.
- Notification switches for pickup reminders, followed shops' posts and Deals and news, and the SMS and Email columns: nothing sends these yet.
- Text size (Normal, Large, Largest), Save data, and Play videos by themselves: no effect to switch yet.
- Help and contact, and Sell on Pakalale on the Account page: there's no help page yet (Phase 7), and a buyer account can't open a shop (waiting on your decision from 6a).
- From the old settings page: interests, default delivery address and "share my location" (none was used anywhere); first and last name boxes became one.
- Shop owners' own account settings stay in Shop settings until 6d.

### 6d Shop settings
No migration. Decided by Davy (17 Dec): no pause, today's shop link, no Delete my shop.

- [x] Shop settings `/shop/settings`: Your shop (Shop profile, Location and map pin, Opening hours, Payments, Shop link with share or copy, Verification) and You (Your profile, Notifications, Privacy and security, Appearance), Install the app, Sign out. Each row says what's set ("Mon to Sat, hours vary", "Cash, Airtel Money"). On desktop the sections sit in a list on the left
- [x] Shop profile `/shop/settings/profile`: cover and logo (add or change), shop name, what you sell from the category list (up to 3; older typed-in kinds stay), about, and how buyers reach you (shop phone, WhatsApp, shop email)
- [x] Location `/shop/settings/location`: market, stall number, map pin (move the map, Use my location, or remove the pin), how to find you
- [x] Opening hours `/shop/settings/hours`: each day on or off with 24-hour times, Copy Monday to all open days; shops that never set hours start from a usual week and are told so. Special days (new): add a date with a name, closed or with its own hours; remove them. The shop page's Open / Closed already reads both
- [x] Payments `/shop/settings/payments`: cash and each mobile money network with the number buyers pay to and the name on it. A network switched off keeps its number for next time
- [x] The shop owner's own settings (Your profile, Notifications, Privacy and security with password and Sign out everywhere else, Appearance) are the 6c pages, inside Shop settings
- [x] Finish setting up and My shop's Edit now open the exact page (profile, location, hours)
- [x] Tested on the shared database as Jay (Technology Space): every section saved and each wrong input refused (no name, bad phone, closing before opening, no way to pay, bad number, past special day, unknown market); a buyer can't use these routes; the shop page showed the new hours and payment line. Technology Space was put back as it was (no hours, address, pin, payment rows or special days)

Not carried over (Davy to confirm):
- Close my shop for a while and Delete my shop, as decided.
- A short custom shop link (pakalale.com/bedrose): the link is today's /s/<id>, as decided.
- Pickup ("Ready the same day") and Helpers (workers who answer orders): nothing behind them yet.
- Online payment ("Online payment is coming"): not promised on the page.
- Typing your own kind of shop: new kinds come from the category list.

### 6e Public profile
No migration.

- [x] Public profile `/customer/profile/:id` (and `/shop/profile/:id` when a shop owner opens a buyer): photo, name, nearest market (only if the person allows it in Privacy), "On Pakalale since", About; Collected, Reviews and Posts; the reviews they wrote (shop, stars, date, words; each shop opens); their posts with like, comment and share, using the same feed as everywhere else
- [x] Your own profile says it's what shops and other buyers see and that the phone number and email are never shown, with Edit (top bar) and, on wide screens, an "Only you see this" card with Edit profile and Privacy settings. Other people's profiles have Message, which opens or reuses the chat
- [x] A shop owner's profile link still opens their shop page, and a closed or suspended account says "This profile isn't here"
- [x] New `/api/people/:id` (signed-in only; never returns phone or email). The post count matches what the feed shows (closed or expired Looking-for posts aren't counted)
- [x] Tested read-only on the shared database: own profile, another buyer's, a shop owner viewing a buyer, a shop owner's profile link landing on their shop, signed-out and unknown ids refused

Not carried over (Davy to confirm):
- The old profile's shop card, product grid and photo viewer: shop owners have their shop page, and buyers don't have products.
- Counting "Collected" includes delivered orders as well as collected ones.

## Phase 7: Info and system pages
Split into 7a–7c (table above).

### 7a Sell on Pakalale and How it works
No migration, no backend.

- [x] Sell on Pakalale `/sell` (new): the pitch, how it works in 3 steps, what you get (orders, posts and promotions, sales book, analytics, chat, verified badge), questions (cost, smartphone, money, services) and Ready to start. Open a free shop goes to seller sign-up; a shop owner gets Go to my shop. "Sell here" and "Open a shop" on the home rail and market pages now open this page first
- [x] How it works `/how-it-works` (new): find, order (pick the day you'll collect), we tell you it's ready (notification and 4-digit pickup code), collect and pay; Stay safe; Sell at a market. The guest welcome banner on the home feed links to it
- [x] Every claim checked against the app: free while Pakalale is new with 30 days' notice of any fee (`lib/monetisation.ts`), the 1-hour reply limit and its reminder, the pickup code, services, buyers paying the shop directly, the verified badge (NRC and stall photos)
- [x] Screens checked at 320, 390, 768 and 1440, light and dark, as a guest, a buyer and a shop owner

Not carried over (Davy to confirm):
- "You get an SMS": there's no SMS yet, so it says "a notification".
- "About 5 minutes" and "Most shops are set up before their next customer walks in": no numbers behind them, so "a few minutes".
- "Lusaka's markets": "your markets", since not every market is necessarily in Lusaka.
- "Talk to us": waits for the Contact page in 7b.
- The hero's slide dots: one slide only.
- A signed-in buyer is told selling needs a separate seller account (until you decide on buyers opening shops).

### 7b Help, contact and legal pages
No migration. Davy hasn't sent the support contact or policy text yet, so nothing is made up: what isn't decided is marked.

- [x] Help centre `/help`: search (as you type), six topics, popular questions, all answers on desktop, Message Pakalale Help, and links to the policies
- [x] Help articles `/help/:slug`: 13 short articles (orders and pickup, paying, account, selling, safety, returns), each written from what the app does today and checked against the code (cancel any time before collecting, 1-hour reply limit, pickup code on the order once ready, Report a problem reasons, the checkout name field). Did this help? counts yes and no on the article's content_pages row. **Drafts for Davy to read before launch**
- [x] Contact us `/contact`: what it's about, which order (your recent orders), message and a photo. It goes into the reports queue (reason `contact_<topic>`, linked to the order and shop when picked), and admins get a notification. Up to 5 messages a day. Signed-out visitors are asked to sign in
- [x] Policies `/legal/returns`, `/legal/terms`, `/legal/privacy`: In short, numbered sections and On this page. Only facts from the app are written; every undecided rule is a dashed "Text coming from Pakalale" box, and the page says "Draft". When the admin content editor (Phase 8) publishes a version, that shows instead, with its date and version number
- [x] Checkout's "you agree to the Terms" now links to the Terms; Account and Shop settings have Help and contact
- [x] Tested on the shared database (test message and vote deleted afterwards): signed-out refused, missing topic, short message, someone else's order refused, message sent, vote counted, unknown article refused

Not carried over (Davy to confirm):
- Call us `[SUPPORT NUMBER]`, "Usually replies in 1 hour" and "between 08:00 and 18:00": no number or hours from you yet (correction 5).
- Chat with Pakalale Help: there's no help account in chat; the Contact form replies come as notifications once admins can answer (Phase 8).
- The Returns design's rules (7 days for broken items, a reply within 2 working days, each shop's own return rules): undecided, so marked.
- Rules for shops: not written yet.
- "Updated Dec 2026" on help articles: they're drafts.
- An unknown policy address shows the not-found page but answers 200 (Next.js streaming); 7c's 404 page covers the look.

**Needs from Davy before launch:** support phone / WhatsApp / email and hours; Returns, Terms and Privacy text; a read of the 13 help articles.

### 7c 404, something went wrong, offline, maintenance
No migration.

- [x] Page not found: every unknown address, help article and policy now answers a real 404 with "We can't find that page", Go to the home feed and Search Pakalale
- [x] Something went wrong (new `error.tsx` and `global-error.tsx`): Try again, Contact help, and the error code when the server has one (Next.js's digest, which is in the server log next to the real error). It keeps the person's light or dark theme
- [x] Offline: a bar at the top of the app while the phone has no connection ("You're offline. Showing what you saw last." with Retry, which doesn't reload while still offline). Opening a page with no connection shows the offline page, now in the new look and following the phone's light or dark setting (service worker cache v2)
- [x] Maintenance: set `MAINTENANCE_MODE=1` (and optionally `MAINTENANCE_UNTIL`, for example "06:00 on Sunday 15 Dec") in Vercel and redeploy; every page shows "We're making Pakalale better" with Check again. API routes keep running
- [x] Checked at 320, 390, 768 and 1440, light and dark; offline tested by cutting the connection mid-session and by opening a page offline

Not carried over (Davy to confirm):
- The offline design's cached feed after a reload: the service worker deliberately never stores API answers (prices and stock must be fresh, and a shared phone mustn't show the last person's data). The feed already on screen stays readable while offline; a reload shows the offline page.
- Maintenance: "Shops can still hand over orders with the pickup code" (the screens are paused, so they can't) and the Facebook link (no page address yet).
- Unknown product and shop addresses keep their own "not found" screens inside the page (status 200), as before.

## Phase 8: Admin
Split into 8a–8e (table above). Decided by Davy (17 Dec): keep the hidden sign-in address, no 2-step code for now, keep today's four admin roles.

### 8a Admin frame, sign-in, dashboard, orders
No migration.

- [x] Admin frame: the app's sidebar on desktop (Dashboard; Queues: Verification, No reply; Manage: Users, Orders, Markets; Insight: Analytics, Revenue, Transactions, Missed searches; Admin: Alerts, Audit log), each admin seeing only what their role allows, with live counts on Verification, No reply and Alerts. Top bar with the time, alerts, Open the app and Sign out. Phones: Home, Verify, Orders, Alerts and More (everything else in a sheet). Only pages that exist are listed; the rest join in 8b–8e
- [x] Sign-in (still at the hidden address): the design's card, "Changes you make here are recorded". Same sign-in as before
- [x] Dashboard `/admin` (new): four queues (shops to verify with the oldest wait, reports and urgent ones, disputes and replies due today, orders with no reply after 30 minutes), today's orders and value against yesterday at the same time, new shops this week, buyers who ordered in the last 7 days, orders per day for 14 days (with View as table), latest activity (shops opened, photos sent, reports, messages, disputes) and Markets today with a total row. Every number is counted from the database
- [x] Orders `/admin/orders` (new): All, No reply after 30 minutes (correction 1), Awaiting shop, Ready, Collected, Cancelled, Disputes, with counts that match the rows (correction 2); search by order number, buyer or shop; Export to CSV (formula cells defused). Orders with no reply have Call shop (the number is fetched when tapped and the look is written to the audit log) and Cancel (with a reason shown to the buyer and the shop; stock goes back; logged)
- [x] The old dashboard (online users, revenue and registration charts, top shops, popular products) moved unchanged to Analytics `/admin/analytics` until 8e
- [x] Fixed on the way: order numbers. The app shows the last 6 characters of an order's id (#B2CD9D), but the order report notifications (3b) and the Contact form (7b) used the first 6, so the shop and admins saw a number the buyer never sees. All now use the same number, and admin search finds an order by it (or its start)
- [x] Checked: signed-out and non-admin requests to the new admin routes refused (401/403), a buyer opening /admin is sent to their own area, sign-in at 390 and 1440 in light and dark; the dashboard (4.7s on the shared database) and every Orders filter run straight against the database, counts matching rows

Found while testing: 6 orders on the shared database have waited up to 6 days with no reply. They were placed before the 1-hour rule (3b) and have no confirm-by time, so they never cancel themselves. The No reply queue shows them; an admin can cancel them there.

Not carried over (Davy to confirm):
- The 2-step code screen and its note on the sign-in page, as decided.
- The top bar's search across shops, users, orders and phone numbers: Orders has its own search; the others come with their pages (8b).
- "Active buyers": counted as buyers who placed an order in the last 7 days, since activity isn't stored per day.
- Reports and Disputes cards don't open a page yet (8c).
- Screens behind admin sign-in weren't screenshotted here: a test admin session can't be created from this machine. Please look at the dashboard and Orders on the preview.

### 8b Verification, shops and users
No migration. Phone numbers are masked everywhere in admin (+260 97 *** 4567); Show fetches the full number and writes "phone.reveal" to the audit log.

- [x] Shops to verify `/admin/verify` (new): Waiting (only shops that really sent photos), Needs a new photo, Approved, Turned down; oldest first; search; photos sent out of 4 (older shops show "Older papers")
- [x] Review a shop `/admin/verify/:id` (new): the photos through the private documents proxy with Zoom, opening them logged ("papers.open") and the time shown; the shop's facts (owner, masked phone with Show, market and stall, opened, products, orders and reports); Check each one (Approve stays off until every check is ticked); Ask for a new photo and Turn down with a reason the owner sees; Next shop; a pinned Approve and New photo on phones. Decisions use the existing admin actions, so the owner's notification and history work as before
- [x] Shops `/admin/shops` (replaces the old verification page): All, Verified, Pending, Not verified, Suspended with counts; search by shop, owner or part of a phone number (without showing it); products, orders in 30 days, rating; Export to CSV
- [x] A shop's admin page `/admin/shops/:id` (new): owner, masked phone, market, opened; View as buyer; Review papers while pending; Suspend (with a reason) and Lift suspension; products, orders, reports and rating; the reports about the shop; Notes and history (verification history and the team's actions on the shop, plus notes only the team sees)
- [x] Users `/admin/users` (replaces the old page): Everyone, Buyers, Shop owners, Admins, Suspended; search by name, email or part of a phone number; a side panel with email, masked phone, nearest market, their shop, orders collected and cancelled, reports made and against, last active, last orders and the team's history; Suspend and Lift suspension, change between buyer and shop owner, and (for Super Administrators) admin roles, Remove from the team and Add an admin, so the old page's team tools stay until Team (8e); Delete only when the account has no history, as the API already required
- [x] Checked straight against the database (no admin session can be made on this machine): queue and filter counts, photos for new and older papers, masking, phone search, a shop's history, a person's numbers; and every new admin route refuses signed-out requests

Not carried over (Davy to confirm):
- "Aim to decide within 2 working days", "They are deleted 90 days after the decision", "The owner gets an SMS": no such rule, job or SMS (B34).
- "Rules for checking": no written rules yet.
- Paused shops (Davy: no pause in 6d).
- Message owner, and the Products and Orders tabs on a shop: Orders has its own page; admin chat isn't designed.
- "Reset sign-in" on a person: the person can use Forgot password; an admin-sent reset wasn't decided.
- Signed in "on Android": devices aren't recorded (6c).
- The old Users page's numbers (new today, this month) and the "verified user" switch.
- The checks on the review screen aren't saved; they're a list for the person reviewing.

### 8c Reports and contact messages
No migration. Decided by Davy (17 Dec): reports only; no disputes and no automatic moderation yet.

- [x] Reports `/admin/reports` (new): order reports (Report a problem) and messages from the Contact form in one queue, Open (urgent first, then oldest) and Closed. The list on the left, the report on the right (full screen on phones)
- [x] A report: what the person wrote and their photos; the order (items, total, status, when placed and collected, how it was paid); the shop (its admin page, other reports, warnings, verified or not); who reported (their orders and reports); who's handling it
- [x] Actions: Reply (they get a notification, the report stays open), Send and close, Warn the shop (a notification to the owner, added to the shop's history), Mark urgent, Assign to me. The person who reported never sees which admin answered. This is the reply the Contact page (7b) promised
- [x] New permissions: reports (read and act) for Super and Support Administrators, read for Verification Officers. Admin alerts for new reports and messages open the report itself
- [x] The dashboard's Reports card opens the page; the Disputes card and the Orders page's Disputes filter are gone until disputes exist
- [x] Tested on the shared database with a throwaway report (deleted with its notifications): list and detail against real reports, every action, and no replies after closing

Not carried over (Davy to confirm):
- Disputes (both sides, the shop's statement, a decision to both) and Moderation (automatic flags), as decided.
- Take the post down: nobody can report a post, product or review yet, only an order.
- Price check and "other reports on this post today": nothing to compare against yet.
- Message shop: the warning is the way to reach the shop from a report.

### 8d Markets, categories, deals and banners, broadcasts
No migration.

- [x] Markets `/admin/locations` (new look): every market with its area, live shops and a Shown to buyers switch; Add a market and Edit (name, area, Shown / Coming soon / Hidden, the main gate on the map, usual hours, which must read as one range like 07:00 to 18:00 because buyers see Open now or Closed from it). The old page with provinces, areas and each market's numbers is kept at `/admin/locations/structure`
- [x] Categories `/admin/categories` (new): the one list, in the order buyers see, moved with up and down arrows; per category its sub-categories (add, rename, remove; one with products can't be removed until they're moved), search words, and on or off; Add a category. New ones get their own web address
- [x] Deals and banners `/admin/deals` (new): banners with what they're about, their days, and Draft, Scheduled, Live, Ended or Stopped worked out from the dates; a preview; first and last day side by side so they always fit the panel (correction 4); Save as draft, Publish, Stop it
- [x] Fixed on the way: a banner aimed at categories never showed, because Home and Deals ask for a banner without naming a category. They now show any live banner; a category's own page would show banners for every category or for that one
- [x] Broadcasts `/admin/broadcasts` (new): shop owners, buyers or everyone, all markets or chosen ones (buyers by the nearest market they chose, owners by their shop's market), a live count of who gets it, the message as it shows on a phone, Send a test to me, and Send with a confirm. It goes out now as an in-app notification and a push; past broadcasts are listed
- [x] New permissions: categories and banners (edit: Super Administrator; look: Support and Verification), broadcasts (Super Administrator only). Every change is in the audit log
- [x] Tested on the shared database, everything made deleted and the category order put back: hours and dates refused when wrong, categories moved and restored, a category with a sub-category saved, a draft banner, audience counts, a test broadcast to one person

Not carried over (Davy to confirm):
- SMS on broadcasts, and "About K0.20 each": there's no SMS provider.
- Scheduling a broadcast (Tomorrow 08:00, Pick a time): nothing runs jobs on a timer yet; broadcasts go out now.
- "People who turned off news from Pakalale are left out": there's no news switch yet (6c), so nobody is left out.
- Banners for one market ("Christmas at Kamwala"): pages don't know the viewer's market yet, so market banners wouldn't show.
- Drag to reorder categories: up and down arrows instead (they work by keyboard too).
- "Categories with no products hide by themselves": not checked; a category is shown until it's switched off.

### 8e Analytics, content pages, team, audit log, settings
No migration. This finishes Phase 8.

- [x] Analytics `/admin/analytics` (new): 7, 14 or 90 days; orders and order value against the period before, how many finished orders were collected, how many cancelled for no reply; orders per day (per week for 90 days) with a table; from looking to collecting (signed-in people who looked at a product, then those of them who ordered and collected, so each step can only narrow); every market with orders. The old analytics (online users, revenue trends, top shops, popular products) is kept at `/admin/analytics/more`
- [x] Content pages `/admin/content` (new): Returns, Terms and Privacy. Each starts from the app's draft with the gaps in [brackets]; edit the title, In short and the page ("## 2. Heading" sections), preview it, Save draft, or Publish version N with a note for the history. Publishing is refused while any [Text coming from Pakalale …] line is left. A published version replaces the draft in the app within 5 minutes; published versions are never changed, the next edit is a new version
- [x] Team and roles `/admin/team` (new): everyone on the team with their role (changeable by Super Administrators) and last active; Add someone; what each role can do, read straight from the app's permission list
- [x] Audit log `/admin/logs` (new look): Everything, Papers and phone numbers, Decisions, Settings; search; each action in words; Export to CSV. Nothing in the app edits or deletes it
- [x] Settings `/admin/settings` (new): the support number (Super Administrators), which now shows as Call us on Help and Contact us once set (correction 5: you can enter it yourself); the 1-hour reply time (fixed, correction 1); payment at pickup; the free-launch rule with how many shops are open against the target; a link to Revenue for fees; how to turn maintenance on
- [x] Tested on the shared database: analytics for 14 and 90 days (weeks add up to the orders), every audit filter, the team and role table, content drafts saved, replaced in place, refused with gaps or without a note, published (the public page reads it), a new draft after publishing, then removed; a support number saved, refused when wrong, and put back to none

Not carried over (Davy to confirm):
- 2-step codes for the team, as decided ("everyone signs in with a 2-step code" isn't claimed).
- The design's roles (Owner, Admin, Support, Moderator): today's four roles, as decided.
- Help articles in the content editor: they're written in the app for now.
- Bold, lists and links buttons in the editor: plain text with "## " headings, which is what the policy pages show.
- Settings with nothing behind them: changing the reply time, how long shops hold a ready order, Pay online, Delivery with Yango, SMS sender name. Maintenance mode is an environment switch, not a button here.
- "Kept for 2 years": no clean-up rule exists; nothing is deleted.
- Added to cart in the funnel: carts aren't stored on the server.

## Phase 9: Fixes outside the design
The list below comes from spec §11, `BACKEND_TODO.md`, the "Not carried over" notes and what turned up while building. Most of §11 was fixed along the way when a page needed it (stock in one place, shop location, Browse the store, one category list, promises on the home page, order IDs, split orders, stock and price check, pickup code, chat links, Looking-for, walk-in sales, masked phones, trending, Capital K0, dashboard labels, saved-item alerts, error codes, policy and Help pages). Those are left out.

Needs: **FE** front end only · **BE** backend (API or job) · **DB** schema change · **Davy** your decision or content. Every DB item and anything that deletes data, or touches payments or sign-in, waits for your yes.

### High
| # | Fix | Needs | Notes |
|---|---|---|---|
| H1 | Cancel unanswered orders on a timer, not only when someone opens their orders | BE (Vercel Cron, production only), Davy | Today an order is cancelled after 1 hour only when the buyer or shop next looks. The countdown (5c) and the admin "no reply" card (8a) exist. 6 older test orders have no reply deadline and never cancel: cancel them or leave them for the Phase 10 clean-up. |
| H2 | Phone-first sign-up and sign-in with SMS codes, lockout after 5 tries (B22) | DB, BE, sign-in, Davy (SMS provider) | Held by your decision: email now, phone later, no lockout. Stays parked until you pick an SMS provider. |
| H3 | Admin 2-step code (B29) | DB (columns ready), BE, sign-in, Davy | You said "not now" in Phase 8. Roles and the audit log are done. |
| H4 | Real policies and the support number | Davy (content, legal check) | The pages and the admin editor are ready; Returns, Terms, Privacy and Rules for shops still carry "[Text coming from Pakalale" markers, and nothing is published until you replace them. |
| H5 | Can a buyer account open a shop? | Davy, then BE + FE | Open since 6a. Today a signed-in buyer is told selling needs a separate seller account. |

### Medium
| # | Fix | Needs | Notes |
|---|---|---|---|
| M1 | Numbers that don't agree (§11): check each pair the spec names | FE/BE | Several now come from one query (shop home, orders, analytics); go through the list on the preview and fix what still differs. |
| M2 | Cancel wording: cancel only before the buyer sets off; messages for cash, not couriers or escrow | FE/BE, check | The buyer pages were redone in 3b; this is a check, then a fix where needed. |
| M3 | Raw system names on screen ("soweto-market", "— (0)", "0 views") | FE | Sweep the pages the redesign didn't touch (old admin pages, chat, notifications). |
| M4 | Verification papers deleted 90 days after a decision (B34) | BE (job), deletes data, Davy | New papers are private already (5f). |
| M5 | Delete account with 30 days to undo (B24) | DB (tables ready), BE, user data, Davy | You said not in 6c. |
| M6 | Devices list and a code on new devices (B23) | DB, BE, sign-in, Davy (needs SMS) | "Sign out everywhere else" is there today. |
| M7 | Automatic moderation flags (B31) | DB (tables ready), BE, Davy | You said "not now" in 8c. |
| M8 | Offline: keep the last orders and pickup codes on the phone (B37) | FE (service worker), Davy | Left out on purpose in 7c: a shared phone mustn't show the last person's data. Pickup codes alone could be kept per signed-in user. |
| M9 | Delivery step at checkout (B43) | BE + FE, payments, Davy | Needed only before delivery is switched on; it shows "Coming soon" now. |
| M10 | Test and filler content | deletes data, Davy | Clean-up is Phase 10. The old auto post text ("NEW ARRIVAL! … message to order!") lives only in an unused component (see L2). |

### Low
| # | Fix | Needs | Notes |
|---|---|---|---|
| L1 | Text under 12px (§11) | FE | About 280 uses in 41 files, nearly all in old pages and components the redesign replaced or didn't reach (old admin pages, shop chat and notifications, old landing pieces). |
| L2 | Remove unused old components (`Feed`, `FeedPost`, `Header`, `BottomNav`, `SearchOverlay`, `TrendingShopsSection`, `VisitorPanel`, `MissedOpportunitiesCard` and others nothing imports) | FE | Shrinks L1 and L3 and the lint list. Nothing a person can reach is removed. |
| L3 | The 26 old lint errors, plus the warning on the old revenue page | FE | Many go with L2. |
| L4 | Photos as WebP in 2 sizes, lazy below the first screen | FE (Cloudinary URL options) | Cloudinary photos are served at upload size today. `public/logo.png` (1.4 MB) looks unused. |
| L5 | Logo as SVG plus a one-colour version | Davy (artwork) | |
| L6 | Shop reply time ("Replies in about 1 hour", B41) | BE | Worked out from chat reply times. |
| L7 | Hide categories with no products | BE | Today a category shows until an admin switches it off. |
| L8 | Missing alt text sweep | FE | The new pages set alt; check the old ones left. |
| L9 | Broadcast scheduling and market banners | BE (job), Davy | Need a timer and the viewer's market. |
| L10 | Save data and text size settings | FE | No effect to switch yet (6c). |
| L11 | Correct CLAUDE.md (no AuthShell, no `rateLimit.ts`, session restore needs a saved login) | docs | Asked in 6a. |

### 9a Order timer (H1)
`/api/cron/expire-orders` cancels orders nobody confirmed within the hour. Vercel's Hobby plan allows its own cron once a day only (a 5-minute schedule failed the deployment), so:
- `.github/workflows/expire-orders.yml` calls the route every 5 minutes (GitHub runs schedules from `main` only, so it starts after the release; GitHub can run them a few minutes late).
- `vercel.json` keeps a daily run at 03:00 UTC as a backstop.
- Both need the same **`CRON_SECRET`**: in Vercel's project settings and as a GitHub repository secret. Without it the route refuses every call and the workflow skips.

Orders still cancel the moment the buyer, shop or an admin opens their orders, as before, so previews and local runs stay right. The shop home now cancels overdue orders before showing its "new orders" card. The 6 older orders without a deadline are left as they are (Davy, 18 Dec); Phase 10 cleans them.

### 9b Unused code and lint (L2, L3)
- 38 files nothing imported are removed: the old storefront (`Storefront`, `StoreHeader`, `Hero`, cart and wishlist sheets, `ProductCard`), the old feed (`Feed`, `FeedPost`, which held the "NEW ARRIVAL!" text), `Header`, `BottomNav`, the search overlay, visitor panels, the old pickup and delivery maps, `lib/storeCategories.ts`, `lib/cart.ts` and others. No page or route used them, so nothing a person can reach changes. The shadcn primitives and `lib/escrow.ts` (payments) stay.
- Unused helpers in `hooks/useApi.ts` are removed. Its fetch hook now shows a new address's cached answer while rendering and sets state only when the answer arrives, so a chat no longer shows the last chat's messages for a moment.
- `npm run lint` is clean: 0 errors, 0 warnings (was 26 errors).
- Checked on a local build as a shop owner: Messages, opening and switching chats, Notifications, shop home; no console errors.
- Found for M1: the old shop Notifications page says "Messages 0" while the sidebar shows 6 unread.

### 9c Text size, alt text, raw names (L1, L8, M3)
- Every 9, 10 and 11px text (about 150 places, on the pages the redesign didn't reach: old admin pages, shop chat and notifications, visitors, tracking, message bubbles) is now 12px. The chat list's unread pill grew to fit. Only the design system's small-avatar initials stay at 11px.
- Alt text: every image already has one (product photos the product name, decoration empty), so nothing changed.
- Raw names: products store category names, not slugs, and the old storefront that showed "soweto-market" and "— (0)" was removed in 9b. The old admin market and analytics pages now hide "0 views".

### 9d Numbers that agree, cancel wording (M1, M2)
Each pair §11 names, checked:
- **Hours not done while set:** the setup list reads the saved week (5a); nothing to fix.
- **Not verified / Verification pending / In review:** My shop said "In review" as soon as any photo was saved, even an unsent draft or after we asked for more. Shop home, My shop and the Verify page now share one rule (`verifyStateOf` in `src/lib/shopVerification.ts`); My shop shows "Action needed" when we asked for more.
- **"Awaiting shop" on Orders vs Analytics:** the new Analytics has no such count. The shop home's "new orders" count now cancels overdue orders before counting, as the Orders page does.
- **0 online vs 2 active:** both market pages count trading shops the same way (2c); neither shows "online".
- **Messages 0 while 1 unread:** that was the old shop Notifications page. Shops now get the redesigned Notifications (`NotificationsView scope="shop"`): All, Orders and Messages, unread chats listed, the shop's own settings link.
- **Response rate 0%:** gone with the old analytics (5d).
- **Cancel wording:** the buyer's cancel sheet and every cancel notice speak of cash pickup; no couriers or escrow.

Not carried over (Davy to confirm):
- The old shop Notifications page's summary cards (Messages, Order alerts), the bin on each row, and marking everything read on opening, as on the buyer's page (4b).
- A buyer who has reached the shop ("At the shop") can still cancel, for example when the item isn't as shown. The spec says no cancelling after the trip starts; for pickup that would leave the buyer only the shop's decline. Say if you want it blocked.

### 9e Lighter photos (L4)
- Cloudinary photos are now resized and converted by Cloudinary (`src/lib/cdnImage.ts`): `f_auto` (WebP or AVIF), `q_auto`, and a width that follows the screen through next/image's sizes. A sample product photo went from 147 KB (JPEG) to 13 KB (WebP) for a phone card. This also keeps photos off Vercel Hobby's monthly image-optimizer allowance.
- Avatars and logos take a fixed size at twice the box; feed, chat and viewer photos (`ImageWithFallback`) get WebP and lazy loading, and fall back to the original link, then the placeholder, if Cloudinary can't serve them.
- Signed links (verification papers) and videos are left untouched. Local files (`/brand`, icons) still go through Next.
- `public/logo.png` (1.4 MB, used nowhere) is removed.
- Checked on a local build as a buyer: home, a shop, Markets, chats at 390px; no image failed.

### 9f Reply time, empty categories (L6, L7)
- Storefronts and the product page's shop card say how fast the shop answers ("Replies in minutes", "Replies in about 1 hour", "… about 3 hours", "Replies within a day", "Replies in a few days"), from the middle of the owner's real chat answers over 60 days (`src/lib/replyTime.ts`, cached an hour). With fewer than 3 answers nothing is shown.
- Category tiles and search already skipped empty categories; a category page's subcategory chips now do too (the one being viewed stays). Sellers still see every category when adding products or setting up, and buyers when posting a Looking-for, since those are about what isn't listed yet.

### 9g CLAUDE.md (L11)
CLAUDE.md now matches the app: the routes after the redesign (discover pages, shop and admin pages, redirects), `AuthFrame`, the session restore that needs a saved browser login, rate limits inside the routes (there is no `rateLimit.ts`), the theme on `data-theme`, the pk design system and feature folders, and the new `CRON_SECRET` and `MAINTENANCE_MODE`.

Left for a decision (L10): **Text size** can't be a small change. The design system sets most text in fixed pixels, so a size switch means converting every size to rem and re-checking every page; phones' own text-size settings already apply. **Save data**: 9e already sends photos about 10 times smaller; a switch would only lower quality further. Both stay off the Appearance page until you say they're worth it.

Not on the list: Install and notification prompts already show once and remember the answer; Capital K0 is gone with the 5e sales book; "Top products" is the heading on the 5d analytics page.

## Phase 10: Final check and release

### 10a The check, its fixes and the release notes
The plan's §5 check on a local production build: 85 addresses as a visitor, a buyer (Maloz Dev) and a shop owner (Jay, Technology Space), at 320, 360, 390, 768 and 1440 wide, light and dark (595 page loads), with a script measuring sideways scroll, console and network errors, tap sizes, labels, alt text, yellow buttons, contrast and text patterns (money, times, plurals, "undefined", test text), plus screenshots of the main pages against the designs.

- [x] Nothing scrolls sideways at any width; no test or dummy text; money, 24-hour times and plurals right everywhere; every old link redirects (see `RELEASE_NOTES.md`), including old market links by id
- [x] Fixed: review stars were always empty (`--mustard` doesn't exist; now `--primary`)
- [x] Fixed: a video in a post or product went to the image optimizer and showed broken; `Picture` now shows its first frame with a play badge, and the viewer plays it
- [x] Fixed: chips, small buttons, the heart on photos and tabs get an invisible 44 × 44 tap frame on touch screens (`pointer: coarse`), without changing their look; scrolling rows give it room. Checked by tapping 20px above and below each one
- [x] Fixed: photo counters ("1/3") read clearly on light photos; the shop chat list's search box and unread filter have labels; the push switch has a taller tap area
- [x] `docs/redesign/RELEASE_NOTES.md`: what changed, redirects, database (all 9 migrations already applied, nothing to run), environment variables, launch-day steps, what waits on Davy
- [x] Checked and left: the yellow Add on each product card and Confirm on each new order row are as the designs draw them; 12–14px helper and caption text are the design's small sizes; `/dev/components` answers 404 on production; `/track/<token>` answers 503 because delivery is off; the 404 screen for unknown products and shops answers 200 (as noted in 7c)
- [ ] Admin screens: a test admin session can't be created here. Davy to check them on the preview
- [ ] A real phone, both themes: Davy

Visitors' browsers logged a 401 from `/api/auth/me`: changed in 10c (Davy, 18 Dec).

### 10b main's newer commits (#47)
`main` has two commits by Nchimunya (15 and 16 Dec) polishing the old admin, sign-in pages, logo and theme. They clash with the redesign in 21 files. #47 merges `main` in, keeping the redesigned screens where they clash and taking the one clean change (the old Transactions page's link filters and "waited over 1 hour" warning). The PR lists what is set aside. Davy decides; the release PR merges cleanly only after it.

### 10c Session check (#49)
`GET /api/auth/me` answers 200 `{"user":null}` when signed out (no cookie, a bad or old cookie, a suspended account), instead of 401, so visitors' consoles stay clean. The discover layout, admin sign-in and `validateSession` treat "no user" as signed out; the sign-in page, Google button, landing layout and admin frame already did. Tested: visitors show no console errors, a signed-in buyer is recognised, and a saved login without a cookie is cleared on public pages, sent to `/login` from the account area, and cleared on the admin sign-in.

## Notes for later phases
- Shop products: `src/lib/shopProducts.ts` and `/api/shop/products` (list, add) and `/api/shop/products/<id>` (read, save, quick visible/stock changes, delete). `countsStock` in `src/lib/stockCount.ts` says whether a product's stock is counted; buyer-facing data sends uncounted products as `isService`.
- Shop orders: `src/lib/shopOrders.ts` with `/api/shop/orders` and `/api/shop/orders/<id>` (read only; steps still change through `PUT /api/orders`). `afterDecline` sends the shop's message and the sold-out mark after a decline or cancel. Sales book: `src/lib/salesBook.ts` (`/api/shop/sales`, `/api/shop/sales/<id>` to undo); smart products: `src/lib/smartProducts.ts` (`/api/shop/smart-products`).
- Analytics and My shop: `src/lib/shopAnalytics.ts` (`/api/shop/analytics?days=`, `/api/shop/my-shop`). A sale is an order with `saleRecordedAt` or a walk-in sale that wasn't undone, as on the shop home. Product views carry their source from `src/lib/viewSource.ts`.
- Shop home data comes from `src/lib/shopHome.ts` (`/api/shop/home`); posting from `src/lib/shopPosts.ts` (`/api/shop/posts`). `stopPostPromotion` ends a post's promotion; call it from anything new that removes a promotion post.
- `src/lib/lookingFor.ts` holds Looking-for posts: creating, editing, closing, shop replies and what each viewer sees. Shop owners' own pages (Phase 5) can list open requests from `demand_records` (open = not closed, `expires_at` in the future) and reply through `POST /api/looking/<postId>/replies`.
- `npm run lint` has 26 errors in files this redesign hasn't touched yet. Each is fixed when its file is redesigned; CI runs only the type check and build.
- The design's status words come from `toDesignStatus` in `src/components/pk/StatusPill.tsx` (question 1). Buyers' order pages read `/api/customer/orders` (`src/lib/buyerOrders.ts`); the shop's read `/api/shop/orders` (5c).
- Buyers' chats read `/api/chat/<id>` (`src/lib/chatThreads.ts`); the list and sending still use `/api/chat`. `emitOrderStatusChanged` in `src/lib/orderRealtime.ts` also writes the order step into the chat, so any new place that changes an order's step gets the line by calling it.
- `alertSavers` in `src/lib/savedProducts.ts` sends the saved-item alerts; the product edit route calls it. Promotions call it (5a); stock top-ups should too.
- Checkout no longer reports an error when something after the orders are saved fails (a notification, realtime). Before, the buyer was told to try again and could place the same orders twice.
- An admin who also owns a shop types the buyer's pickup code at their own shop like any owner; only an admin settling another shop's order skips it.
- The customer area's layout sends anyone with no saved login in the browser to `/login`, even when their session cookie is still good (CLAUDE.md says the cookie restores it; it doesn't). Phase 6 (accounts) should restore it.

## Decisions (15 Dec 2026)
- **Hosting: Vercel.** Every pushed branch and pull request gets a Vercel preview, so no Netlify steps are needed. Each phase is reviewed on its pull request's Vercel preview.
- **One shared database.** Previews, local testing and production use the same Supabase database, which holds only test data until launch. The rules for working with it:
  - Migrations only add things (new tables, new optional columns, new enum values), so `main`'s live code keeps working. Nothing is renamed or dropped before `redesign` merges into `main`.
  - Only `prisma migrate deploy`, never `migrate dev` or `migrate reset`, against it. Davy is told before each migration runs.
  - If `main` gets a migration, merge `main` into `redesign` first, so the migration history never forks.
  - Test data shows on pakalale.com and may send real push and email to team members. Clean the test data before launch (Phase 10).
  - Vercel Cron runs only on production deployments, so timed jobs (the 1-hour auto-cancel) must also work without cron, for example by applying the time limit when the order is next read.
- **`design/` stays local.** It's listed in `.gitignore` and is never committed or pushed. The plan and screens are read from the local copy.
- The other questions are asked phase by phase, as they come up.

## Questions for Davy

### Answered 15 Dec 2026 (after 2d)
1. ~~Status words~~ (Davy asked me to decide): `order_placed` → **Awaiting shop**; `approved` → **Confirmed**; new `ready_for_pickup` → **Ready for pickup**; `en_route` and the courier stages → **On the way**; `arrived` (the buyer is at the shop) → **At the shop**, a step between Ready for pickup and Collected so the shop sees who is waiting (brand tone, like Ready); `completed` → **Collected** for pickup orders and **Delivered** for delivery orders (`delivered` → Delivered); `cancelled` → **Cancelled**. Built in Phase 3.
2. **Delivery and online payment: keep them visible.** Yango delivery and Airtel Money stay in the flows. Where delivery is switched off (`DELIVERY_INTEGRATION_ENABLED`), it shows as "Coming soon", as the design draws it.
3. ~~Post types~~: decided earlier (see below).
4. **Pages with no design: keep them all and design them myself** in the style of the provided screens (shop visitors, `/track/[token]`, likes and shares lists, admin revenue, opportunities and notifications, voice messages, subscriptions and rental). Post dislikes: the button stays off (2d) and the data is kept.
5. **Admin roles: keep the current four** (super admin, finance admin, verification officer, support admin); the redesigned admin screens use them.
6. **Admin sign-in stays at `/chickenpoop`.**
7. **SMS: left out for now.** No phone codes or SMS broadcasts; sign-up stays email-first until a provider is chosen.
8. **Support number and policies:** written in Phase 7, full versions as a baseline for Davy to edit, with a placeholder number (+260 970 000 000) clearly marked.
9. ~~Product sizes~~: decided earlier (see below).
10. ~~Lucide version~~: 1.80.0.
11. **Motion:** a little more life where it helps, never more than needed, still no bouncing.
12. **Visitors add to the cart without signing in**, and sign in when they place the order. Done in 2d: Add no longer opens the sign-in sheet; the cart asks at checkout.
13. **Promotion prices at checkout:** fixed in Phase 3. Agreed.
14. **Shop response time:** worked out from chat replies later (B41). Agreed.
15. **Product addresses:** migration `20261215170000_product_slugs` applied on 15 Dec; all 11 products have an address.

### Earlier decisions
3. Post types (Davy asked me to decide, 15 Dec): `product_arrival` → New arrival; `promotion`, `price_drop` → Promo; `customer_request`, `demand_signal` → Looking for; `general`, `shop_announcement`, `customer_review` → Post (`src/lib/feedKind.ts`). **Featured** is the shop's own choice ("Push one product to the top of nearby feeds"): free for now, one featured post at a time, at most once every 7 days, lasting 48 hours (`feed_posts.featured_until`), ranked first in its own market's feeds.
9. Product sizes (Davy asked me to decide, 15 Dec): real variants in `product_variants` with stock per choice, plus `products.option_names`. Products without variants work as before. Quick view in 2d, cart and checkout in Phase 3, product form in Phase 5.

There are no open questions right now.

## Backend to do
See `BACKEND_TODO.md`.
