import assert from "node:assert/strict";
import { test } from "node:test";
import { assertExpectedAccount } from "../scripts/browser-guard.mjs";

test("小号昵称不匹配或开关关闭时拒绝真实发送", () => {
  assert.throws(() => assertExpectedAccount("大号", { expectedAccountName: "小号", liveSendingEnabled: true }), /账号不匹配/);
  assert.throws(() => assertExpectedAccount("小号", { expectedAccountName: "小号", liveSendingEnabled: false }), /真实发送开关未启用/);
  assert.equal(assertExpectedAccount("小号", { expectedAccountName: "小号", liveSendingEnabled: true }), true);
});
