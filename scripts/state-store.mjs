import { DatabaseSync } from "node:sqlite";
import { mkdir } from "node:fs/promises";
import path from "node:path";

export const QUEUE_HEADERS = [
  "序号", "账号名称", "主页链接", "需求评论", "回复话术", "当前状态",
  "案件码", "姓氏", "电话", "纠纷大致内容", "地域", "最后更新时间"
];

export const QUEUE_WIDTHS = [8, 20, 18, 48, 52, 16, 16, 10, 16, 52, 16, 22];

export async function openStateStore(file) {
  const resolved = path.resolve(file);
  await mkdir(path.dirname(resolved), { recursive: true });
  const db = new DatabaseSync(resolved);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS leads (
      case_code TEXT PRIMARY KEY,
      comment_id TEXT NOT NULL UNIQUE,
      account_id TEXT NOT NULL DEFAULT '',
      account_name TEXT NOT NULL DEFAULT '',
      profile_url TEXT NOT NULL DEFAULT '',
      source_locator TEXT NOT NULL DEFAULT '',
      demand_comment TEXT NOT NULL DEFAULT '',
      reply_draft TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT '待确认发送',
      surname TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      dispute_summary TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT '',
      consent_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS actions (
      idempotency_key TEXT PRIMARY KEY,
      case_code TEXT NOT NULL,
      action_type TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  return db;
}

export function generateCaseCode(random = Math.random) {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  let value = "LY-";
  for (let index = 0; index < 8; index += 1) value += alphabet[Math.floor(random() * alphabet.length)];
  return value;
}

export function upsertLead(db, lead, now = new Date().toISOString()) {
  const existing = db.prepare("SELECT case_code FROM leads WHERE comment_id = ?").get(lead.commentId);
  if (existing) {
    db.prepare(`
      UPDATE leads SET account_name = ?, profile_url = ?, demand_comment = ?, reply_draft = ?,
        dispute_summary = CASE WHEN dispute_summary = '' THEN ? ELSE dispute_summary END,
        updated_at = ? WHERE comment_id = ?
    `).run(
      lead.accountName ?? "", lead.profileUrl ?? "", lead.comment ?? "", lead.replyDraft ?? "",
      lead.disputeSummary ?? lead.comment ?? "", now, lead.commentId
    );
    return existing.case_code;
  }
  const caseCode = uniqueCaseCode(db);
  db.prepare(`
    INSERT INTO leads (
      case_code, comment_id, account_id, account_name, profile_url, source_locator,
      demand_comment, reply_draft, status, dispute_summary, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    caseCode,
    lead.commentId,
    lead.accountId ?? "",
    lead.accountName ?? "",
    lead.profileUrl ?? "",
    lead.sourceLocator ?? "",
    lead.comment ?? "",
    lead.replyDraft ?? "",
    lead.status ?? "待确认发送",
    lead.disputeSummary ?? lead.comment ?? "",
    now
  );
  return caseCode;
}

export function listLeads(db) {
  return db.prepare("SELECT * FROM leads ORDER BY updated_at DESC, case_code ASC").all();
}

export function queueRows(db) {
  return listLeads(db).map((lead, index) => [
    index + 1,
    lead.account_name,
    { hyperlink: lead.profile_url, text: "打开主页" },
    lead.demand_comment,
    lead.reply_draft,
    lead.status,
    lead.case_code,
    lead.surname,
    lead.phone,
    lead.dispute_summary,
    lead.region,
    lead.updated_at.replace("T", " ").replace(/\.\d{3}Z$/, "Z")
  ]);
}

export function reserveAction(db, { platform = "douyin", caseCode, actionType, targetId, templateVersion = "v1" }, now = new Date().toISOString()) {
  const key = [platform, actionType, targetId, templateVersion].join(":");
  const result = db.prepare(`
    INSERT OR IGNORE INTO actions (idempotency_key, case_code, action_type, status, updated_at)
    VALUES (?, ?, ?, 'reserved', ?)
  `).run(key, caseCode, actionType, now);
  return { idempotencyKey: key, created: Number(result.changes) === 1 };
}

export function updateLeadFields(db, caseCode, fields, now = new Date().toISOString()) {
  const allowed = ["status", "surname", "phone", "dispute_summary", "region", "consent_at"];
  const entries = Object.entries(fields).filter(([key]) => allowed.includes(key));
  if (!entries.length) return;
  const assignments = entries.map(([key]) => `${key} = ?`).join(", ");
  db.prepare(`UPDATE leads SET ${assignments}, updated_at = ? WHERE case_code = ?`)
    .run(...entries.map(([, value]) => value ?? ""), now, caseCode);
}

function uniqueCaseCode(db) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = generateCaseCode();
    if (!db.prepare("SELECT 1 FROM leads WHERE case_code = ?").get(code)) return code;
  }
  throw new Error("无法生成唯一案件码");
}
