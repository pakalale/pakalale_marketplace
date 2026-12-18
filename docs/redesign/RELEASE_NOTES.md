# Redesign release notes

The redesign replaces every screen of Pakalale (buyers, shops, admin, sign-in, help and system pages) and adds the backend those screens need. It was built on the `redesign` branch in pull requests #8 to #46 and goes live when `redesign` is merged into `main`.

Page by page detail, with what each phase left out, is in `docs/redesign/PROGRESS.md`. The old-to-new page list is in `docs/redesign/PAGE_MAP.md`. Backend work and its status is in `docs/redesign/BACKEND_TODO.md`.

## What changed

**Everyone**
- One look across the app (the `pk` design system), in light and dark. The theme follows the phone unless changed in Appearance.
- The home page is the shared feed for visitors and buyers: posts, Looking-for requests, deals and shops to follow. There is no separate marketing landing page.
- Public pages that work without an account: search, markets, market pages, categories (`/c/<slug>`), product pages (`/p/<slug>`, with link previews), storefronts (`/s/<shopId>`), deals, posts, the cart, Sell on Pakalale, How it works, Help, Contact and the policy pages.
- New 404, error, offline and maintenance screens.
- Photos come from Cloudinary as WebP at the screen's width, so they are about 10 times smaller.

**Buyers**
- New cart and checkout: one order per shop, a collect-by day, and prices and stock checked again before the order is placed.
- Orders show six clear steps, a 4-digit pickup code, "I'm at the shop", cancel, report a problem, reviews and a receipt.
- Messages are linked to the product or order they're about. Notifications and Saved (products, shops, posts) are new.
- Looking-for requests have their own form, expire after 7 days, and collect replies from shops.
- Account settings: profile, password, notification choices, privacy, appearance, and "Sign out everywhere else".

**Shops**
- A new shop area with home, orders, products, messages, notifications, analytics, sales book, smart products, My shop, setup and verification, and settings.
- A shop has **1 hour** to confirm a new order. If it doesn't, the order cancels and the buyer is told.
- Handover with the pickup code. The sales book records walk-in sales too.
- Products can have sizes or colours with their own stock, and can be services without a stock count.
- Opening hours, special days, location with a map pin, and payment numbers.

**Admins**
- A new admin area (sign-in stays at `/chickenpoop`): dashboard, orders (with the "No reply after 30 minutes" queue), verification, shops, users, reports and contact messages, markets, categories, deals and banners, push broadcasts, analytics, content pages, team, audit log and settings.
- Phone numbers are hidden in admin until someone presses Show, and each reveal is logged.

## Old links

Every old address still works. Those that moved redirect:

| Old | New |
|---|---|
| `/feed` | `/` |
| `/checkout` | `/customer/checkout` |
| `/customer/cart` | `/cart` |
| `/customer/search?q=…` | `/search?q=…` |
| `/customer/locations` | `/markets` |
| `/customer/locations/<market>` (slug or id) | `/markets/<slug>` |
| `/customer/locations/<market>?shopId=…` | `/s/<shopId>` |
| `/customer/locations/<market>?productId=…` | `/p/<productId>` (the product page) |
| `/?category=Electronics` and the other old department tiles | `/c/<category>` |
| `/?q=…`, `/?market=…`, `/?sort=…` and the other old home filters | `/search` with the same filters |
| `/shop/feed` | `/shop` |
| `/shop/overview`, `/shop/virtual-shop` | `/shop/my-shop` |
| `/customer/profile/<shop owner>` | that shop's storefront |

## Database

Nine new migrations (15 to 17 Dec 2026). They only add tables, columns and seed data, and nothing is dropped. **All nine are already applied** to the shared Supabase database (`prisma migrate status`: up to date), so **launch needs no migration**. The live site on `main` has been running on that database alongside them.

## Environment variables

