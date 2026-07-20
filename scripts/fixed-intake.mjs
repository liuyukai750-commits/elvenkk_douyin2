const CONSENT_TEXT = "为了安排后续法律咨询，需要整理您的姓氏、所在地域、纠纷概况和联系电话。信息仅用于本次咨询联系。若您同意，请回复“同意”。";
const BASIC_TEXT = "请回复：您的姓氏、所在省市，以及纠纷的大致经过。请不要发送身份证、银行卡等无关信息。";
const PHONE_TEXT = "已记录基本情况。若您同意律师后续电话联系，请发送11位手机号；不方便提供也可以回复“暂不提供”。";
const COMPLETE_TEXT = "信息已整理完成，我们会按您提供的情况安排后续沟通。以上仅为资料登记，不构成正式法律意见。";

export function nextFixedReply(lead, text, now = new Date().toISOString()) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!lead.consent_at) {
    if (!/(^|[，,。\s])(同意|我同意|确认同意)([，,。\s]|$)/.test(clean)) {
      return { reply: CONSENT_TEXT, fields: { status: "待用户同意" } };
    }
    return { reply: BASIC_TEXT, fields: { status: "采集中", consent_at: now } };
  }

  const surname = extractSurname(clean) || lead.surname;
  const region = extractRegion(clean) || lead.region;
  const phone = extractPhone(clean) || lead.phone;
  const dispute = summarizeDispute(clean, phone, surname, region) || lead.dispute_summary;

  if (!surname || !region || !dispute) {
    const missing = [!surname && "姓氏", !region && "所在省市", !dispute && "纠纷经过"].filter(Boolean).join("、");
    return {
      reply: `还需要补充：${missing}。${BASIC_TEXT}`,
      fields: { status: "采集中", surname, region, dispute_summary: dispute }
    };
  }
  if (!phone) {
    return { reply: PHONE_TEXT, fields: { status: "待联系电话", surname, region, dispute_summary: dispute } };
  }
  return { reply: COMPLETE_TEXT, fields: { status: "已完成", surname, region, phone, dispute_summary: dispute } };
}

export function fixedTemplates() {
  return { consent: CONSENT_TEXT, basics: BASIC_TEXT, phone: PHONE_TEXT, complete: COMPLETE_TEXT };
}

function extractSurname(text) {
  return (text.match(/(?:我姓|本人姓|姓)([\u4e00-\u9fff]{1,2})/) ?? text.match(/([\u4e00-\u9fff]{1,2})(?:先生|女士)/))?.[1] ?? "";
}

function extractPhone(text) {
  const match = text.match(/(?<!\d)(?:\+?86[-\s]?)?(1[3-9](?:[-\s]?\d){9})(?!\d)/);
  return match ? match[1].replace(/[-\s]/g, "") : "";
}

function extractRegion(text) {
  const match = text.match(/(?:在|来自|地区|地域|所在地|坐标)?\s*((?:北京|上海|天津|重庆|河北|河南|山东|山西|江苏|浙江|安徽|福建|江西|湖北|湖南|广东|广西|海南|四川|贵州|云南|陕西|甘肃|青海|辽宁|吉林|黑龙江|内蒙古|宁夏|新疆|西藏|香港|澳门|台湾)(?:省|市|自治区)?(?:[\u4e00-\u9fff]{1,6}(?:市|区|县))?)/);
  return match?.[1] ?? "";
}

function summarizeDispute(text, phone, surname, region) {
  return text
    .replace(/(?<!\d)(?:\+?86[-\s]?)?1[3-9](?:[-\s]?\d){9}(?!\d)/, "")
    .replace(new RegExp(`(?:我姓|本人姓|姓)?${surname || "$^"}`), "")
    .replace(region, "")
    .replace(/^(同意|我同意|确认同意)[，,。\s]*/, "")
    .replace(/^[，,。；;\s]+|[，,。；;\s]+$/g, "")
    .slice(0, 240);
}
