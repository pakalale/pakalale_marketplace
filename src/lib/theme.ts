/** The colours actually on screen. */
export type Theme = "light" | "dark";

/** What the person chose in Appearance. "system" follows the phone. */
export type ThemePreference = Theme | "system";

/** localStorage key used by the inline script and ThemeProvider. */
export const THEME_STORAGE_KEY = "pakalale-theme";

/** Following the phone's setting is the default, as the design asks. */
export const DEFAULT_THEME_PREFERENCE: ThemePreference = "system";

/** What the server renders before the browser knows the phone's setting. */
export const DEFAULT_THEME: Theme = "light";

export const THEME_PREFERENCES: ThemePreference[] = ["light", "dark", "system"];

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

/**
 * Runs before first paint (inlined in <head>) so the right theme is applied
 * without a flash of the wrong colours. Mirrors ThemeProvider's applyTheme:
 * data-theme on <html> is what the tokens read.
 */
export const themeInitScript = `
(function () {
  try {
    var pref = localStorage.getItem("${THEME_STORAGE_KEY}");
    if (pref !== "light" && pref !== "dark") pref = "system";
    var theme = pref === "system"
      ? (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : pref;
    var root = document.documentElement;
    root.setAttribute("data-theme", theme);
    root.style.colorScheme = theme;
  } catch (e) {}
})();
`;
