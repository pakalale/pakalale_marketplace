# Redesign progress

Production branch: `main`  ·  Redesign branch: `redesign`
Hosting: **Vercel** (decided 15 Dec; the plan's Netlify steps don't apply)
Redesign preview: the Vercel branch URL for `redesign` (Vercel dashboard > Deployments, filtered to the branch). Each phase has its own preview link on its pull request.

| Phase | Branch | Pull request | Status |
|---|---|---|---|
| 0 Set up and survey | redesign-00-setup | #8 | merged |
| 1a Database tables | redesign-01-schema | #9 | merged |
| 1 Foundations | redesign-01-foundations | #10 | merged |
| 2a Home and app frame | redesign-02a-home | #11 | in review |
| 2b Search, category, deals | redesign-02b-search | #12 | in review |
| 2c Markets, market page, storefront | redesign-02c-markets | #13 | merged |
| 2d Product page, quick view, post | redesign-02d-product | #14 | in review |
| 3 Buying | redesign-03-buying | | to do |
| 4 Talking | redesign-04-talking | | to do |
| 5 Shop owner tools | redesign-05-shop-owner | | to do |
| 6 Accounts and settings | redesign-06-accounts | | to do |
| 7 Info and system pages | redesign-07-info | | to do |
| 8 Admin | redesign-08-admin | | to do |
| 9 Fixes outside the design | one branch per fix | | to do |
| 10 Final check and release | redesign → main (Davy merges) | | to do |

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
- [x] Sign-in sheet: opened by Add, Like, Save and Comment when logged out; finishes the tap after sign-in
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

## Notes for later phases
- `npm run lint` has 26 errors in files this redesign hasn't touched yet. Each is fixed when its file is redesigned; CI runs only the type check and build.
- Until Phase 3 ships the "Ready for pickup" step, the new `ready_for_pickup` status reads as `approved` everywhere (`src/lib/orderStatus.ts`).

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
1. **Status words.** The DB has 9 order statuses, including the Yango/inDrive delivery stages and "arrived". Is this mapping right: `order_placed` → Awaiting shop, `approved` → Confirmed, new "ready" → Ready for pickup, `en_route`/delivery stages → On the way, `completed`/`delivered` → Collected/Delivered, `cancelled` → Cancelled? What does "arrived" (customer at the shop) become?
2. **Delivery and online payment.** Yango/inDrive delivery and Airtel Money with escrow work today. The design shows both as "Coming soon". Hide them behind a switch (my suggestion, so nothing is lost) or keep them visible?
3. ~~Post types~~ (Davy asked me to decide, 15 Dec): `product_arrival` → New arrival; `promotion`, `price_drop` → Promo; `customer_request`, `demand_signal` → Looking for; `general`, `shop_announcement`, `customer_review` → Post (`src/lib/feedKind.ts`). **Featured** is the shop's own choice, as the compose screen says ("Push one product to the top of nearby feeds"): free for now, one featured post at a time, at most once every 7 days, lasting 48 hours (`feed_posts.featured_until`). It ranks first in its own market's feeds. If you later want to charge for it, the column already supports that.
4. **Pages with no design** (`PAGE_MAP.md`, last section): `/shop/visitors`, post likes/shares lists, `/track/[token]`, `/admin/revenue`, `/admin/opportunities`, `/admin/notifications`, post dislikes, voice messages, subscriptions and rental. Keep and restyle them all? Any to retire?
5. **Admin roles.** Today: super admin, finance admin, verification officer, support admin. Design: Owner, Admin, Support, Moderator. Replace, or map (and where does finance go)?
6. **Admin sign-in URL.** Admin sign-in lives at the hidden `/chickenpoop`. Keep that URL for the redesigned sign-in?
7. **SMS provider.** Phone-first sign-up, codes and SMS broadcasts need one (for example Africa's Talking or Twilio). Which one, and who holds the account?
8. **Support phone number** (correction 5) and **policy texts** (correction 8). Not needed until Phase 7; noting them now.
9. ~~Product sizes~~ (Davy asked me to decide, 15 Dec): real variants. The design needs stock per combination ("Size 46 is sold out in brown", "Sold out in this size" in the cart), which free-form `attributes` can't track. New table `product_variants` (options such as Colour and Size, its own stock and optional price) plus `products.option_names`. A product without variants works as today. Cart and checkout learn about variants in Phase 3, and the product form in Phase 5.
10. ~~Lucide version~~: upgraded to 1.80.0 as the design pins it (Phase 1). Say if you want it reverted.
11. **Motion versus "lively".** The spec asks for quiet motion (no bouncing). Phase 1 keeps to it: fades and slides for sheets, toasts and lists, skeleton shimmer, pressed states, counters that tick up. Say if you want more than that.

## Questions raised in Phase 2a
12. **Logged-out Add.** The design asks visitors to sign in before adding to the cart, while today's site lets them fill a cart first. I followed the design: Add opens the sign-in sheet and adds the item once they're in. Anything already in a visitor's cart stays there. OK?

## Questions raised in Phase 2b
13. **Promotion prices at checkout.** Deals show the promotion price, but checkout still charges `products.price`. No shop can create a promotion yet (that's Phase 5), so nobody can hit this today. I'll make checkout honour running promotions in Phase 3. OK?

## Questions raised in Phase 2c
14. **Shop response time.** The design shows "Replies in about 1 hour" on the storefront, but `shops.avg_response_time` is never worked out (it's 0 for every shop), so I left the line out. I can compute it from chat replies in a later phase (B41). OK?

## Questions raised in Phase 2d
15. **Product addresses.** New products get a name address (`/p/hp-laptop-b208e15d`). For the 11 existing products I wrote a migration that fills theirs in the same way (`20261215170000_product_slugs`, it only fills empty slugs). Until it runs, their pages work by id. OK to apply it to the shared database?

## Backend to do
See `BACKEND_TODO.md`.
