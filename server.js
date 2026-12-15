// Onboarding funnel: questionnaire -> video -> scheduling.
// Serves one funnel per rep (funnels.js) and forwards answers and progress to a Google Sheet
// through a Google Apps Script web app (tools/google-sheets-onboarding-webhook.gs).
// Railway sets PORT. Set SHEET_WEBHOOK_URL to the Apps Script /exec URL.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { defaultFunnel, shared, funnels } = require("./funnels");

const PORT = Number(process.env.PORT || 3000);
const WEBHOOK = (process.env.SHEET_WEBHOOK_URL || "").trim();
const TEMPLATE = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const FIELDS = ["id", "rep", "submittedAt", "name", "firm", "email", "ideal", "pain", "solve", "services", "pageUrl"];
const EVENTS = { video: "videoCompletedAt", calendar: "calendarOpenedAt" };
const ID_RE = /^[A-Za-z0-9-]{8,64}$/;

const pages = {};
for (const [key, f] of Object.entries(funnels)) {
  const cfg = JSON.stringify({ rep: key, ...shared, ...f }).replace(/</g, "\\u003c");
  pages[key] = TEMPLATE.replace("<!--FUNNEL_CONFIG-->", `<script type="application/json" id="cfg">${cfg}</script>`);
}

const send = (res, status, body, type = "application/json", extra = {}) => {
  res.writeHead(status, { "content-type": type, "cache-control": "no-cache", ...extra });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
const readJson = req => new Promise((resolve, reject) => {
  let data = "";
  req.on("data", c => { data += c; if (data.length > 200000) { reject(new Error("too large")); req.destroy(); } });
  req.on("end", () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
  req.on("error", reject);
});

// The sheet script must be v2 (funnel columns + progress updates); refuse to write to an older one.
let v2Until = 0;
async function sheetReady() {
  if (!WEBHOOK) return "SHEET_WEBHOOK_URL is not set";
  if (Date.now() < v2Until) return "";
  try {
    const t = await (await fetch(WEBHOOK, { redirect: "follow" })).text();
    if (/onboarding webhook v2\./.test(t)) { v2Until = Date.now() + 10 * 60 * 1000; return ""; }
    return "Sheet script is out of date: " + t.slice(0, 120);
  } catch (e) { return "Sheet webhook unreachable: " + e.message; }
}
async function toSheet(params) {
  const problem = await sheetReady();
  if (problem) { console.error(problem); return false; }
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) form.set(k, String(v ?? "").slice(0, 10000));
  try {
    const r = await fetch(WEBHOOK, { method: "POST", body: form, redirect: "follow" });
    const t = await r.text();
    if (r.ok && t.startsWith("OK")) return true;
    console.error("Sheet webhook error", r.status, t.slice(0, 300));
  } catch (e) { console.error("Sheet webhook failed", e); }
  return false;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname.replace(/\/+$/, "") || "/";
  if (req.method === "GET") {
    if (p === "/health") return send(res, 200, { ok: true, sheetConfigured: !!WEBHOOK, funnels: Object.keys(funnels) });
    if (p === "/" || p === "/index.html") return send(res, 302, "", "text/plain", { location: "/" + defaultFunnel });
    const key = p.slice(1).toLowerCase();
    if (pages[key]) return send(res, 200, pages[key], "text/html; charset=utf-8");
    return send(res, 404, "Not found", "text/plain");
  }
  if (req.method === "POST" && (p === "/submit" || p === "/event")) {
    let b;
    try { b = await readJson(req); } catch { return send(res, 400, { ok: false, error: "bad request" }); }
    if (!ID_RE.test(String(b.id || "")) || !funnels[b.rep]) return send(res, 400, { ok: false, error: "bad request" });
    if (p === "/submit") {
      if (!String(b.name || "").trim() || !String(b.email || "").trim()) return send(res, 400, { ok: false, error: "name and email required" });
      const row = { action: "append" };
      for (const k of FIELDS) row[k] = b[k];
      row.rep = funnels[b.rep].repFull;
      const ok = await toSheet(row);
      if (ok) console.log("Saved questionnaire", b.id, b.name);
      return send(res, ok ? 200 : 502, { ok, ...(ok ? {} : { error: "sheet" }) });
    }
    const col = EVENTS[b.event];
    if (!col) return send(res, 400, { ok: false, error: "bad event" });
    const ok = await toSheet({ action: "update", id: b.id, [col]: new Date().toISOString() });
    if (ok) console.log("Recorded", b.event, b.id);
    return send(res, ok ? 200 : 502, { ok });
  }
  send(res, 404, "Not found", "text/plain");
}).listen(PORT, () => console.log(`Onboarding funnel on :${PORT}; funnels: ${Object.keys(funnels).join(", ")}; sheet configured: ${!!WEBHOOK}`));
