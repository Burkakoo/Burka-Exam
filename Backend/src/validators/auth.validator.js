export const GMAIL_REGEX = /^[a-z0-9._%+-]+@gmail\.com$/;
export function normalizeAuthEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function validateRegister(body) {
  const errors = [];
  const { email, password, displayName } = body || {};

  if (!GMAIL_REGEX.test(normalizeAuthEmail(email))) {
    errors.push("Only @gmail.com email addresses are allowed.");
  }

  if (!password || String(password).length < 8) {
    errors.push("Password must be at least 8 characters long.");
  }

  if (!displayName || String(displayName).trim().length < 2) {
    errors.push("Display name must be at least 2 characters long.");
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

export function validateLogin(body) {
  const errors = [];
  const { email, password } = body || {};

  if (!GMAIL_REGEX.test(normalizeAuthEmail(email))) {
    errors.push("Only @gmail.com email addresses are allowed.");
  }

  if (!password) {
    errors.push("Password is required.");
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}
