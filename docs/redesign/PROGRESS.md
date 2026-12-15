# Redesign progress

Production branch: `main`  ·  Redesign branch: `redesign`
Hosting: **Vercel** (the plan says Netlify; see question 1)
Redesign preview: waiting for Davy to turn on preview deploys for `redesign`

| Phase | Branch | Pull request | Status |
|---|---|---|---|
| 0 Set up and survey | redesign-00-setup | (opened at the end of Phase 0) | in review |
| 1 Foundations | redesign-01-foundations | | to do |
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
- [ ] `design/` committed to the repo: waiting on question 3
- [x] `redesign` branch pushed; `redesign-00-setup` pull request opened
- [ ] Davy sets up preview deploys for `redesign` (question 1)

## Current phase: pages
None yet. Phase 0 changes no pages.

## Questions for Davy
1. **Vercel, not Netlify.** The app is on Vercel (`vercel.json`, `DEPLOY.md`); there is no Netlify site in the repo. Do we stay on Vercel for the previews? If yes, the Vercel steps are in the Phase 0 pull request. If there is a Netlify site for pakalale.com that I don't know about, tell me its name.
2. **Preview database.** Does the Vercel Preview environment use the same `DATABASE_URL` as production? If yes, every preview of `redesign` writes real orders and sends real notifications. I'd like a separate Supabase project (or branch) for Preview and for local testing before Phase 3. Until then I only read data and block writes while testing.
3. **Committing `design/`.** The GitHub repo is **public**, and `design/` is 46 MB (PNG screenshots, the PDF, the spec's merchant and roadmap notes). Committing it publishes all of it for good, in git history. Options: (a) commit it all, (b) commit everything except `screens/*/png` and the PDF, (c) keep it untracked locally and in Claude canvases only. Which one?
4. **Status words.** The DB has 9 order statuses, including the Yango/inDrive delivery stages and "arrived". Is this mapping right: `order_placed` → Awaiting shop, `approved` → Confirmed, new "ready" → Ready for pickup, `en_route`/delivery stages → On the way, `completed`/`delivered` → Collected/Delivered, `cancelled` → Cancelled? What does "arrived" (customer at the shop) become?
5. **Delivery and online payment.** Yango/inDrive delivery and Airtel Money with escrow work today. The design shows both as "Coming soon". Hide them behind a switch (my suggestion, so nothing is lost) or keep them visible?
6. **Post types.** Map today's 8 types to the design's 5: `product_arrival` → New arrival, `promotion`/`price_drop` → Promo, Featured → ?, `customer_request`/`demand_signal` → Looking for, `general`/`shop_announcement`/`customer_review` → Post. What makes a post "Featured": paid by the shop, picked by admin, or the shop's own pin?
7. **Pages with no design** (`PAGE_MAP.md`, last section): `/shop/visitors`, post likes/shares lists, `/track/[token]`, `/admin/revenue`, `/admin/opportunities`, `/admin/notifications`, post dislikes, voice messages, subscriptions and rental. Keep and restyle them all? Any to retire?
8. **Admin roles.** Today: super admin, finance admin, verification officer, support admin. Design: Owner, Admin, Support, Moderator. Replace, or map (and where does finance go)?
9. **Admin sign-in URL.** Admin sign-in lives at the hidden `/chickenpoop`. Keep that URL for the redesigned sign-in?
10. **SMS provider.** Phone-first sign-up, codes and SMS broadcasts need one (for example Africa's Talking or Twilio). Which one, and who holds the account?
11. **Support phone number** (correction 5) and **policy texts** (correction 8). Not needed until Phase 7; noting them now.
12. **Product sizes.** Quick view lets the buyer choose a size, but products have no variants today (free-form `attributes` only). Add real variants (schema), or read sizes from `attributes`?
13. **Lucide version.** The design pins `lucide-react@1.80.0`; we have 1.33.0. OK to upgrade in Phase 1?
14. **Motion versus "lively".** The spec asks for quiet motion (no bouncing). I'll keep to it: fades and slides for sheets, toasts and lists, skeleton shimmer, pressed states, counters that tick up. Say if you want more than that.

## Backend to do
See `BACKEND_TODO.md`.
