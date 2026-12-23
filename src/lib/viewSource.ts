/**
 * Where a buyer came from when they open a product, for the shop's "Where
 * buyers found you". The app frame notes every page as it changes; the
 * product page asks for the page before it. Module state, so it survives
 * client navigation between route groups but not a full reload (a reload or
 * an outside link counts as "direct").
 */
let current: string | null = null;
let previous: string | null = null;

export function notePage(path: string) {
  if (path === current) return;
  previous = current;
  current = path;
}

export type ViewSource = "feed" | "search" | "shop_page" | "direct";

export function cameFrom(here: string): ViewSource {
  // Effects run child first, so the product page may ask before the frame
  // has noted it: then `current` is still the page before.
  const before = current && current !== here ? current : previous;
  if (!before) return "direct";
  if (before === "/" || before === "/customer" || before === "/shop" || /^\/(feed|post)(\/|$)/.test(before)) return "feed";
  if (/^\/(search|c|markets|shops|promotions)(\/|$)/.test(before) || before === "/customer/search") return "search";
  if (/^\/s\//.test(before)) return "shop_page";
  return "direct";
}
