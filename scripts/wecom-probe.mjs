#!/usr/bin/env node

import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nextFixedReply } from "./fixed-intake.mjs";
import { openStateStore, reserveAction, updateLeadFields } from "./state-store.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function processProbeMessage(db, payload) {
  const caseCode = String(payload.case_code ?? payload.caseCode ?? "").trim();
  const messageId = String(payload.message_id ?? payload.messageId ?? "").trim();
  if (!caseCode || !messageId) return { status: 400, body: { error: "缺少case_code或message_id" } };
  const lead = db.prepare("SELECT * FROM leads WHERE case_code = ?").get(caseCode);
  if (!lead) return { status: 404, body: { error: "案件码不存在" } };
  const reservation = reserveAction(db, {
    platform: "wecom", caseCode, actionType: "inbound_message", targetId: messageId
  });
  if (!reservation.created) return { status: 200, body: { duplicate: true, case_code: caseCode } };
  const result = nextFixedReply(lead, payload.text ?? "");
  updateLeadFields(db, caseCode, result.fields);
  return { status: 200, body: { duplicate: false, case_code: caseCode, reply: result.reply, status: result.fields.status } };
}

export function createProbeServer({ db, token }) {
  if (!token) throw new Error("缺少WECOM_PROBE_TOKEN");
  return createServer(async (request, response) => {
    if (request.method === "GET" && request.url === "/health") return send(response, 200, { ok: true, mode: "local-simulation" });
    if (request.method !== "POST" || request.url !== "/simulate-message") return send(response, 404, { error: "not found" });
    if (request.headers["x-probe-token"] !== token) return send(response, 401, { error: "unauthorized" });
    try {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const result = processProbeMessage(db, payload);
      return send(response, result.status, result.body);
    } catch {
      return send(response, 400, { error: "invalid json" });
    }
  });
}

function send(response, status, body) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "x-workflow-mode": "local-simulation"
  });
  response.end(JSON.stringify(body));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.WECOM_PROBE_PORT ?? 8787);
  const db = await openStateStore(process.env.WORKFLOW_STATE ?? path.join(ROOT, "state", "workflow.sqlite"));
  const server = createProbeServer({ db, token: process.env.WECOM_PROBE_TOKEN });
  server.listen(port, "127.0.0.1", () => {
    console.error("警告：当前仅为本地企业微信消息模拟器，不是企业微信官方回调服务。请勿配置到生产环境。");
    console.log(JSON.stringify({
      mode: "local-simulation", address: `http://127.0.0.1:${port}`, official_wecom_callback_enabled: false
    }, null, 2));
  });
  const close = () => server.close(() => { db.close(); process.exit(0); });
  process.on("SIGINT", close);
  process.on("SIGTERM", close);
}
