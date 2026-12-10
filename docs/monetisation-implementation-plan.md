# Monetisation, Shop Rentals, Admin Improvements & Dashboard Enhancements — Implementation Plan

This document records the audit findings, the decisions taken, and the remaining work plan for the monetisation / shop rental / admin improvements / dashboard enhancements request.

## Audit summary

- Database: Prisma + PostgreSQL (Supabase). Existing models: `User`, `Shop`, `Order`, `OrderItem`, `OrderDelivery`, `OrderEscrow`, `Review`, `PlatformConfig`, `Notification`, `AdminLog`, `ShopVerificationHistory` (+ shop `verificationDocuments` JSON), enums for roles/statuses.
- No subscription, rental, or revenue-transaction models existed. `PlatformConfig.commissionRate` defaulted to `0.05`; order creation and the admin revenue aggregation fell back to `0.05` when the config row was missing.
- Admin auth already existed: `/api/auth/admin-login`, `requireAdmin()` (server-side role + permission checks), `/chickenpoop` login entry, `AdminLog` auditing, admin sub-roles/permissions (`src/lib/adminPermissions.ts`).
- Normal login (`/api/auth/login`) did **not** reject admin accounts.
- The admin "verify" action did not check that required verification documents were submitted; the UI also allowed "Approve & Verify" regardless.
- Revenue API conflated "platform revenue" with commission amounts (`totalPlatformRevenue += classification.commission`), which violates the required distinction between total transaction value (GMV) and Pakalale's actual earnings (rental payments + future commissions).
- Terminology: several user-facing strings used "seller"/"buyer" (admin shops/users pages, admin revenue, shop analytics/feed/overview, signup, storefront, CSV headers).

## Decisions

- Commissions default to 0% everywhere (schema default, code fallbacks, seed, migration backfill). Commission modules stay individually configurable via the new `revenue_configuration` row.
- Shop activation target defaults to 100 and is stored on `platform_config` (`shop_activation_target`), changeable by admins via API.
- Qualifying shops = shops that are not `Rejected` and not `Suspended` (deleted shops do not exist in this schema).
- When the target is reached, `ensureShopActivation()` is idempotent: each qualifying shop gets one announcement notification (type `system`) and one `shop_subscription` row with status `NoticePeriod`; notice period is configurable (default 30 days) on `platform_config.notice_period_days`.
- A `NoticePeriod` subscription whose notice period has ended is treated as `Suspended` (see `getShopSubscriptionState`).
- Confirmed payments only: `POST /api/subscriptions/verify` is idempotent on `idempotencyKey`; only a recorded `Paid` subscription payment flips the shop to `Active`, creates a `RevenueTransaction` (type `rental_payment`), and notifies the shop owner.
- Admin accounts cannot log in through the normal login endpoints; they must use `/chickenpoop` / `/api/auth/admin-login`.
- Approval (`verify`) requires `businessLicense`, `taxCertificate`, and `nationalId` to be present; enforced in the API and reflected in the admin UI.
- Required verification documents = `businessLicense`, `taxCertificate`, `nationalId` (the same set the shop submission flow treats as complete).

## Completed in this change

1. Prisma schema + migration `20261210120000_monetisation`:
   - New enums: `SubscriptionStatus`, `SubscriptionPaymentStatus`, `RevenueTransactionType`, `RevenueTransactionStatus`.
   - New models: `RevenueConfiguration` (four revenue modules + shop rental: enabled flags, rates, rental price, billing period), `ShopSubscription`, `SubscriptionPayment` (idempotency-key unique), `RevenueTransaction`.
   - `PlatformConfig`: `commission_rate` default 0, new `shop_activation_target` (default 100) and `notice_period_days` (default 30).
   - Backfill: existing `commission_rate` set to 0; default `revenue_configuration` row seeded.
