import test from "node:test";
import assert from "node:assert/strict";
import { GMAIL_REGEX, normalizeAuthEmail, validateLogin, validateRegister } from "./auth.validator.js";

test("normalizes Gmail addresses", () => {
  assert.equal(normalizeAuthEmail("  Student@gmail.com  "), "student@gmail.com");
  assert.equal(GMAIL_REGEX.test(normalizeAuthEmail("Student@gmail.com")), true);
});

test("accepts valid Gmail login and registration addresses", () => {
  for (const email of ["student@gmail.com", "Student@gmail.com", "student123@gmail.com"]) {
    assert.equal(validateLogin({ email, password: "password123" }).isValid, true);
    assert.equal(validateRegister({ email, password: "password123", displayName: "Student" }).isValid, true);
  }
});

test("rejects non-Gmail and malformed addresses", () => {
  for (const email of [
    "student@yahoo.com",
    "student@hotmail.com",
    "student@gmail",
    "student@gmail.com.example.com",
    ""
  ]) {
    assert.equal(validateLogin({ email, password: "password123" }).isValid, false);
    assert.equal(validateRegister({ email, password: "password123", displayName: "Student" }).isValid, false);
  }
});
