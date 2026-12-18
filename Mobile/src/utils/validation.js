export const GMAIL_REGEX = /^[a-z0-9._%+-]+@gmail\.com$/;

export function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function isValidGmail(email) {
  return GMAIL_REGEX.test(normalizeEmail(email));
}
