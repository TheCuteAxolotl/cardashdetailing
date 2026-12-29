import { test } from "node:test";
import assert from "node:assert/strict";
import { keyReturnRequired } from "../src/lib/key-return-policy";

test("completion is blocked without an explicit key return acknowledgement", () => {
  for (const value of [undefined, null, false, 1, "true", {}, []]) assert.equal(keyReturnRequired(true, value), true);
  assert.equal(keyReturnRequired(true, true), false);
});

test("unrelated updates do not require key confirmation", () => {
  assert.equal(keyReturnRequired(false, undefined), false);
});
