import assert from "node:assert/strict";
import { test } from "node:test";
import { nextFixedReply } from "../scripts/fixed-intake.mjs";

test("固定话术先取得同意再采集四项信息", () => {
  const initial = { consent_at: "", surname: "", phone: "", dispute_summary: "", region: "" };
  const beforeConsent = nextFixedReply(initial, "我想咨询劳动仲裁");
  assert.equal(beforeConsent.fields.status, "待用户同意");
  assert.match(beforeConsent.reply, /回复“同意”/);
  const declined = nextFixedReply(initial, "我不同意采集这些信息");
  assert.equal(declined.fields.status, "待用户同意");
  assert.equal(declined.fields.consent_at, undefined);

  const consented = nextFixedReply(initial, "同意", "2026-07-20T00:00:00.000Z");
  assert.equal(consented.fields.status, "采集中");
  const collectingLead = { ...initial, ...consented.fields };
  const basics = nextFixedReply(collectingLead, "我姓李，在广东深圳市，公司拖欠工资，准备劳动仲裁");
  assert.equal(basics.fields.status, "待联系电话");
  assert.equal(basics.fields.surname, "李");
  assert.match(basics.fields.region, /广东/);

  const phoneLead = { ...collectingLead, ...basics.fields };
  const complete = nextFixedReply(phoneLead, "我的电话是13800138000");
  assert.equal(complete.fields.status, "已完成");
  assert.equal(complete.fields.phone, "13800138000");
});

test("固定话术规范化常见手机号格式且不误提身份证号", () => {
  const lead = {
    consent_at: "2026-07-20T00:00:00.000Z", surname: "李", region: "广东深圳市",
    dispute_summary: "劳动仲裁", phone: ""
  };
  assert.equal(nextFixedReply(lead, "手机 +86 138-0000-0000").fields.phone, "13800000000");
  assert.equal(nextFixedReply(lead, "电话 139 0000 0000").fields.phone, "13900000000");
  assert.equal(nextFixedReply(lead, "身份证号440101199001011234").fields.phone, undefined);
});
