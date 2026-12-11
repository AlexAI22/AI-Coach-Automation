/**
 * Login credentials for the staging account (Insight SSO via Microsoft Entra ID).
 *
 * Nothing secret lives in the repo — the password is read at runtime from
 * environment variables. Two naming schemes are accepted:
 *
 *   Preferred (matches the AI Coach CLI command shape):
 *     AICoach_MICROSOFT_EMAIL / AICoach_MICROSOFT_PASSWORD
 *   Legacy fallback (kept so existing scripts/CI keep working):
 *     EMAIL / PASSWORD
 *
 * The email defaults to DEFAULT_SSO_EMAIL. The password is OPTIONAL: without it
 * the account's passwordless route (Windows Hello / passkey) is used, which
 * needs someone at the machine, so CI must set it.
 *
 * Example (PowerShell):
 *   $env:Browser="Chrome"; $env:Headless="false"; `
 *   $env:AICoach_MICROSOFT_PASSWORD="<secret>"; `
 *   npm run test:login
 */
export const DEFAULT_SSO_EMAIL = 'alexandru.strangov@insight.com';

export function getEmail(): string {
  // Emails never contain surrounding whitespace, so trim fully — CI secrets are
  // frequently stored with a trailing newline, which would otherwise be typed
  // into the login field and rejected. `||` so an empty variable counts as unset.
  const raw = process.env.AICoach_MICROSOFT_EMAIL || process.env.EMAIL;
  return raw?.trim() || DEFAULT_SSO_EMAIL;
}

export function getPassword(): string | undefined {
  // Strip only trailing CR/LF (the artifact of a secret stored with a trailing
  // newline) so a real password's leading/internal characters are preserved.
  const raw = process.env.AICoach_MICROSOFT_PASSWORD || process.env.PASSWORD;
  return raw?.replace(/[\r\n]+$/, '') || undefined;
}

/**
 * True when a login can be attempted. Only the email is required now — the
 * password is optional (see above) — so with the default account this is
 * always true; it stays so specs can keep guarding on it.
 */
export function hasCredentials(): boolean {
  return !!getEmail();
}
