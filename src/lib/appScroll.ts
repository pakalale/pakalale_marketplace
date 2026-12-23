/**
 * Below 1024px the page body never scrolls: everything scrolls inside one area in
 * the root layout (components/app/AppScroll). That keeps the phone's address bar
 * still, so the top bar and the bottom menu never move. From 1024px the document
 * scrolls as usual. Use these instead of window.scrollY and window.scrollTo.
 */
export const APP_SCROLL_ID = "app-scroll";

/** The scrolling area, or null when the document itself scrolls. Also the right IntersectionObserver root. */
export function appScroller(): HTMLElement | null {
  const el = document.getElementById(APP_SCROLL_ID);
  return el && getComputedStyle(el).overflowY !== "visible" ? el : null;
}

export function pageScrollTop() {
  return appScroller()?.scrollTop ?? window.scrollY;
}

export function scrollPageTo(top: number) {
  const el = appScroller();
  if (el) el.scrollTop = top;
  else window.scrollTo({ top });
}

/**
 * Pages someone types into. They open at the top, and pulling down doesn't
 * refresh them, because that would throw away what was typed.
 */
export function isFormPage(pathname: string) {
  return /^\/(login|signup|forgot-password|reset-password|contact|customer\/checkout|customer\/settings\/.+|customer\/orders\/[^/]+\/report|shop\/open|shop\/verify|shop\/products\/.+|shop\/settings\/.+)$/.test(pathname);
}
