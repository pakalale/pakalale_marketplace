# Redesign progress

Production branch: `main`  ·  Redesign branch: `redesign`
Hosting: **Vercel** (decided 15 Dec; the plan's Netlify steps don't apply)
Redesign preview: the Vercel branch URL for `redesign` (Vercel dashboard > Deployments, filtered to the branch). Each phase has its own preview link on its pull request.

| Phase | Branch | Pull request | Status |
|---|---|---|---|
| 0 Set up and survey | redesign-00-setup | #8 | merged |
| 1a Database tables | redesign-01-schema | #9 | in review (migration already applied) |
| 1 Foundations | redesign-01-foundations | #10 | in review |
| 2 Discovery | redesign-02-discovery | | to do |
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
None yet. Phase 1 changes no page layouts; existing pages only pick up the new colours, font, logo and toasts.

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
3. **Post types.** Map today's 8 types to the design's 5: `product_arrival` → New arrival, `promotion`/`price_drop` → Promo, Featured → ?, `customer_request`/`demand_signal` → Looking for, `general`/`shop_announcement`/`customer_review` → Post. What makes a post "Featured": paid by the shop, picked by admin, or the shop's own pin?
4. **Pages with no design** (`PAGE_MAP.md`, last section): `/shop/visitors`, post likes/shares lists, `/track/[token]`, `/admin/revenue`, `/admin/opportunities`, `/admin/notifications`, post dislikes, voice messages, subscriptions and rental. Keep and restyle them all? Any to retire?
5. **Admin roles.** Today: super admin, finance admin, verification officer, support admin. Design: Owner, Admin, Support, Moderator. Replace, or map (and where does finance go)?
6. **Admin sign-in URL.** Admin sign-in lives at the hidden `/chickenpoop`. Keep that URL for the redesigned sign-in?
7. **SMS provider.** Phone-first sign-up, codes and SMS broadcasts need one (for example Africa's Talking or Twilio). Which one, and who holds the account?
8. **Support phone number** (correction 5) and **policy texts** (correction 8). Not needed until Phase 7; noting them now.
9. **Product sizes.** Quick view lets the buyer choose a size, but products have no variants today (free-form `attributes` only). Add real variants (schema), or read sizes from `attributes`?
10. ~~Lucide version~~: upgraded to 1.80.0 as the design pins it (Phase 1). Say if you want it reverted.
11. **Motion versus "lively".** The spec asks for quiet motion (no bouncing). Phase 1 keeps to it: fades and slides for sheets, toasts and lists, skeleton shimmer, pressed states, counters that tick up. Say if you want more than that.

## Backend to do
See `BACKEND_TODO.md`.
