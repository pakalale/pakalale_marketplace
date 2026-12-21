/**
 * Zambian mobile numbers. People type them every way ("0971234567",
 * "+260 97 123 4567", "97-123-4567"); we keep the 9 digits after +260.
 */

/** The digits after +260 (or the leading 0), up to 9. */
export function localDigits(input: string): string {
  const digits = input.replace(/\D/g, "");
  const local = digits.startsWith("260") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  return local.slice(0, 9);
}

/** A complete mobile number: 9 digits starting 95–97 or 75–77. */
export function isMobileNumber(input: string): boolean {
  return /^[79][5-7]\d{7}$/.test(localDigits(input));
}

/** "+260971234567", the form orders store. Null when it isn't a complete mobile number. */
export function toE164(input: string): string | null {
  return isMobileNumber(input) ? `+260${localDigits(input)}` : null;
}

/** "97 123 4567" while typing or for display. */
export function groupLocal(input: string): string {
  const d = localDigits(input);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 9)].filter(Boolean).join(" ");
}