2. Code: commission fallbacks changed from `0.05` to `0` (`src/lib/adminTransactions.ts`, `src/app/api/orders/route.ts`, `prisma/seed.ts`).
3. Normal login rejects admin accounts (`src/app/api/auth/login/route.ts`); admin login remains the only admin entry point.
4. Verify gating: `src/app/api/admin/shops/route.ts` rejects `verify` when required documents are missing; admin shops UI disables Approve & Verify until all documents are submitted and shows which are missing.
5. New backend service `src/lib/monetisation.ts`: config accessors, qualifying-shop count/list, idempotent `ensureShopActivation()`, `getShopSubscription()`, `getShopSubscriptionState()`.
6. New admin API routes:
   - `GET/PUT /api/admin/rental-config` (revenue modules + activation target/notice period).
   - `GET/PUT/POST /api/admin/shop-activation` (status, target, run activation check).
   - `GET /api/admin/subscriptions` (subscriptions with shop and payment history).
   - `POST /api/subscriptions/verify` (idempotent confirmed payment → subscription Active + rental `RevenueTransaction` + owner notification).
7. Shop login response now includes the shop's subscription state (status, outstanding amount) for shop owners.
8. Terminology pass over clear user-facing strings (seller→shop, buyer→customer) in admin/shop pages, signup, storefront, CSV headers.

## Remaining work (Phase 2+)

1. **Revenue page / dashboard analytics (sections 3–4, 9)**: split "Platform Revenue" (total value of successfully completed transactions: GMV; exclude failed/cancelled/reversed/unpaid; refunds transparent) from "Our Revenue" (rental payments + commissions when enabled). Fix aggregation in `src/app/api/admin/revenue/route.ts` and `src/app/(admin)/admin/revenue/page.tsx`. Rental `RevenueTransaction` records must be summed into Our Revenue; no double counting.
2. **Top 10 Shops leaderboard (section 5)**: rank by completed sales value (revenue) or completed order count (sales), top 10, podium for top 3, shop avatar/name, rank, totals, completed orders, monthly performance with month selector. Backend aggregation endpoint + UI.
3. **Shop subscription management UI (sections 1.4, 1.5, 1.6)**: admin rental configuration panel (price, billing period, notice period, activation target/count, activation status, shops by subscription state: paid/pending/overdue), shop dashboard subscription status (status, start, expiry, next payment, payment history).
4. **Suspended/expired shop login messaging**: surface `payload.subscription` in the login UI for shop owners (expired status, outstanding amount, payment initiation option). Only confirmed payment (via the verify endpoint) reactivates.
5. **Admin notification styling (section 7)**: bold unread, highlighted borders for active, distinct styling for critical vs informational, mark-as-read action; cover shop verification alerts, rental activation announcements, payment failures, subscription expirations.
6. **Verification UI (section 6)**: show required vs submitted documents per shop and disable approve (already done for approve; also show which are missing / review status).
7. **Tests (section 11)**: unit/integration tests for commission defaults (0), threshold counting, idempotency of activation/announcements/payment verification, verify-without-documents rejection, admin login rejection, revenue aggregation rules, leaderboard ordering.
8. **Manual verification**: run the app against the dev DB; verify shop activation flow by temporarily lowering the target, check notifications, subscription status in shop dashboard, payment verification idempotency, and that orders get zero commission by default.

## Manual configuration notes

- `APP_URL`/`NEXTAUTH_URL` in production must be the site origin only (e.g. `https://pakalale.com`) so OAuth redirect URIs are not doubled.
- Google Console redirect URI must be exactly `https://pakalale.com/api/auth/google/callback`.
- The dev/prod database has been migrated (`prisma migrate deploy` applied `20261210120000_monetisation`).

## Phase: Shop suspension, customer visibility & missed opportunities (implemented)

New database models (migration `20261210200000_shop_opportunity_tracking`):

