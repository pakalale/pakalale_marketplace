/**
 * A rough guide shown while typing a new password. Length counts most: a
 * short sentence beats a short jumble.
 */
export function passwordStrength(password: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (password.length < 8) return { score: 0, label: password ? "Too short" : "" };
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((r) => r.test(password)).length;
  if (password.length >= 14 || (password.length >= 10 && kinds >= 3)) return { score: 3, label: "Strong" };
  if (password.length >= 10 || kinds >= 3) return { score: 2, label: "Okay" };
  return { score: 1, label: "Weak" };
}
