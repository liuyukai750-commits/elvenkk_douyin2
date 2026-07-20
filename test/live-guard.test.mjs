import assert from "node:assert/strict";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { main } from "../scripts/douyin-leads.mjs";

test("live模式在任何文件读写前拒绝执行", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "douyin-live-guard-"));
  const state = path.join(folder, "must-not-exist.sqlite");
  try {
    await assert.rejects(
      () => main(["batch", "--input", "missing.json", "--state", state, "--live"]),
      /真实发送尚未启用/
    );
    await assert.rejects(() => access(state), error => error.code === "ENOENT");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
