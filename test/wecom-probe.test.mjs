import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { openStateStore, upsertLead } from "../scripts/state-store.mjs";
import { createProbeServer, processProbeMessage } from "../scripts/wecom-probe.mjs";

test("企业微信探针明确标记为本地模拟", async () => {
  const server = createProbeServer({ db: {}, token: "test-token" });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(response.headers.get("x-workflow-mode"), "local-simulation");
    assert.deepEqual(await response.json(), { ok: true, mode: "local-simulation" });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("企业微信本地探针按消息ID去重并推进固定话术", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "wecom-probe-"));
  const db = await openStateStore(path.join(folder, "state.sqlite"));
  try {
    const caseCode = upsertLead(db, {
      commentId: "comment-wecom", accountName: "测试客户", comment: "劳动仲裁怎么办", replyDraft: "请添加交流"
    });
    const first = processProbeMessage(db, { case_code: caseCode, message_id: "msg-1", text: "我想咨询" });
    assert.equal(first.status, 200);
    assert.equal(first.body.duplicate, false);
    assert.equal(first.body.status, "待用户同意");
    const duplicate = processProbeMessage(db, { case_code: caseCode, message_id: "msg-1", text: "同意" });
    assert.equal(duplicate.body.duplicate, true);
    const consent = processProbeMessage(db, { case_code: caseCode, message_id: "msg-2", text: "同意" });
    assert.equal(consent.body.status, "采集中");
  } finally {
    db.close();
    await rm(folder, { recursive: true, force: true });
  }
});
