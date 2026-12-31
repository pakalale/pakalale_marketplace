import { prisma } from "@/lib/prisma";

/**
 * Returns, Terms and Privacy. Only what the app does today is written here;
 * every rule Pakalale hasn't decided is left as `missing`, which the page
 * marks clearly (correction 8). Once the admin content editor (Phase 8)
 * publishes a version in content_pages, that version is shown instead.
 */

export type LegalSlug = "returns" | "terms" | "privacy";

export interface LegalSection {
  title: string;
  text?: string[];
  /** What Pakalale still has to write for this section. */
  missing?: string;
}

export interface LegalPage {
  slug: LegalSlug;
  title: string;
  navLabel: string;
  summary: string[];
  sections: LegalSection[];
}

export const LEGAL_PAGES: LegalPage[] = [
  {
    slug: "returns",
    title: "Returns and refunds",
    navLabel: "Returns and refunds",
    summary: ["You check the item before you pay.", "Not right at pickup? Don't pay, and report it."],
    sections: [
      { title: "Who this is for", text: ["This covers anything you order on Pakalale and collect from a shop. Each shop sells to you directly. Pakalale connects you and helps when something goes wrong."] },
      { title: "Check before you pay", text: ["You pay when you collect, so you can look at the item first. Check the size, colour and that it works. If it's not what you ordered, you don't have to pay or take it."] },
      { title: "If something is wrong at pickup", text: ["Tell the shop, and choose Report a problem on your order. The shop can fix it, swap it or cancel the order. Nothing is charged for a cancelled order, because nothing was paid."] },
      { title: "After you've paid", missing: "The rule for returns after payment: how many days, and which items." },
      { title: "Services", missing: "How cancelling a booked service works, and what happens if the shop cancels." },
      { title: "If you and the shop disagree", text: ["Tell us with Report a problem on the order. The Pakalale team looks at the order, the chat and any photos you added."], missing: "What Pakalale can decide, and how soon it replies." },
    ],
  },
  {
    slug: "terms",
    title: "Terms of use",
    navLabel: "Terms of use",
    summary: ["Pakalale connects buyers with shops at their markets.", "Shops sell to you directly; you pay them when you collect."],
    sections: [
      { title: "What Pakalale is", text: ["Pakalale is a place to find what shops at your markets have, order it, and collect it. Pakalale doesn't sell the items and doesn't hold or take any money: buyers pay shops directly, in cash or mobile money, when they collect."] },
      { title: "Your account", missing: "Who can have an account, keeping it safe, and what happens if it's misused." },
      { title: "Ordering and collecting", text: ["A shop has 1 hour to confirm a new order, counted from when it opens if it was closed, or the order cancels itself. You can cancel an order any time before you collect."], missing: "What buyers agree to when they place an order." },
      { title: "Selling on Pakalale", text: ["Opening a shop and getting orders is free while Pakalale is new. If that changes, shops are told at least 30 days before."], missing: "What shops agree to: honest prices and photos, keeping items aside, the rules for shops." },
      { title: "What's not allowed", missing: "Items and behaviour that aren't allowed, and what Pakalale does about them." },
      { title: "Ending an account", missing: "When Pakalale can suspend or close an account, and how people close their own." },
      { title: "Changes to these terms", missing: "How Pakalale tells people about changes." },
    ],
  },
  {
    slug: "privacy",
    title: "Privacy notice",
    navLabel: "Privacy notice",
    summary: ["We keep what you need to buy and sell, and nothing more.", "Your phone number and email are never shown on your profile."],
    sections: [
      {
        title: "What we keep",
        text: [
          "Your account: your name, email, password (stored scrambled, never readable), and your phone number and photo if you add them.",
          "What you do on Pakalale: your orders, messages, posts, reviews and saved items.",
          "For shops: the shop's details, products, sales, and the verification photos (NRC, shop front, owner in the shop), which only the owner and the Pakalale team can open.",
          "Location: the market you choose and a shop's map pin. Your phone's location only when you choose to use it: Use my location, or sending your location in a chat.",
        ],
      },
      { title: "Who sees what", text: ["Shops and other buyers see your name, photo, About, the reviews you wrote and your posts, and your nearest market only if you allow it. A shop sees the name and phone number you give at checkout while that order is open."] },
      { title: "Your choices", text: ["In Settings you can change your profile, choose which notifications you get, sign out everywhere else, download a copy of your data, and delete your account."] },
      { title: "Who we share it with", missing: "The services Pakalale uses to run the app, and anyone else data is shared with." },
      { title: "How long we keep it", missing: "How long each kind of data is kept, including verification photos." },
      {
        title: "Deleting your account",
        text: [
          "Buyers can delete their account in Settings, Privacy and security. Orders that are still open have to be collected or cancelled first. The account closes at once and is deleted after 30 days. Sign in before then to keep it.",
          "We delete your name, email, phone number, photo and password, your posts, and your saved items, searches and follows. If you have a report we are still working on, we finish it first.",
          "Your reviews, comments and messages stay, shown as \"Deleted user\", with whatever you wrote in them. Shops keep what was ordered and paid, without your name, phone number or notes.",
          "To close a shop account, message us on the Contact page.",
        ],
      },
      { title: "Contact", missing: "Who to contact about your data." },
    ],
  },
];

export function legalPage(slug: string) {
  return LEGAL_PAGES.find((p) => p.slug === slug) ?? null;
}

/** A published version from the content editor, when there is one. */
export async function publishedLegal(slug: LegalSlug) {
  try {
    const page = await prisma.contentPage.findUnique({
      where: { slug: `legal/${slug}` },
      select: { title: true, liveVersion: true, versions: { where: { publishedAt: { not: null } }, orderBy: { version: "desc" }, take: 1, select: { version: true, summary: true, body: true, publishedAt: true } } },
    });
    const live = page?.versions[0];
    if (!page || !live) return null;
    return { title: page.title, version: live.version, summary: live.summary, body: live.body, publishedAt: live.publishedAt!.toISOString() };
  } catch {
    return null;
  }
}
