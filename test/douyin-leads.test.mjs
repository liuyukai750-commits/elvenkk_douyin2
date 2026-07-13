import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeComment, applyInbound, buildLeads, normalizeComments } from "../scripts/douyin-leads.mjs";

const config = {
  minimumScore: 30,
  intentKeywords: { 婚姻家事: ["离婚", "抚养权"], 劳动争议: ["工资", "仲裁"], 律师需求: ["找律师", "需要律师"] },
  inboundKeywords: ["咨询"],
  negativeKeywords: ["学习了", "律师"]
};

test("筛选法律需求并生成评论回复草稿", () => {
  const comments = normalizeComments([{ account_id: "u1", account_name: "张女士", comment: "离婚后抚养权怎么办，需要律师咨询", video_title: "婚姻问题" }]);
  const leads = buildLeads(comments, config, "您好，关于{{纠纷类型}}可以私信沟通。");
  assert.equal(leads.length, 1);
  assert.equal(leads[0].纠纷类型, "婚姻家事");
  assert.equal(leads[0].跟进状态, "待回复评论");
  assert.match(leads[0].回复草稿, /婚姻家事/);
});

test("忽略评论回复、视频作者和低意向评论", () => {
  const comments = normalizeComments([
    { account_id: "u1", comment: "离婚怎么办", is_reply: true },
    { account_id: "u2", video_author_id: "u2", comment: "离婚怎么办" },
    { account_id: "u3", comment: "学习了" }
  ]);
  assert.equal(buildLeads(comments, config, "{{纠纷类型}}").length, 0);
});

test("用户主动私信后补全姓氏和电话", () => {
  const [lead] = buildLeads(normalizeComments([{ account_id: "u1", account_name: "张女士", comment: "离婚抚养权怎么办" }]), config, "{{纠纷类型}}");
  const [updated] = applyInbound([lead], [{ account_id: "u1", text: "我姓李，电话13800138000，想咨询离婚抚养权。" }]);
  assert.equal(updated["姓/称呼"], "李先生/女士");
  assert.equal(updated.电话, "13800138000");
  assert.equal(updated.跟进状态, "信息已补全");
});

test("同行关键词降低评分", () => {
  assert.equal(analyzeComment("律师同行学习了离婚内容", config).qualified, false);
});
