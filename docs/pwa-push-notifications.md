# Installable app (PWA) and push notifications

Pakalale can be installed on a phone or computer and opened like an app. Signed-in people can turn on push notifications that reach the device even when Pakalale is closed.

This was built in five steps (PRs #4 and #5, December 2026). This page explains how each part works, where the code is, and how to set it up and debug it.

## Contents

1. [Making the site installable](#1-making-the-site-installable)
2. [Install popup](#2-install-popup)
3. [Saving each device](#3-saving-each-device)
4. [Sending push notifications](#4-sending-push-notifications)
5. [Asking for permission and the settings switch](#5-asking-for-permission-and-the-settings-switch)
6. [Setup](#setup)
7. [Testing and troubleshooting](#testing-and-troubleshooting)
8. [Limits we can't change](#limits-we-cant-change)

---

## 1. Making the site installable

| File | What it does |
|---|---|
| `src/app/manifest.ts` | App name ("Pakalale Market", short name "Pakalale"), opens standalone without browser bars, navy colours, icons. Served at `/manifest.webmanifest`. |
| `public/icons/` | `icon-192/512.png` (app icon), `maskable-192/512.png` (Android crops these into its own shape), `badge-96.png` (white cart for the Android status bar). |
| `src/app/apple-icon.png`, `favicon.ico`, `opengraph-image.png` | Picked up by Next's file conventions. |
| `public/sw.js` | The service worker. Shows the offline page and handles push (see step 4). |
| `public/offline.html` | Self-contained "You're offline" page with a Try again button. |
| `src/components/pwa/ServiceWorkerRegister.tsx` | Registers `/sw.js` on every page, with `updateViaCache: "none"` so updates reach people quickly. |
| `src/app/layout.tsx` | Apple web-app metadata, theme colour `#002583`, and renders the PWA components. |

All icons come from the navy square icon in the brand kit (kept outside the repo in `pakalale-brand-kit`).

**The service worker deliberately caches almost nothing.** It only stores `offline.html` and the logo it uses. Page navigations go to the network first and fall back to the offline page. API responses and signed-in pages are never cached, because prices, stock and orders must always be fresh, and phones are sometimes shared.

If you change `sw.js` in a way that needs old caches cleared, bump `CACHE` (`pakalale-offline-v1`) at the top of the file.

## 2. Install popup

| File | What it does |
|---|---|
| `src/lib/installPrompt.ts` | Detects the install mode, the snooze, and the pages where the popup must not appear. |
| `src/store/installStore.ts` | Holds the browser's install event and opens or closes the popup. |
| `src/components/pwa/InstallPrompt.tsx` | The popup itself. |
| `src/components/pwa/InstallAppButton.tsx` | An "Install app" button for people who dismissed the popup. It's in the footer and on the customer settings page. |
| `src/components/pwa/PromptCard.tsx` | The card layout shared with the push prompt. |

**How it decides what to show** (`getInstallMode`):

| Mode | When | What the popup shows |
|---|---|---|
| `native` | Chrome or Edge on Android or desktop has fired `beforeinstallprompt` | An Install button that opens the browser's own install window |
| `ios` | iPhone or iPad Safari | The steps: Share, then Add to Home Screen |
| `in-app` | Browsers inside Facebook, WhatsApp, Instagram and similar | Ask the person to open the page in Chrome or Safari, with a Copy link button |
| `manual` | Android browsers that never offer installing, such as Firefox | Short instructions |
| `null` | Already inside the installed app, or a browser where Chrome has nothing to offer (often because it's already installed) | Nothing |

`beforeinstallprompt` can fire before React loads, so an inline script in the page head (`installCaptureScript`) catches it into `window.__installPromptEvent`.

**When it appears:**
- 5 seconds after the page loads (`SHOW_AFTER_MS`).
- Never inside the installed app, and never while the push prompt is showing.
- Never on the pages in `NO_POPUP_PATHS`: sign-in pages, checkout, admin, delivery tracking, and chat and post pages, whose message box sits where the popup would go.
- "Not now" hides it for 7 days (`SNOOZE_MS`, stored in localStorage as `pakalale-install-snoozed-until`). "I've added it", shown with the step-by-step instructions, hides it for good.

## 3. Saving each device

To send a push, the server needs the address the browser's push service gave that device (the *subscription*). One person can have several devices, so they're stored in their own table.

**Table `push_subscriptions`** (`PushSubscription` in `prisma/schema.prisma`):

| Column | Notes |
|---|---|
| `user_id` | Deleted along with the user |
| `endpoint` | Unique. The push service URL for this device. |
| `p256dh`, `auth` | The device's encryption keys |
| `user_agent` | For debugging only |
| `created_at`, `updated_at` | `updated_at` is refreshed each time the device is saved again |

**API `/api/push/subscribe`** (`src/app/api/push/subscribe/route.ts`):
- `POST` needs a session. The user always comes from the session, never from the request body. If the endpoint already exists, it moves to whoever is signed in now. Each user keeps at most 10 devices; the oldest are removed.
- `DELETE` removes a device by endpoint and needs no session. Knowing the endpoint is proof enough, and it must work after the session has ended.
- Both only accept HTTPS endpoints from known push services (`src/lib/pushSubscription.ts`): Google (FCM), Mozilla, Apple and Microsoft. No port or username in the URL. This matters because our server sends requests to whatever address is stored.

**Sign-out removes the device.** Otherwise the next person on a shared phone would get the previous person's messages. `src/store/authStore.ts` calls `disablePush()` on logout, on an expired session, and when a different user signs in.

**Browser side** (`src/lib/pushClient.ts`):

| Function | What it does |
|---|---|
| `getPushStatus(userId)` | Returns `on`, `off`, `blocked`, `needs-install` (iPhone not on the home screen) or `unsupported` |
| `enablePush(userId)` | Asks for permission, subscribes, saves the device |
| `turnOffPush(userId)` | Turns it off for this person on this device |
| `disablePush()` | Removes the device without changing the person's choice (used on sign-out) |
| `syncPush(userId)` | On sign-in, puts the device back if this person had it on |

The person's choice is remembered per user in localStorage (`pakalale-push-on:<userId>`). If the server's public key changes, the browser subscribes again automatically. Calls run one at a time in a small queue, so a sign-out and a sign-in can't overlap.

## 4. Sending push notifications

**`src/lib/push.ts`** has one function to call:

```ts
queuePush(userIds, { title, body, url, tag, urgent });
```

- It runs inside Next's `after()`, so it starts once the response has been sent. A slow or failing push service can never delay or break an order or message.
- It sends to every saved device of those users, 50 at a time.
- The title is shortened to 80 characters and the body to 180.
- The push service keeps trying for up to 3 days if the phone is off. `urgent: true` asks it to wake a sleeping phone.
- Devices the push service reports as gone (404 or 410) are deleted. Other failures are logged as `Push to <host> failed: <reason>`. The endpoint itself is never logged, because whoever has it can remove the device.
- If any VAPID variable is missing, nothing is sent and nothing fails.

**Where it's called:**

| Source | What gets a push |
|---|---|
| `createNotification` / `createBulkNotifications` in `src/lib/notifications.ts` | Every app notification except likes: orders and status changes, comments, replies, reviews, shop approval and suspension, subscriptions, customer requests. Order pushes are `urgent` and tagged `order:<orderId>`. |
| `emitChatMessage` in `src/lib/chatRealtime.ts` | New chat messages, to everyone in the chat except the sender. `urgent`, tagged `chat:<chatId>`, and opens `/shop/chat?chatId=` or `/customer/chat?chatId=` depending on the recipient's role. |

**Adding a push for a new notification.** Usually there's nothing to do: anything sent through `createNotification` gets a push, using its `title`, `message` and `actionUrl`. Two optional fields change that:

```ts
await createNotification({
  ...,
  // Shorter or safer text for the lock screen. Leave out phone numbers and addresses.
  pushMessage: "Mary placed a pickup order worth K120. Tap to confirm it.",
  // Or keep this one inside the app only.
  // pushMessage: false,
});
```

Likes never send a push: they can arrive in dozens, and people would turn everything off.

**On the device** (`public/sw.js`):
- Shows the notification with the app icon and the badge.
- A notification with the same `tag` replaces the earlier one, so ten messages in one chat show as one notification, and each order shows its latest status.
- If Pakalale is open and on screen, nothing is shown, because the person is already looking at the app and the in-app badges update live. iPhone and Safari are the exception: they require every push to be shown.
- Tapping it opens the notification's page, only if that page is on our own site. It reuses an open Pakalale window if there is one.

## 5. Asking for permission and the settings switch

Browsers only let us ask for permission once. If someone taps Block, we can't ask again. So we ask at a moment when the benefit is obvious, show our own short message first, and only then show the browser's question.

| File | What it does |
|---|---|
| `src/store/pushStore.ts` | Status, the current "moment", and the snooze |
| `src/components/pwa/PushPrompt.tsx` | The card that suggests turning push on |
| `src/components/pwa/PushSettings.tsx` | The on/off switch on both settings pages |

**Moments when the card appears** (only for signed-in customers and shop owners, and only while push is off on that device):

| Moment | Trigger | Card heading |
|---|---|---|
| `order` | After placing an order (`CheckoutPage.tsx`) | Know when your order is ready |
| `message` | After sending a chat message | Know when they reply |
| `shop` | A shop owner opens `/shop/orders` | Never miss an order |
| `app` | First time the installed app is opened | Turn on notifications |

"Not now", or not allowing in the browser's question, hides the card for 14 days (`pakalale-push-snoozed-until`). In chats the card sits at the top, so it doesn't hide the message just sent.

**The settings switch** ("Push notifications on this device") always shows what the device really does, including after a reload. When it can't be turned on, it explains why:
- **Blocked:** how to allow notifications in the browser or phone settings.
- **Needs install:** on iPhone, add Pakalale to the home screen first.
- **Unsupported:** this browser can't receive push notifications.

On sign-in, the device is saved again in case the browser changed its address. When the tab becomes visible again, the switch and card re-check the status, so a permission changed in browser settings shows up straight away.

---

## Setup

**Environment variables** (also listed in `DEPLOY.md`):

| Variable | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Browser and server | Built into the page at build time |
| `VAPID_PRIVATE_KEY` | Server only, secret | Exactly 43 characters, no quotes or spaces |
| `VAPID_SUBJECT` | Server only | A contact for the push services, e.g. `https://www.pakalale.com` or a `mailto:` address |

Create a key pair once:

```bash
npx web-push generate-vapid-keys
```

Use the **same key pair everywhere** (local, previews, production). Changing it disconnects every saved device. Browsers resubscribe on their next visit, but notifications stop until then.

On Netlify and Vercel, add all three for both Production and Deploy Previews, then redeploy. New values only apply to new deploys.

**Database:** the table comes from migration `20261211090000_push_subscriptions`. Apply it with `npx prisma migrate deploy` before deploying code that uses it.

**Supabase's public API can't reach this table.** Migration `20261211200000_lock_public_api` (PR #6) turned row level security on for every table and removed the `anon` and `authenticated` roles' access, including for tables added later. The app is unaffected, because Prisma connects as the table owner.

## Testing and troubleshooting

**A quick end-to-end test:**
1. On a phone (Android Chrome), sign in as a shop owner and turn on "Push notifications on this device" in settings.
2. Lock the phone, or switch to another app. Pakalale must not be on screen.
3. From another device, place an order at that shop as a customer.
4. The notification should arrive within a few seconds. Tapping it should open the order.
5. Sign out on the phone and place another order. Nothing should arrive.

Push needs HTTPS. On a computer, `localhost` works too.

**Is the device saved?** In Supabase, `push_subscriptions` should have a row for that user. The endpoint's host shows the push service (`fcm.googleapis.com` for Chrome).

**Server logs.** On Netlify: Logs → Functions → **Next.js Server Handler**. Pick the deploy from the branch dropdown (type the PR number for a deploy preview). Logs only show new events, so keep the page open and then place a test order.

| What you see | Cause |
|---|---|
| `Push to fcm.googleapis.com failed: Vapid private key should be 32 bytes long when decoded.` | `VAPID_PRIVATE_KEY` on the host is wrong: a missing character, quotes, a space, or the public key pasted instead. Paste it again and redeploy. |
| `Push to … failed: 403` | The private key doesn't match the public key built into the site. Use one pair everywhere and redeploy. |
| `Push notifications failed: …` | The device lookup itself failed, usually a database problem. |
| No push line at all, and the device is saved | Sending succeeded. Look at the phone. |

**The server sent it but the phone shows nothing:**
- Pakalale was open and on screen. That's on purpose (see step 4).
- Notifications are off for Chrome in Android settings, or for the site in Chrome's own settings.
- Battery saver, or Chrome set to "Restricted" battery use, can hold notifications back.
- The device was saved on a different address. A preview site and the live site are separate, so turn notifications on again on each.

**Changes to `sw.js` don't show up:** close every Pakalale tab and window, or use DevTools → Application → Service workers → Update.

## Limits we can't change

| Topic | What it means |
|---|---|
| iPhone install | Apple has no install button. The popup shows the Share, then Add to Home Screen steps. |
| iPhone push | Only on iOS 16.4 or later, and only inside the app opened from the home screen. Not tested on a real iPhone yet. |
| Android install | Chrome decides when it offers installing. Until it does, the popup shows instructions instead of a button. |
| Knowing if it's installed | We can tell when someone is inside the installed app. In a normal tab we often can't, so a few people who have it may still see the popup. |
| Blocked permission | Once someone taps Block, only they can undo it, in the browser or phone settings. |
