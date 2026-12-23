import { test } from "node:test";
import assert from "node:assert/strict";
import { assessInboundReply } from "../src/lib/notify/reply-policy";
const row = (body: string, day = 1) => ({ body, externalSid: "SM" + "a".repeat(32), createdAt: new Date(Date.UTC(2025, 0, day)) });
test("older stored customer messages permit related manual replies", () => {
  const inbound = row("Hi, how much for a detail?");
  assert.equal(assessInboundReply([inbound]).evidence, inbound);
});
test("control keywords and deleted messages are not permission", () => {
  assert.equal(assessInboundReply([row("HELP"), row("START"), row("[Message deleted by owner]")]).evidence, null);
});
test("ordinary messages cannot override a stored STOP or wrong-number request", () => {
  for (const body of ["STOP", "STOPALL", "unsubscribe", "Please stop texting me", "Wrong number"]) {
    assert.equal(assessInboundReply([row("Hello", 2), row(body)]).blocked, true);
  }
});
test("newer documented opt-in can supersede old STOP", () => {
  assert.equal(assessInboundReply([row("STOP")], new Date(Date.UTC(2025, 0, 2))).blocked, false);
});
test("a newer historical STOP blocks an earlier opt-in", () => {
  assert.equal(assessInboundReply([row("STOP", 3)], new Date(Date.UTC(2025, 0, 2))).blocked, true);
});
