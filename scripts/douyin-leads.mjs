#!/usr/bin/env node

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createXlsxBuffer } from "./xlsx.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HEADERS = ["账号名", "姓/称呼", "电话", "纠纷类型", "问题摘要", "评论内容", "来源视频", "回复草稿", "跟进状态"];
const WIDTHS = [20, 14, 16, 16, 38, 50, 34, 50, 16];

export async function main(argv = process.argv.slice(2)) {
  const [command = "help", ...rest] = argv;
  const args = parseArgs(rest);
  if (command === "help" || args.help) return printHelp();
  if (command === "sample") return runFromFile({ input: path.join(ROOT, "examples", "sample-comments.json"), ...args });
  if (command === "from-file") return runFromFile(args);
  if (command === "reply-queue") return runReplyQueue(args);
  if (command === "inbound") return runInbound(args);
  throw new Error(`未知命令：${command}`);
}

function parseArgs(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[index + 1];
    values[key] = !next || next.startsWith("--") ? true : next;
    if (values[key] !== true) index += 1;
  }
  return values;
}

async function runFromFile(args) {
  if (!args.input) throw new Error("缺少 --input <comments.json>");
  const [raw, config, template] = await Promise.all([
    readJson(args.input),
    readJson(args.config ?? path.join(ROOT, "config", "legal-keywords.json")),
    readFile(args.template ?? path.join(ROOT, "config", "reply-template.txt"), "utf8")
  ]);
  const comments = normalizeComments(raw);
  const leads = buildLeads(comments, config, template);
  const outputDir = await prepareOutput(args["output-dir"]);
  await writeLeadFiles(outputDir, leads);
  console.log(JSON.stringify({ output_dir: outputDir, comments: comments.length, qualified_leads: leads.length }, null, 2));
}

async function runReplyQueue(args) {
  const outputDir = path.resolve(args["output-dir"] ?? datedOutputDir());
  const leads = await readJson(args.leads ?? path.join(outputDir, "法律线索.json"));
  const queue = leads.filter(lead => lead.跟进状态 === "待回复评论").map((lead, index) => ({
    队列ID: `reply_${String(index + 1).padStart(4, "0")}`,
    账号名: lead.账号名,
    评论内容: lead.评论内容,
    回复草稿: lead.回复草稿,
    来源视频: lead.来源视频,
    状态: "待人工发布"
  }));
  await mkdir(outputDir, { recursive: true });
  await writeFile(path.join(outputDir, "评论回复队列.json"), JSON.stringify(queue, null, 2), "utf8");
  await writeFile(path.join(outputDir, "评论回复队列.csv"), toCsv(Object.keys(queue[0] ?? { 队列ID: "", 账号名: "", 评论内容: "", 回复草稿: "", 来源视频: "", 状态: "" }), queue.map(Object.values)), "utf8");
  console.log(JSON.stringify({ output_dir: outputDir, reply_queue: queue.length }, null, 2));
}

async function runInbound(args) {
  if (!args.input) throw new Error("缺少 --input <inbound.json>");
  const outputDir = path.resolve(args["output-dir"] ?? datedOutputDir());
  const [leads, messages] = await Promise.all([readJson(args.leads ?? path.join(outputDir, "法律线索.json")), readJson(args.input)]);
  const updated = applyInbound(leads, messages);
  await writeLeadFiles(outputDir, updated);
  console.log(JSON.stringify({ output_dir: outputDir, inbound_messages: Array.isArray(messages) ? messages.length : 0, completed: updated.filter(lead => lead.跟进状态 === "信息已补全").length }, null, 2));
}

export function normalizeComments(raw) {
  const source = Array.isArray(raw) ? raw : raw.comments ?? raw.data?.comments ?? raw.data?.items ?? raw.items ?? [];
  return source.map((item, index) => ({
    commentId: String(item.comment_id ?? item.commentId ?? item.id ?? `row_${index + 1}`),
    accountId: String(item.account_id ?? item.accountId ?? item.user_id ?? item.userId ?? item.user?.id ?? "").trim(),
    accountName: String(item.account_name ?? item.accountName ?? item.nickname ?? item.user?.nickname ?? item.user?.name ?? "").trim(),
    profileUrl: String(item.profile_url ?? item.profileUrl ?? item.user?.profile_url ?? "").trim(),
    comment: cleanText(item.comment ?? item.content ?? item.text ?? ""),
    videoTitle: String(item.video_title ?? item.videoTitle ?? item.note_title ?? item.title ?? "").trim(),
    videoUrl: String(item.video_url ?? item.videoUrl ?? item.note_url ?? item.url ?? "").trim(),
    isReply: Boolean(item.is_reply ?? item.isReply ?? item.parent_comment_id ?? item.parentCommentId),
    isVideoAuthor: Boolean(item.is_video_author ?? item.isVideoAuthor ?? ((item.video_author_id ?? item.note_author_id) && String(item.video_author_id ?? item.note_author_id) === String(item.account_id ?? item.accountId ?? item.user_id ?? item.userId)))
  })).filter(item => item.comment);
}

