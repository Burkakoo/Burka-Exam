import test from "node:test";
import assert from "node:assert/strict";
import { isAppUpdateRequired } from "./appUpdate.js";

test("requires update when installed build is below configured minimum", () => {
  assert.equal(isAppUpdateRequired("37", 38), true);
});

test("does not require update when build meets or exceeds the minimum", () => {
  assert.equal(isAppUpdateRequired(38, 38), false);
  assert.equal(isAppUpdateRequired(39, 38), false);
});

test("ignores invalid version values instead of blocking the app", () => {
  assert.equal(isAppUpdateRequired(undefined, 38), false);
  assert.equal(isAppUpdateRequired(null, 38), false);
  assert.equal(isAppUpdateRequired("", 38), false);
  assert.equal(isAppUpdateRequired(37, -1), false);
  assert.equal(isAppUpdateRequired(37, 38.5), false);
});
