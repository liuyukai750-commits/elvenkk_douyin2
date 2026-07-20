import assert from "node:assert/strict";
import { test } from "node:test";
import { nextFixedReply } from "../scripts/fixed-intake.mjs";

test("固定话术先取得同意再采集四项信息", () => {
  const initial = { consent_at: "", surname: "", phone: "", dispute_summary: "", region: "" };
  const beforeConsent = nextFixedReply(initial, "我想咨询劳动仲裁");
  assert.equal(beforeConsent.fields.status, "待用户同意");
  assert.match(beforeConsent.reply, /回复“同意”/);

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
