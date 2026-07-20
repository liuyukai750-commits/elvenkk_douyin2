import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeComment, analyzePostTitle, applyInbound, buildLeads, normalizeComments } from "../scripts/douyin-leads.mjs";

const config = {
  minimumScore: 50,
  postKeywords: ["法律", "婚姻", "劳动争议"],
  intentKeywords: { 婚姻家事: ["离婚", "抚养权"], 劳动争议: ["工资", "仲裁"], 律师需求: ["找律师", "需要律师"] },
  inboundKeywords: ["咨询"],
  demandKeywords: ["咨询", "怎么办", "怎么处理"],
  selfContextKeywords: ["我", "公司"],
  negativeKeywords: ["学习了", "律师同行", "章节要点", "内容由AI生成", "全部评论"]
};

test("筛选法律需求并生成评论回复草稿", () => {
  const comments = normalizeComments([{ account_id: "u1", account_name: "张女士", comment: "离婚后抚养权怎么办，需要律师咨询", video_title: "婚姻法律问题" }]);
  const leads = buildLeads(comments, config, "您好，关于{{纠纷类型}}可以添加交流。");
  assert.equal(leads.length, 1);
  assert.equal(leads[0].纠纷类型, "婚姻家事");
  assert.equal(leads[0].跟进状态, "待回复评论");
  assert.match(leads[0].回复草稿, /婚姻家事/);
  assert.match(leads[0].回复草稿, /添加交流/);
  assert.doesNotMatch(leads[0].回复草稿, /私信/);
});

test("忽略评论回复、视频作者和低意向评论", () => {
  const comments = normalizeComments([
    { account_id: "u1", comment: "离婚怎么办", is_reply: true },
    { account_id: "u2", video_author_id: "u2", comment: "离婚怎么办" },
    { account_id: "u3", comment: "学习了", video_title: "婚姻法律问题" }
  ]);
  assert.equal(buildLeads(comments, config, "{{纠纷类型}}").length, 0);
});

test("用户主动私信后补全姓氏和电话", () => {
  const [lead] = buildLeads(normalizeComments([{ account_id: "u1", account_name: "张女士", comment: "离婚抚养权怎么办", video_title: "婚姻法律问题" }]), config, "{{纠纷类型}}");
  const [updated] = applyInbound([lead], [{ account_id: "u1", text: "我姓李，电话13800138000，想咨询离婚抚养权。" }]);
  assert.equal(updated.姓氏, "李");
  assert.equal(updated.电话号码, "13800138000");
  assert.match(updated.纠纷大致内容, /离婚抚养权/);
  assert.equal(updated.跟进状态, "信息已补全");
});

test("同行关键词降低评分", () => {
  assert.equal(analyzeComment("律师同行学习了离婚内容", config).qualified, false);
});

test("播放器和 AI 摘要文本不能进入线索", () => {
  assert.equal(analyzeComment("章节要点 离婚怎么办 内容由AI生成 全部评论", config).qualified, false);
});

test("先按帖子标题预筛，再判断评论强意向", () => {
  assert.equal(analyzePostTitle("婚姻法律问题", config).relevant, true);
  assert.equal(analyzePostTitle("今天吃什么", config).relevant, false);
  const comments = normalizeComments([
    { profile_url: "https://www.douyin.com/user/MS4w.test", account_name: "甲", comment: "离婚怎么办", video_title: "今天吃什么" },
    { profile_url: "https://www.douyin.com/user/MS4w.test2", account_name: "乙", comment: "离婚", video_title: "婚姻法律问题" },
    { profile_url: "https://www.douyin.com/user/MS4w.test3", account_name: "丙", comment: "我离婚后抚养权怎么办", video_title: "婚姻法律问题" }
  ]);
  const leads = buildLeads(comments, config, "{{纠纷类型}}");
  assert.equal(leads.length, 1);
  assert.equal(leads[0].账号ID, "MS4w.test3");
  assert.equal(leads[0].姓氏, "");
  assert.equal(leads[0].电话号码, "");
});

test("识别评论区常见的自然需求问法", () => {
  const broadenedConfig = {
    ...config,
    demandKeywords: [...config.demandKeywords, "能要到", "可以申请"]
  };
  const comments = normalizeComments([
    { account_id: "u4", comment: "我的孩子抚养权能要到吗", video_title: "婚姻法律问题" },
    { account_id: "u5", comment: "公司欠工资，劳动仲裁可以申请吗", video_title: "劳动争议法律问题" }
  ]);
  const leads = buildLeads(comments, broadenedConfig, "{{纠纷类型}}");
  assert.deepEqual(leads.map(lead => lead.账号ID).sort(), ["u4", "u5"]);
});
