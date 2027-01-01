/**
 * Help articles. Every line describes what the app does today; nothing here
 * promises a reply time, a fee rule or a policy Pakalale hasn't decided. They
 * are drafts for Pakalale to review (docs/redesign/PROGRESS.md, 7b).
 */

export type HelpCategory = "orders" | "paying" | "account" | "selling" | "safety" | "returns";

export const HELP_CATEGORIES: { key: HelpCategory; label: string }[] = [
  { key: "orders", label: "Orders and pickup" },
  { key: "paying", label: "Paying" },
  { key: "account", label: "Your account" },
  { key: "selling", label: "Selling" },
  { key: "safety", label: "Safety" },
  { key: "returns", label: "Returns" },
];

export interface HelpArticle {
  slug: string;
  category: HelpCategory;
  title: string;
  intro: string;
  /** Numbered steps: a bold lead, then the rest of the sentence. */
  steps?: { lead: string; text: string; href?: string }[];
  /** Plain paragraphs, when steps don't fit. */
  body?: string[];
  note?: string;
  related: string[];
  /** Words people might search with that aren't in the title. */
  keywords?: string;
}

export const HELP_ARTICLES: HelpArticle[] = [
  {
    slug: "shop-closed",
    category: "orders",
    title: "What if the shop is closed when I arrive?",
    intro: "Shops sometimes close early or step away. Your order is still there, and you haven't paid anything.",
    steps: [
      { lead: "Message the shop", text: "from your order page. The chat stays with the order." },
      { lead: "Check the opening hours", text: "on the shop's page. Holidays and special days show there too." },
      { lead: "Still stuck?", text: "Choose Report a problem on your order and pick \"The shop was closed\". We read every report." },
      { lead: "Don't want it any more?", text: "Cancel the order. You can cancel any time before you collect, and it costs nothing." },
    ],
    note: "Reporting a shop that's often closed helps other buyers.",
    related: ["cancel-order", "pickup-code"],
    keywords: "stall shut closed not there",
  },
  {
    slug: "cancel-order",
    category: "orders",
    title: "How do I cancel an order?",
    intro: "You can cancel any time before you collect. You haven't paid, so there's nothing to refund.",
    steps: [
      { lead: "Open the order", text: "from Orders.", href: "/customer/orders" },
      { lead: "Tap Cancel order", text: "and say why, if you like. The shop is told straight away." },
      { lead: "That's it.", text: "The items go back into the shop's stock." },
    ],
    note: "A shop has 1 hour to confirm a new order. If it's closed when you order, the hour starts when it opens. If it doesn't confirm, the order cancels itself and we tell you.",
    related: ["shop-closed", "how-to-pay"],
    keywords: "cancel stop remove order",
  },
  {
    slug: "pickup-code",
    category: "orders",
    title: "Where do I find my pickup code?",
    intro: "You get your 4-digit pickup code when you're at the shop to collect.",
    steps: [
      { lead: "Open the order", text: "when you get to the shop, and tap I'm at the shop. Your code shows at once.", href: "/customer/orders" },
      { lead: "Show it at the stall.", text: "The shop types it in to hand the order over." },
      { lead: "No code yet?", text: "The shop hasn't marked the order ready. You'll get a notification when it does. If you lost the code, tap New code on the order's page." },
    ],
    note: "Only share the code with the shop, or with the person collecting for you.",
    related: ["someone-else-collects", "shop-closed"],
    keywords: "code number collect handover",
  },
  {
    slug: "someone-else-collects",
    category: "orders",
    title: "Can someone else collect for me?",
    intro: "Yes. At checkout, put their name and phone number in Your name and Phone number: the shop uses them to know who's collecting.",
    steps: [
      { lead: "Send them the pickup code", text: "when they get to the stall: open the order, tap I'm at the shop and share the code that shows." },
      { lead: "They pay the shop", text: "when they collect, in cash or mobile money, as you would." },
    ],
    related: ["pickup-code", "how-to-pay"],
    keywords: "friend family collect for me",
  },
  {
    slug: "how-to-pay",
    category: "paying",
    title: "How do I pay?",
    intro: "You pay the shop when you collect. Nothing is paid when you order.",
    steps: [
      { lead: "Check the item first", text: "at the stall." },
      { lead: "Pay in cash or mobile money", text: "to the shop's own number. Each shop shows how it takes payment on its products." },
    ],
    note: "Pakalale doesn't hold or take any money. Payments go straight to the shop.",
    related: ["never-pay-first", "item-not-right"],
    keywords: "money cash airtel mtn zamtel momo",
  },
  {
    slug: "never-pay-first",
    category: "safety",
    title: "A shop asked me to pay before I collect",
    intro: "Shops on Pakalale don't ask for payment before you collect. Don't send money first.",
    steps: [
      { lead: "Don't pay.", text: "Keep the order; you can still collect and pay at the stall." },
      { lead: "Report it", text: "from the order (Report a problem) so we can look at the shop." },
    ],
    related: ["how-to-pay", "blue-tick"],
    keywords: "scam fraud deposit send money first",
  },
  {
    slug: "blue-tick",
    category: "safety",
    title: "What does the blue tick mean?",
    intro: "A blue tick next to a shop's name means it has been verified.",
    body: ["The shop sent us photos of the owner's NRC, the shop front with its sign, and the owner inside the shop, and the Pakalale team checked them. Buyers never see those photos."],
    related: ["never-pay-first", "verify-shop"],
    keywords: "verified badge check trusted",
  },
  {
    slug: "item-not-right",
    category: "returns",
    title: "The item isn't what I ordered",
    intro: "You pay when you collect, so check the item at the stall first.",
    steps: [
      { lead: "Not right? Don't pay", text: "and tell the shop. They can swap it or cancel the order." },
      { lead: "Can't sort it out?", text: "Choose Report a problem on your order and pick what went wrong. You can add photos." },
    ],
    note: "Returns after you've paid follow each shop's own rules. Pakalale's returns policy is on the way.",
    related: ["how-to-pay", "cancel-order"],
    keywords: "wrong broken refund return exchange",
  },
  {
    slug: "reset-password",
    category: "account",
    title: "I forgot my password",
    intro: "You can set a new one with a link we email you.",
    steps: [
      { lead: "Tap Forgot password?", text: "on the sign-in page and enter your email.", href: "/forgot-password" },
      { lead: "Open the link", text: "in the email. It works for 1 hour and only once." },
      { lead: "Set a new password.", text: "You're signed in, and signed out on your other devices." },
    ],
    note: "Signed up with Google? Use Continue with Google; you don't need a password.",
    related: ["notifications"],
    keywords: "password login sign in forgot reset",
  },
  {
    slug: "notifications",
    category: "account",
    title: "Choose which notifications you get",
    intro: "In Settings, Notifications, turn push on for this phone, then choose which kinds you want.",
    steps: [
      { lead: "Order updates, messages, price drops and back in stock", text: "can each be switched off.", href: "/customer/settings/notifications" },
      { lead: "Everything still shows", text: "in Notifications inside the app." },
    ],
    related: ["reset-password"],
    keywords: "push alerts notifications turn off",
  },
  {
    slug: "delete-account",
    category: "account",
    title: "Delete my account",
    intro: "You can delete a buyer account yourself. You have 30 days to change your mind.",
    steps: [
      { lead: "Collect or cancel", text: "any order that is still open.", href: "/customer/orders" },
      { lead: "Open Settings, Privacy and security,", text: "then Delete my account.", href: "/customer/settings/privacy/delete" },
      { lead: "Enter your password.", text: "Your account closes now and is deleted after 30 days." },
    ],
    note: "To keep it, sign in within the 30 days and tap Keep my account. To close a shop, message us.",
    related: ["reset-password"],
    keywords: "delete remove close account data privacy",
  },
  {
    slug: "open-a-shop",
    category: "selling",
    title: "How do I open a shop?",
    intro: "Sign up as a seller, then add your shop in three steps.",
    steps: [
      { lead: "Your shop:", text: "name, what you sell and a logo if you have one." },
      { lead: "Location:", text: "your market, stall number and a pin on the map." },
      { lead: "Payments:", text: "cash, and the mobile money numbers buyers pay to." },
    ],
    note: "Opening a shop and getting orders is free while Pakalale is new. If that changes, shops are told at least 30 days before.",
    related: ["verify-shop", "reply-in-time"],
    keywords: "sell open shop start seller",
  },
  {
    slug: "verify-shop",
    category: "selling",
    title: "How do I get the blue tick?",
    intro: "Send four photos from Verify your shop, and the Pakalale team checks them.",
    steps: [
      { lead: "Your NRC,", text: "front and back." },
      { lead: "Your shop front", text: "with its sign, and you inside the shop." },
      { lead: "Send for checking.", text: "We send you a notification when we've checked." },
    ],
    note: "Only you and the Pakalale team can open these photos.",
    related: ["blue-tick", "open-a-shop"],
    keywords: "verify nrc documents tick badge",
  },
  {
    slug: "reply-in-time",
    category: "selling",
    title: "How long do I have to confirm an order?",
    intro: "1 hour. If you're closed when the order comes in, the hour starts when you open. If you don't confirm or decline in time, the order cancels itself and the buyer is told.",
    steps: [
      { lead: "Turn on notifications", text: "so new orders reach your phone." },
      { lead: "Can't fill it?", text: "Decline it with a reason, so the buyer can order elsewhere." },
    ],
    related: ["open-a-shop"],
    keywords: "confirm accept decline order hour",
  },
];

export function articleBySlug(slug: string) {
  return HELP_ARTICLES.find((a) => a.slug === slug) ?? null;
}

export const POPULAR = ["shop-closed", "cancel-order", "pickup-code", "someone-else-collects"];