export function analyzeComment(text, config) {
  const hits = [];
  let score = 0;
  for (const [type, keywords] of Object.entries(config.intentKeywords ?? {})) {
    const matched = keywords.filter(keyword => text.includes(keyword));
    if (!matched.length) continue;
    hits.push({ type, matched });
    score += type === "律师需求" ? 30 : 25 + Math.min(matched.length, 2) * 5;
  }
  const inbound = (config.inboundKeywords ?? []).filter(keyword => text.includes(keyword));
  if (inbound.length) score += 15;
  const negatives = (config.negativeKeywords ?? []).filter(keyword => text.includes(keyword));
  if (negatives.length) score -= 40;
  const disputeTypes = hits.map(hit => hit.type).filter(type => type !== "律师需求");
  return { score: Math.max(0, Math.min(score, 100)), disputeTypes: [...new Set(disputeTypes)], matched: hits.flatMap(hit => hit.matched), qualified: score >= Number(config.minimumScore ?? 30) && disputeTypes.length > 0 };
}

export function buildLeads(comments, config, template) {
  const seen = new Set();
  return comments.filter(comment => !comment.isReply && !comment.isVideoAuthor).map(comment => {
    const analysis = analyzeComment(comment.comment, config);
    if (!analysis.qualified) return null;
    const key = `${comment.accountId || comment.accountName}|${comment.videoUrl}|${comment.comment}`.toLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
    const dispute = analysis.disputeTypes.join("；");
    return {
      账号名: comment.accountName || comment.accountId,
      "姓/称呼": "",
      电话: "",
      纠纷类型: dispute,
      问题摘要: comment.comment.slice(0, 120),
      评论内容: comment.comment,
      来源视频: comment.videoTitle || comment.videoUrl,
      来源视频链接: comment.videoUrl,
      账号ID: comment.accountId,
      主页链接: comment.profileUrl,
      回复草稿: renderTemplate(template, dispute),
      匹配词: analysis.matched.join("；"),
      评分: analysis.score,
      跟进状态: "待回复评论"
    };
  }).filter(Boolean).sort((left, right) => right.评分 - left.评分);
}

export function applyInbound(leads, rawMessages) {
  const messages = Array.isArray(rawMessages) ? rawMessages : rawMessages.messages ?? rawMessages.items ?? [];
  return leads.map(lead => {
    const message = messages.find(item => String(item.account_id ?? item.accountId ?? "") === String(lead.账号ID ?? "") || String(item.account_name ?? item.accountName ?? "") === lead.账号名);
    if (!message) return lead;
    const text = cleanText(message.text ?? message.content ?? message.message ?? "");
    const phone = text.match(/(?<!\d)1[3-9]\d{9}(?!\d)/)?.[0] ?? "";
    const surname = extractSurname(text);
    const dispute = lead.纠纷类型 || inferDispute(text);
    const complete = Boolean(phone && surname && dispute);
    return { ...lead, "姓/称呼": surname || lead["姓/称呼"], 电话: phone || lead.电话, 纠纷类型: dispute, 私信回复: text, 跟进状态: complete ? "信息已补全" : "待补充信息" };
  });
}

function extractSurname(text) {
  const match = text.match(/(?:我姓|本人姓|姓)([\u4e00-\u9fff]{1,2})/) ?? text.match(/([\u4e00-\u9fff]{1,2})(?:先生|女士)/);
  return match ? `${match[1]}先生/女士` : "";
}

function inferDispute(text) {
  const config = { intentKeywords: { 婚姻家事: ["离婚", "抚养"], 劳动争议: ["工资", "仲裁"], 债务纠纷: ["欠款", "借钱"], 合同纠纷: ["合同", "退款"] } };
  return analyzeComment(text, config).disputeTypes.join("；");
}

function renderTemplate(template, dispute) {
  return template.replaceAll("{{纠纷类型}}", dispute || "法律问题").trim();
}

function cleanText(value) { return String(value ?? "").replace(/\s+/g, " ").trim(); }
function datedOutputDir() { return path.join(ROOT, "output", new Date().toISOString().slice(0, 10).replaceAll("-", "")); }
async function prepareOutput(value) { const outputDir = path.resolve(value ?? datedOutputDir()); await mkdir(outputDir, { recursive: true }); return outputDir; }
async function readJson(file) { return JSON.parse(await readFile(path.resolve(file), "utf8")); }
async function writeLeadFiles(outputDir, leads) {
  await mkdir(outputDir, { recursive: true });
  await writeFile(path.join(outputDir, "法律线索.json"), JSON.stringify(leads, null, 2), "utf8");
  await writeFile(path.join(outputDir, "法律线索.csv"), toCsv(HEADERS, leads.map(lead => HEADERS.map(header => lead[header] ?? ""))), "utf8");
  await writeFile(path.join(outputDir, "法律线索.xlsx"), createXlsxBuffer(HEADERS, leads.map(lead => HEADERS.map(header => lead[header] ?? "")), WIDTHS));
}
function toCsv(headers, rows) { return `\uFEFF${[headers, ...rows].map(row => row.map(value => /[\",\n\r]/.test(String(value)) ? `\"${String(value).replaceAll('\"', '\"\"')}\"` : String(value)).join(",")).join("\n")}\n`; }
function printHelp() { console.log("douyin-legal-leads: sample | from-file --input <comments.json> | reply-queue [--output-dir <dir>] | inbound --input <inbound.json> [--output-dir <dir>]"); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
