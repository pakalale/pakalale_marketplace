# 🚀 Pakalale Deployment Guide (Vercel + Supabase)

The app is a single Next.js deployment: the frontend **and** the API routes run
on Vercel. Supabase provides PostgreSQL and Realtime; Cloudinary continues to
serve uploads. There is no long-running Node/Socket.IO server and no EC2
instance to maintain.

| Concern | Service | Notes |
|---|---|---|
| Pages + `/api/*` | Vercel | `next build` / `next start`; no custom server |
| Database | Supabase Postgres | Prisma over the connection pooler |
| Live chat, notifications, presence | Supabase Realtime | Private channels, authorized by app-minted JWTs |
| Images / files | Cloudinary | Unchanged |

## 1. Supabase project

1. Create the project and copy **Project URL** and **Publishable key** from
   *Connect*.
2. Copy both connection strings from *Connect → ORM / Direct*:
   - **Transaction pooler** (port `6543`) → `DATABASE_URL`
   - **Direct connection** (port `5432`) → `DIRECT_URL` (migrations only)
3. Copy the **JWT secret** from *Project Settings → API → JWT Settings* →
   `SUPABASE_JWT_SECRET`. Realtime Authorization needs it to verify the tokens
   `/api/realtime/token` issues. (Projects that have moved to asymmetric signing
   keys must keep the legacy secret available for Realtime.)
4. Copy a **secret key** (`sb_secret_…`) → `SUPABASE_SECRET_KEY`. It is used
   server-side only, to broadcast events.

## 2. Apply the schema and realtime policies

```bash
# .env must contain DATABASE_URL and DIRECT_URL for this step
npm run db:generate
npx prisma migrate deploy
npm run db:seed
npm run db:create-admin   # optional, needs ADMIN_SEED_* env vars
```

### Moving existing data off the old database

If the old Postgres still holds production data, copy it first and skip
`db:seed`:

```bash
# 1. Dump the old database (schema, data and _prisma_migrations)
pg_dump "$OLD_DATABASE_URL" --no-owner --no-privileges -Fc -f pakalale.dump

# 2. Restore into Supabase over the DIRECT connection (port 5432, not 6543)
pg_restore --no-owner --no-privileges -d "$DIRECT_URL" pakalale.dump

# 3. Confirm Prisma sees every migration as applied
npx prisma migrate status
```

`pg_dump`/`pg_restore` must be client version 15 or newer to match Supabase.
Restoring the `_prisma_migrations` table is what lets `migrate status` report a
clean history; only run `migrate deploy` afterwards if it reports pending
migrations.

Then apply the Realtime policies, either through the CLI or by pasting the file
into the SQL editor:

```bash
supabase db push   # or run supabase/migrations/20261209120000_realtime_authorization.sql
```

Finally open *Realtime → Settings* and **disable “Allow public access”**.
Without that, private channels are not enforced.

## 3. Environment variables (Vercel → Project → Settings → Environment Variables)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Supabase pooled connection (`...pooler.supabase.com:6543/postgres?sslmode=require`) |
| `DIRECT_URL` | Supabase direct connection (`...:5432`) for migrations |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser key (`sb_publishable_…`) |
| `SUPABASE_SECRET_KEY` | Server-only key used to broadcast (`sb_secret_…`) |
| `SUPABASE_JWT_SECRET` | Signs/validates realtime channel tokens |
| `NEXTAUTH_SECRET` | Signs the `pakalale-session` cookie |
| `NEXTAUTH_URL`, `APP_URL`, `NEXT_PUBLIC_APP_URL` | Public site URL, e.g. `https://www.pakalale.com` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Transactional email |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Uploads |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Push notifications. Keep the same key pair: changing it disconnects every device |
| `YANGO_DELIVERY_TOKEN`, `YANGO_DELIVERY_API_URL`, `YANGO_COUNTRY_CODE`, `DELIVERY_QUOTE_SECRET` | Delivery integration |

`DIRECT_URL`, `SUPABASE_SECRET_KEY` and `SUPABASE_JWT_SECRET` are server-side
secrets: never expose them to the browser (`NEXT_PUBLIC_` prefix).

## 4. Deploy

Import the repository in Vercel with the project root as the root directory.
Build command `npm run build`, output directory `.next`. Production env vars must
be set before the first build; `prisma generate` runs as part of the build.

Google sign-in redirect URI for the deployed domain:
`${APP_URL}/api/auth/google/callback`.

## 5. Verify the deployment

- [ ] Signed-out `/api/auth/me` returns 200 with `{"user":null}`; sign-in sets `pakalale-session`.
- [ ] `GET /api/realtime/token` returns a token when signed in and 501 when
      `SUPABASE_JWT_SECRET` is missing.
- [ ] Two browsers signed in as different users: a chat message appears in the
      open conversation, and the recipient's badge/toast fires without reload.
- [ ] The green “online” dot updates when the other tab closes.
- [ ] An order status change fires the toast for the customer.
- [ ] An image upload returns a `res.cloudinary.com` URL.
- [ ] Reports/CSV export and delivery quote endpoints still respond.

## 6. Decommission EC2

Once the Vercel deployment is serving traffic:

1. Point the domain's DNS at Vercel and confirm HTTPS.
2. Stop the PM2 process (`pm2 delete pakalale`), then `pm2 save`.
3. Remove the nginx site and the Certbot certificates (`certbot delete`).
4. Take a final database dump from the old instance, then terminate it.

The repository no longer ships `server.ts`, PM2 config, nginx config or a
Dockerfile — Vercel builds the app directly.

## Troubleshooting

**Realtime connects but nothing arrives.** Check, in order: “Allow public
access” disabled under *Realtime → Settings*; the SQL policies applied; the
browser console shows no 401 from `/api/realtime/token`; `SUPABASE_SECRET_KEY`
set on Vercel (server broadcasts are dropped with a log line when it is
missing).

**`/api/realtime/token` returns 501.** `SUPABASE_JWT_SECRET` is not set.

**Prisma migrations fail with “prepared statement already exists” or timeouts.**
`DIRECT_URL` is pointing at the pooled port. Migrations must use `5432`.

**Too many database connections.** `DATABASE_URL` is pointing at the direct
connection instead of the pooler on `6543`.