| Variable | Where | Needed? | What it does |
|---|---|---|---|
| `CRON_SECRET` | Vercel (Production) **and** GitHub repository secret | Yes, for the 1-hour order limit | Lets the order timer cancel unconfirmed orders. GitHub calls `/api/cron/expire-orders` every 5 minutes (`.github/workflows/expire-orders.yml`), and Vercel adds one daily run (Hobby allows only one). Use the same long random value in both places. Without it the route refuses every call, and overdue orders only cancel when someone opens them. |
| `MAINTENANCE_MODE` | Vercel | Optional | `1` shows the maintenance page everywhere (after a redeploy). |
| `MAINTENANCE_UNTIL` | Vercel | Optional | The text for "back by", for example `06:00 on Sunday 15 Dec`. |
| `APP_URL` | GitHub repository *variable* | Optional | The site address the timer calls. Defaults to `https://www.pakalale.com`. Use the `www` address: the bare domain redirects, and the redirect drops the secret. |

`VERCEL_ENV` is set by Vercel itself; it hides the `/dev/components` page in production. All other variables are unchanged.

## Launch day

1. Settle #47 first (Nchimunya's two newer commits on `main`). The release PR merges cleanly only after it.
2. Set `CRON_SECRET` in Vercel (Production) and as a GitHub repository secret named `CRON_SECRET`.
3. Merge `redesign` into `main`, and wait for the Vercel production deploy.
4. In GitHub > Actions > "Expire unconfirmed orders", press **Run workflow** once. It should finish green, with `{"cancelled":…}` in the log.
5. Check on a phone: open the home page, a product, add to cart, check out a test order, confirm it from the shop, hand it over with the code. Then sign in to admin and open the dashboard and Orders.
6. Decide when to clean out the test data (test shops, products, orders, chats). The database is shared, so that is a separate step, to be done carefully and announced first.
7. The 6 old test orders made before the reply limit existed have no reply-by time. They stay "New" until someone confirms or declines them, and you decided to handle them later. Cleaning the test data covers them too.

## Waiting on you

These were left out on purpose and need a decision, a provider or text from you. None blocks the release.

- **Text:** the support phone number and hours, and the Returns, Terms and Privacy text. The policy pages mark the missing parts clearly; the content editor in admin publishes them.
- **SMS** (needs a provider): phone sign-up and sign-in, codes, SMS on broadcasts.
- **Admin 2-step codes.**
- **Buyers opening a shop** with the same account. Today a buyer is told selling needs a separate seller account.
- **Later jobs:** deleting verification papers 90 days after a decision, delete account (30 days to undo), scheduled broadcasts, market-specific banners, automatic moderation flags.
- **Delivery at checkout:** must be rebuilt before Yango delivery is switched on. Pickup only until then.
- **Text size and Save data** in Appearance.
- **Partner logos** (Airtel Money, MTN MoMo, Zamtel Kwacha, Yango): text until you send logo files you have permission to use.
- **Cancelling at the shop:** a buyer at the shop can still cancel today. Say if that should be blocked.
- The "Not carried over (Davy to confirm)" lists in `PROGRESS.md`. Features from the old app that were dropped or changed are listed there phase by phase.

## Final check (Phase 10)

Every page was checked on a local production build: 85 addresses as a visitor, a buyer and a shop owner, at 320, 360, 390, 768 and 1440 wide, in light and dark.

- Nothing scrolls sideways at any width. There is no test or dummy text, money is always K1,234, times are 24-hour, and plurals are right.
- Every old link redirects (table above), and unknown addresses show the "We can't find that page" screen.
- Fixed in #46:
  - Review stars showed empty (a missing colour).
  - Feed and product videos showed as broken photos; they now show their first frame with a play badge.
  - Small buttons, chips and the heart on product photos now have a 44 × 44 tap area on touch screens, without changing their look.
  - Photo counters ("1/3") are easier to read on light photos.
  - Two unlabelled buttons in the shop's chat list now have labels.
- Matches the design and was left as is:
  - The yellow "Add" on every product card and "Confirm" on every new order row: the designs draw them that way.
  - Helper and caption text at 12–14px: these are the design's small text sizes. Running text is 15px or more.
- Not checked here:
  - **Admin screens:** a test admin session can't be created from this machine. Please check them on the preview.
  - **A real phone:** please do this as well, in both themes.
- Fixed in #49: every page asks `/api/auth/me` whether the visitor is signed in, and visitors' browsers logged the "no" as a 401 error. Signed out now answers 200 with `{"user":null}`; a saved login whose session has ended is still signed out.
