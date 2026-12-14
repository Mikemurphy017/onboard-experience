// Advisor onboarding form: serves index.html and forwards submissions to a
// Google Sheet through a Google Apps Script web app (tools/google-sheets-onboarding-webhook.gs).
// Railway sets PORT. Set SHEET_WEBHOOK_URL to the Apps Script /exec URL.
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 3000);
const WEBHOOK = (process.env.SHEET_WEBHOOK_URL || "").trim();
const FIELDS = ["name", "firm", "email", "ideal", "pain", "power", "exclude", "submittedAt", "pageUrl"];
const HTML = fs.readFileSync(path.join(__dirname, "index.html"));

const send = (res, status, body, type = "application/json") => {
  res.writeHead(status, { "content-type": type, "cache-control": "no-cache" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

const readBody = (req, limit = 200000) => new Promise((resolve, reject) => {
  let data = "";
  req.on("data", c => { data += c; if (data.length > limit) { reject(new Error("too large")); req.destroy(); } });
  req.on("end", () => resolve(data));
  req.on("error", reject);
});

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html"))
    return send(res, 200, HTML, "text/html; charset=utf-8");
  if (req.method === "GET" && url.pathname === "/health")
    return send(res, 200, { ok: true, sheetConnected: !!WEBHOOK });
  if (req.method === "POST" && url.pathname === "/submit") {
    if (!WEBHOOK) { console.error("SHEET_WEBHOOK_URL is not set"); return send(res, 503, { ok: false, error: "not configured" }); }
    let body;
    try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { ok: false, error: "bad request" }); }
    if (!String(body.name || "").trim()) return send(res, 400, { ok: false, error: "name required" });
    const form = new URLSearchParams();
    for (const k of FIELDS) form.set(k, String(body[k] ?? "").slice(0, 10000));
    try {
      const r = await fetch(WEBHOOK, { method: "POST", body: form, redirect: "follow" });
      const t = await r.text();
      if (!r.ok || !t.startsWith("OK")) { console.error("Sheet webhook error", r.status, t.slice(0, 300)); return send(res, 502, { ok: false, error: "sheet" }); }
      console.log("Saved submission from", body.name);
      return send(res, 200, { ok: true });
    } catch (e) { console.error("Sheet webhook failed", e); return send(res, 502, { ok: false, error: "sheet" }); }
  }
  send(res, 404, "Not found", "text/plain");
}).listen(PORT, () => console.log(`Onboarding form on :${PORT}; sheet connected: ${!!WEBHOOK}`));