- `shop_activity_events` (`ShopActivityEvent`): id, shopId, productId (nullable), customerId (nullable), anonymousSessionId (nullable), eventType (`shop_impression`, `shop_profile_view`, `product_impression`, `product_view`, `favourite`, `add_to_cart_attempt`, `checkout_attempt`, `availability_request`, `product_enquiry_attempt`), source (`feed`, `search`, `locations`, `direct_link`, `other`), deduplicationKey (unique), metadata (jsonb), createdAt. Indexes on (shopId, createdAt desc) and (productId, createdAt desc).
- `shop_interests` (`ShopInterest`): id, shopId, productId (nullable), customerId, status (`active`/`withdrawn`), requestedAt, withdrawnAt, notifiedAt; unique (shopId, customerId) so duplicate opt-ins are prevented; notifiedAt records who was notified.

New/changed backend:

- `src/lib/shopAvailability.ts` — central availability service. Combines subscription state (from the subscription lifecycle), shop status (Rejected) and administrative suspension (suspendedAt/suspendedReason). Exposes `getShopAvailability(shopId)`, `getShopsAvailability(ids)`, redaction helpers (`redactShopContact`, `redactShopLocation`, `redactContactInfoFromText`) and `isProductTradeable(productId)`.
  - Active shops: trading, browsable, contact + location visible.
  - NoticePeriod / PaymentPending: browsable (historical catalogue) but not trading; contact/location hidden.
  - Suspended / Rejected: not trading; Rejected is not browsable; contact/location hidden.
- `src/lib/shopActivity.ts` — event recording with natural deduplication keys (`${eventType}:${targetId}:${actor}:${source}`) plus unique constraint on `deduplication_key`; repeats are idempotent no-ops (P2002 swallowed). Validation: target exists, product belongs to shop.
- `src/app/api/shop-activity` (POST) — ingestion endpoint with eventType/source validation, UUID validation, simple per-client rate limit (30/min), customerId taken from the session or anonymousSessionId.
- Feed (`/api/feed`) — records `shop_impression` events (source `feed`, fire-and-forget) and annotates posts of non-trading shops with `unavailable: true`, `unavailableMessage`, strips promotion presentation and marks the product snapshot unavailable.
- Search (`/api/search`) — records `shop_impression` (source `search`) and adds `unavailable` flags to product and shop results.
- Orders (`POST /api/orders`) — server-side block: if the shop is not trading, returns 409 `SHOP_UNAVAILABLE` and records a `checkout_attempt` event per product (deduped).
- Shop profile (`GET /api/shops?id=...`) — redacts physical address/coordinates and contact info for non-trading shops; description redacted for non-trading shops.
- Products list (`GET /api/products`) — adds `unavailable` flag per product (shop not trading) and redacts product description contact info for those products.
- Availability requests: `POST/GET/DELETE /api/shop-availability` — "Notify Me When Available" opt-in (explicit `notify: true` required), one active request per (shop, customer), withdraw support.
- Renewals: `notifyShopInterestCustomers(shopId)` (in `src/lib/shopInterest.ts`) is called from the subscription payment verification route; opted-in customers are notified once (notifiedAt set).
- Missed-opportunity analytics: `src/lib/shopOpportunityAnalytics.ts` (`getShopOpportunitySummary(shopId)`, `getAdminOpportunitySummary()`) + `GET /api/shop-opportunities?shopId=...` (owner/admin only) and `GET /api/admin/shop-opportunities` (admin only).

Still outstanding (UI + remaining wiring): shop profile page UI for the "Temporarily Unavailable" notice and redacted-contact display components, recording of favourite/add-to-cart/enquiry events (no server cart endpoint exists; client-driven), messaging restrictions for suspended shops. Completed in this pass: time-range filters (`days=7|30|90` or `since`/`until`) on `/api/admin/shop-opportunities` and `/api/shop-opportunities`; admin Missed Opportunities page at `/admin/opportunities` (nav entry "Missed Opportunities") with 7/30/90/all-day toggles; feed unavailable presentation in `FeedPost` (unavailable banner, "Unavailable" product badge, hidden Add/CTAs, "Notify Me When Available" button on unavailable products); shop-owner dashboard card (`src/components/MissedOpportunitiesCard.tsx`, mounted on the shop overview) showing the real per-shop summary from `/api/shop-opportunities?shopId=...`.
