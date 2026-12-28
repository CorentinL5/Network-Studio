import { test } from "node:test";
import assert from "node:assert/strict";
import { isSettingsNumberValid } from "../src/components/settingsNumber.ts";

test("settings numbers reject incomplete, fractional and out-of-range values", () => {
  for (const value of ["", " ", "0", "65536", "1.5", "NaN", "Infinity", "9007199254740992"]) {
    assert.equal(isSettingsNumberValid(value, 1, 65535), false, value);
  }
  assert.equal(isSettingsNumberValid("1", 1, 65535), true);
  assert.equal(isSettingsNumberValid("65535", 1, 65535), true);
});

test("optional settings can be cleared without converting them to zero", () => {
  assert.equal(isSettingsNumberValid("", 1, 254, true), true);
  assert.equal(isSettingsNumberValid("0", 1, 254, true), false);
  assert.equal(isSettingsNumberValid("4294967295", 1, 4294967295), true);
});
