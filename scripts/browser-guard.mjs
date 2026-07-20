import { readFile } from "node:fs/promises";
import path from "node:path";

export async function loadBrowserGuardConfig(file) {
  const config = JSON.parse(await readFile(path.resolve(file), "utf8"));
  if (!config.profileDir || !config.expectedAccountName) throw new Error("小号配置缺少 profileDir 或 expectedAccountName");
  if (/请填写/.test(config.expectedAccountName)) throw new Error("请先填写抖音小号昵称 expectedAccountName");
  return {
    ...config,
    scanLimit: Math.min(Math.max(Number(config.scanLimit ?? 100), 1), 100),
    sendLimit: Math.min(Math.max(Number(config.sendLimit ?? 5), 0), 100),
    liveSendingEnabled: config.liveSendingEnabled === true
  };
}

export function assertExpectedAccount(actualName, config) {
  const actual = String(actualName ?? "").trim();
  const expected = String(config.expectedAccountName ?? "").trim();
  if (!actual || actual !== expected) throw new Error(`抖音账号不匹配：期望“${expected}”，当前“${actual || "未识别"}”`);
  if (!config.liveSendingEnabled) throw new Error("真实发送开关未启用；当前仅允许 dry-run");
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.slice(1))) {
  const file = process.argv[2];
  if (!file) throw new Error("用法：node scripts/browser-guard.mjs <browser-config.json>");
  loadBrowserGuardConfig(file).then(config => console.log(JSON.stringify({
    profileDir: config.profileDir,
    expectedAccountName: config.expectedAccountName,
    liveSendingEnabled: config.liveSendingEnabled,
    status: config.liveSendingEnabled ? "配置已启用，仍需页面账号校验" : "仅dry-run"
  }, null, 2))).catch(error => { console.error(error.message); process.exitCode = 1; });
}
