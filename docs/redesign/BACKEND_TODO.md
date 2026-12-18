# Backend to do

Davy decided (15 Dec 2026) that the redesign also builds the backend a page needs. If the backend already exists, we only restyle the page. If it's new, we build it with the page and improve the workflow where it helps. Every item marked **Schema** or **Ask** waits for Davy's yes before any migration or change to sign-in, payments or user data, because the preview and production share one database (rules in `PROGRESS.md` under "Decisions").

Migration `20261215090000_redesign_tables` (applied 15 Dec 2026) holds the tables for most items. Migration `20261215120000_variants_saved_posts_featured` (Phase 2a) adds product variants, saved posts and the Featured end time. "Tables ready" means the database part exists; the API and screens come with each item's phase.

Legend: **Schema** = Prisma migration · **API** = new or changed route · **Ext** = outside service or key · **Ask** = needs a decision from Davy first.

| # | Item | Phase | Needs | Priority (spec §11) | Status |
|---|---|---|---|---|---|
| B1 | Order status mapping: show the 6 design words over today's 9 DB statuses, and add a "ready for pickup" step | 3 | Schema (new enum value or `readyAt`), API | High | done: words in `toDesignStatus` (3a); `ready_for_pickup` step with `readyAt` (3b) |
| B2 | 1-hour reply limit: auto-cancel unconfirmed orders, tell the buyer, countdown for the shop, "No reply after 30 minutes" admin queue | 3, 5, 8 | Schema (`confirmBy`), a scheduled job (Vercel Cron or Supabase `pg_cron`), API | High | new orders get `confirmBy` (3a); cancelled when the buyer or shop opens their orders (3b, `expireUnconfirmed` in `src/lib/orderFlow.ts`); shop countdown (5c) and admin "no reply" card (8a) done; scheduled job `/api/cron/expire-orders`: GitHub Actions every 5 minutes, Vercel daily backstop (9a, needs `CRON_SECRET`) |
| B3 | Pickup code (4 digits) on ready orders; handover screen checks it, records payment method and who collected, writes the sales book | 3, 5 | Schema, API | Medium | code made when the shop marks it ready, shown to the buyer (3b); the API checks it on handover (5 tries) and records payment and who handed over; still to do: the handover screen and the sales book (5) |
| B4 | Collect-by date chosen at checkout; blocked on closed days | 3 | Schema, API | Medium | done (3a): the next 3 days every shop is open, today only while there's time; checked again when placing |
| B5 | Re-check stock and price when the cart opens and on placing; warn, never change silently; block stock 0 | 3 | API | High | done (3a): `POST /api/cart/check`, `POST /api/checkout` (`src/lib/checkout.ts`) |
| B6 | One stock source: posts and cards read product stock live (stop using `productSnapshot` stock) | 2 | API | High | done (feed 2a; cards and search 2b) |
| B7 | Report a problem (buyer → order/shop), admin reports queue and decisions | 3, 8 | Schema, API | Medium | buyer side done (3b: `POST /api/customer/orders/<id>/report`, reply due in 1 working day, shop and admins told); admin queue and decisions in Phase 8 |
| B8 | Product slug and public `/p/<slug>` page with meta tags | 2 | Schema (`slug` + backfill), API | Medium | done (2d): page, API, meta tags, slug on new products; existing products filled by migration `20261215170000_product_slugs` (applied 15 Dec) |
| B9 | Deals: start/end times on promotions, "Ending soon" sort, end-time wording; admin deals and live banners | 2, 8 | Schema, API | High (correction 3) | shown on Deals and home (2b); checkout charges promo prices from the promotions table (3a); shops create them in 5, admins in 8 |
| B10 | One categories table managed by admins, used by tiles, filters, search, add product, sign-up; hide empty ones | 2, 8 | Schema + data migration from `lib/storeCategories.ts`, API | High | seeded and used by search, tiles and category pages (2b); admin management in 8 |
| B11 | Follow shops; followed shops first in the feed; Saved → shops you follow | 2, 4 | Schema, API | Medium | done: follow API and feed order (2a); Saved → Shops tab (4b) |
| B12 | Saved products stored server-side (today localStorage), price-drop and back-in-stock alerts | 4 | Schema, API, job | Low | done (4b): kept on the account; alerts when the shop edits price or stock. Promotions starting call `alertSavers` too (5a) |
| B13 | Chats linked to a product or an order; order events as system messages | 4 | Schema (`Chat.productId`, `Chat.orderId`), API | Medium | done (4a): chats pin the order or product they were opened from; order steps become lines; product, order and location cards |
| B14 | Looking-for posts: 7-day expiry (today 30), close by buyer, replies sorted by price | 4 | Schema (default), API | Medium | done (4c): migration `20261216090000_looking_for`, `src/lib/lookingFor.ts`, `/api/looking` |
| B15 | Post types: map 8 DB types to the design's 5; promo old price, new price and end date | 2, 5 | Ask, maybe Schema | — | done (5a): types decided 15 Dec; promotions keep normal price, promo price and end date in `promotions`, shown in the feed and Discover deals |
| B16 | Walk-in sales in the sales book, lowering stock, 10-minute undo, spreadsheet download | 5 | Schema, API | Medium | done (5e) |
| B17 | Services (products without a stock count) | 5 | Schema (`kind`), Ask | — | done (5b): services and "Track stock" off skip the stock count in checkout; migration `20261217090000_product_stock_options` |
| B18 | Shop payment numbers (cash, Airtel Money, MTN MoMo, Zamtel Kwacha) shown to buyers | 5, 6 | Schema, Ask (payments) | — | tables ready |
| B19 | Special opening days (holidays) | 6 | Schema (`hours` JSON shape) | — | done (6d) |
| B20 | Shop location loads into settings and is required | 6 | API/front end | High | done (6d) |
| B21 | Working password reset (the page exists, nothing behind it; `AuthTokenPurpose.PasswordReset` already exists) | 6 | API, Ask (sign-in) | Medium | done (6a, link by email) |
| B22 | Phone-first sign-up and sign-in with 6-digit SMS codes, call fallback, lockout after 5 tries | 6 | Schema, Ext (SMS provider), Ask | High | tables ready; 6a kept email (Davy: phone later, no lockout); password reset by email link done in 6a |
| B23 | Change password, devices list with sign out, download my data | 6 | Schema (sessions/devices), API, Ask | Medium | partly done in 6c: change password, sign out everywhere else, download my data; devices list not built (Davy) |
| B24 | Delete account with 30 days to undo; blocked while an order is open | 6 | Schema, job, Ask | Medium | tables ready; Davy: not in 6c |
| B25 | Notification settings per kind (push, SMS, email) | 6 | Schema, API | — | push per kind done in 6c (orders, messages, price drops, back in stock); SMS and email wait for senders |
| B26 | Theme "Same as phone" and "Save data" preference | 1, 6 | front end (localStorage) | — | theme done in 6c; Save data to do |
| B27 | Maintenance switch that still lets shops hand over orders; error codes on error pages | 7 | Schema (`PlatformConfig`), API | Low | tables ready |
| B28 | Help articles and policy pages as content admins can edit | 7, 8 | Schema, API, Ask (or static files first) | — | tables ready |
| B29 | Admin 2-step code (authenticator), roles Owner/Admin/Support/Moderator, append-only audit log including "opened papers" and "revealed phone" | 8 | Schema, API, Ask (sign-in) | High | 2-step columns ready; roles wait on a decision |
| B30 | Masked phone numbers in admin with logged reveal | 8 | API | Medium | done in 8b: masked everywhere in admin, Show logs phone.reveal |
| B31 | Moderation: automatic flags (phone numbers in text, test content, price outliers, duplicate photos, pay-first posts) | 8 | Schema, job | Medium | tables ready |
| B32 | Disputes | 8 | Schema, API, Ask | — | tables ready (reports with kind = dispute) |
| B33 | Broadcasts (push now, SMS later) | 8 | API, Ext (SMS) | — | push broadcasts done in 8d; SMS and scheduling wait |
| B34 | Verification papers kept private, deleted 90 days after a decision; reasons for rejection | 5, 8 | Cloudinary private delivery, job | Medium | partly done in 5f: new uploads private, one rejection reason shown; the 90-day deletion job is still to do |
| B35 | Trending searches: 3+ letters, with results, signed-in only; de-duplicate trending shops | 2 | API | Medium/Low | done (2b): also skips half-typed words |
| B36 | Order IDs shown as # + last 6 characters everywhere | 1 | front end helper | Medium | done (`shortOrderId`; last stragglers fixed in 8a) |
| B37 | Offline: cache last feed, orders and pickup codes in the service worker | 7 | `sw.js` | Medium | to do |
| B38 | Saved posts (bookmark), listed on the Saved page's Posts tab | 2, 4 | Schema, API | Medium | done: save API (2a); Saved → Posts tab (4b) |
| B39 | Product variants (colour, size) with stock per variant: quick view choice, cart line, checkout reservation, sold-out per size | 2, 3, 5 | Schema, API | High | table ready (2a); product page and quick view choice, cart line with variant done (2d); checkout takes and cancelling restores stock per variant (3a, migration `20261215190000_order_line_variants`); product form 5 |
| B40 | Featured posts: a shop features one product post; it rides at the top of nearby feeds for 48 hours; one at a time, once every 7 days, free for now | 2, 5 | Schema, API | Medium | column and feed ranking ready (2a); compose and limits in Phase 5 |
| B41 | Shop response time ("Replies in about 1 hour") from how fast shops answer chats | 2, 5 | API (job or on read) | Low | done (9f): on read, cached an hour |
| B42 | Shop list checks: one batch availability lookup for lists (search, markets) | 2 | API | Medium | done (2c) |
| B43 | Delivery at checkout: the address and courier price step (the old checkout had it for Yango). Rebuild it in the new checkout before `DELIVERY_INTEGRATION_ENABLED` is switched on; until then Delivery shows "Coming soon" | 3, 9 | API, front end | — | to do |
