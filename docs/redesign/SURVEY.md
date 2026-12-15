# Redesign survey (Phase 0)

What the app is today, written before any redesign work. Branch point: `main` at `075d3df`.

## Stack

| | Today |
|---|---|
| Framework | Next.js 16.5 (App Router), React 19.2, TypeScript 5 |
| Router | App Router with route groups: `(landing)`, `(auth)`, `(dashboard)` (customer + shop), `(admin)`. No `proxy.ts`; auth gating lives in the group layouts and in each API route (`requireSession`). |
| Styling | Tailwind CSS v4 (`@tailwindcss/postcss`, no `tailwind.config`), theme in `src/app/globals.css` (385 lines, shadcn CSS variables + Pakalale colours). `tw-animate-css` for animation utilities. |
| UI library | shadcn `base-nova` style on `@base-ui/react`. 15 primitives in `src/components/ui/` (button, card, dialog, sheet, dropdown-menu, input, select, tabs, skeleton, avatar, badge, label, scroll-area, separator, textarea). |
| Icons | `lucide-react` **1.33.0** (design asks for 1.80.0, stroke 1.75). Some emoji and custom images in the UI today. |
| Font | Inter through `next/font/google` (`--font-sans`). Design wants it self-hosted from `design/design-system/fonts`. |
| Theme | `.dark` class on `<html>`, stored in localStorage `pakalale-theme`, light or dark only (no "System"). Inline init script in `app/layout.tsx`. Design wants `data-theme="light"|"dark"` and "Same as phone" as default. |
| Animation | `framer-motion` 13 and `tw-animate-css`. |
| Toasts | `react-hot-toast`, styled yellow today. |
| Forms | react-hook-form + zod. |
| Client state | Zustand stores in `src/store/` (auth, cart, wishlist, chat, orders, notifications, online, typing, push, install). The wishlist ("Saved") is localStorage only, not in the database. |
| Data fetching | `src/hooks/useApi.ts` (SWR-style in-memory cache with dedupe), `useCountPolling`. |
| Backend | Next.js route handlers under `src/app/api/*` (~75 routes). Custom JWT session cookie (`pakalale-session`), Google OAuth, email verification. |
| Database | Supabase PostgreSQL via Prisma 7.10 (`@prisma/adapter-pg`), 41 models, 15 migrations in `prisma/migrations`. |
| Realtime | Supabase Realtime private channels (chat, notifications, presence), REST broadcast from the server. |
| Media | Cloudinary (`next-cloudinary`, `/api/upload`). |
| Maps | Leaflet + react-leaflet (pickup and delivery maps). |
| PWA | `src/app/manifest.ts`, `public/sw.js`, `public/offline.html`, web push (`web-push`, VAPID). |
| Node | v22 locally and in CI. No `.nvmrc` or `engines` field. |
| Build | `npm run build` = `prisma generate && next build`. Type check: `npm run typecheck`. Lint: `npm run lint`. **There is no test suite.** |

## How it is deployed

**The app deploys to Vercel, not Netlify.** The redesign plan was written for Netlify, so this needs a decision (see "Questions for Davy" in `PROGRESS.md`).

- `vercel.json`: framework `nextjs`, build `npm run build`, output `.next`. There is no `netlify.toml`, no Netlify functions and no `_redirects` file.
- Production branch: **`main`**. GitHub default branch is `main`; `DEPLOY.md` says Vercel builds every push to `main`.
- Redirects live in `next.config.ts` (`/checkout` → `/customer/checkout`). Headers there stop `sw.js` being cached.
- CI (`.github/workflows/test.yml`) runs type check and build, but only on pushes to `main`/`develop` and on pull requests **into `main`**. Pull requests into `redesign` get no CI today; Phase 1 should add `redesign` to the workflow triggers.
- Migrations are run by hand (`npx prisma migrate deploy` against `DIRECT_URL`).

### Environment variables the code reads

| Group | Variables |
|---|---|
| Database | `DATABASE_URL`, `DIRECT_URL` |
| Session and auth | `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `APP_URL`, `NEXT_PUBLIC_APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Supabase Realtime | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` |
| Media | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |
| Email | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` |
| Push | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |
| Delivery | `YANGO_DELIVERY_TOKEN`, `YANGO_DELIVERY_API_URL`, `YANGO_COUNTRY_CODE`, `DELIVERY_QUOTE_SECRET` |
| Admin seed | `ADMIN_SEED_*` (script only) |

**Shared database risk.** There is one Supabase project. Unless Vercel's Preview environment has its own `DATABASE_URL`, preview deployments of `redesign` write to the **production** database (real orders, real notifications to real shop owners). I will not run migrations, seeds or data-changing flows against it without asking.

## Running it locally

- `npm install`, then `npm run dev` (port 3000). `.env` must hold the variables above; realtime, email, push and uploads switch themselves off when their keys are missing.
- Because `.env` points at the shared database, local browser testing will block non-GET `/api/*` requests unless Davy gives me a separate database (a second Supabase project or a local Postgres with `prisma migrate deploy` + `db:seed`). A separate database is strongly recommended before Phase 3 (buying) and Phase 5 (shop orders).

## Comparing with the designs (screenshots)

- Playwright is not installed. Google Chrome is (`/usr/bin/google-chrome`).
- Plan: add `@playwright/test` as a dev dependency in Phase 1 and a script `scripts/redesign/shoot.ts` that:
  1. opens a route at 360, 390, 768, 1280 and 1440 wide, in light and dark (setting `data-theme`),
  2. saves PNGs to a git-ignored folder (`.redesign-shots/`),
  3. puts them side by side with `design/screens/<group>/png/<Screen>-<theme>.png` in a small local HTML report.
- It runs against `npm run dev`, mocks every non-GET request, and is never part of the production build. The design PNGs are never copied into `public/`.

## What the designs need that the code doesn't do yet (summary)

Details per screen are in `PAGE_MAP.md`; the backend list is in `BACKEND_TODO.md`.

- Status words: the DB has 9 order statuses (`order_placed`, `approved`, `en_route`, `arrived`, delivery stages, `delivered`, `completed`, `cancelled`). The design uses 6 (Awaiting shop, Confirmed, Ready for pickup, On the way, Collected/Delivered, Cancelled). There is no "ready" status today.
- No product page route (products open in `ProductDetailModal`), no Deals page, no followed shops, no reports, no pickup code, no 1-hour reply limit, no chats tied to products or orders, no walk-in sales, no SMS/phone sign-up, no working password reset, no delete account, no admin 2-step code, no categories table, no help/legal/404/error pages.
- Post types differ: DB has 8 (`promotion`, `product_arrival`, `price_drop`, `customer_request`, `customer_review`, `shop_announcement`, `demand_signal`, `general`); the design uses 5 (New arrival, Promo, Featured, Looking for, Post).
- Payment: DB has Airtel Money and Cash with an escrow model; design says pay at pickup (cash or mobile money), online payment "Coming soon".
- Delivery: Yango and inDrive delivery are wired in today; the design shows delivery as "Coming soon".
