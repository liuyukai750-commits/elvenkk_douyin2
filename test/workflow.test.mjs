import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  generateCaseCode, openStateStore, QUEUE_HEADERS, QUEUE_WIDTHS, queueRows,
  reserveAction, updateLeadFields, upsertLead
} from "../scripts/state-store.mjs";
import { createXlsxBuffer } from "../scripts/xlsx.mjs";

test("案件码格式稳定且批量生成不碰撞", () => {
  const codes = new Set(Array.from({ length: 10000 }, () => generateCaseCode()));
  assert.equal(codes.size, 10000);
  assert.match([...codes][0], /^LY-[23456789A-HJ-NP-Z]{8}$/);
});

test("SQLite按评论ID去重并保护外发动作幂等", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "douyin-workflow-"));
  const db = await openStateStore(path.join(folder, "state.sqlite"));
  try {
    const lead = {
      commentId: "comment-1", accountId: "secret-sec-uid", accountName: "测试用户",
      profileUrl: "https://www.douyin.com/user/example", sourceLocator: "post-1",
      comment: "我被拖欠工资怎么办", replyDraft: "您好，可以私信沟通。"
    };
    const firstCode = upsertLead(db, lead);
    const secondCode = upsertLead(db, { ...lead, accountName: "测试用户更新" });
    assert.equal(firstCode, secondCode);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM leads").get().count, 1);
    assert.equal(reserveAction(db, { caseCode: firstCode, actionType: "comment_reply", targetId: "comment-1" }).created, true);
    assert.equal(reserveAction(db, { caseCode: firstCode, actionType: "comment_reply", targetId: "comment-1" }).created, false);
  } finally {
    db.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test("唯一Excel不暴露内部账号ID或来源视频", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "douyin-xlsx-"));
  const db = await openStateStore(path.join(folder, "state.sqlite"));
  try {
    const code = upsertLead(db, {
      commentId: "comment-2", accountId: "MS4w.internal", accountName: "小号用户",
      profileUrl: "https://www.douyin.com/user/example", sourceLocator: "video-technical-id",
      comment: "合同违约怎么处理", replyDraft: "您好，可以私信沟通。"
    });
    updateLeadFields(db, code, { status: "待确认发送" });
    const file = path.join(folder, "评论回复队列.xlsx");
    await writeFile(file, createXlsxBuffer(QUEUE_HEADERS, queueRows(db), QUEUE_WIDTHS, { sheetName: "评论回复队列" }));
    const content = (await readFile(file)).toString("utf8");
    assert.match(content, /评论回复队列/);
    assert.match(content, /HYPERLINK/);
    assert.doesNotMatch(content, /MS4w\.internal/);
    assert.doesNotMatch(content, /video-technical-id/);
    assert.doesNotMatch(content, /来源视频/);
  } finally {
    db.close();
    await rm(folder, { recursive: true, force: true });
  }
});
