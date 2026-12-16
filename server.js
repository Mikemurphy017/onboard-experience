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
const ROAM = "https://api.ro.am/v1/public/lobby";
const TZ = "America/New_York";
const ID_RE = /^[A-Za-z0-9-]{8,64}$/;

// Files in media/ (the onboarding video and its poster), with range requests so video can stream and seek.
const MEDIA_DIR = path.join(__dirname, "media");
const TYPES = { ".mp4": "video/mp4", ".jpg": "image/jpeg", ".png": "image/png", ".webm": "video/webm" };
function serveMedia(req, res, name) {
  const file = path.join(MEDIA_DIR, path.basename(name));
  let st;
  try { st = fs.statSync(file); } catch { return send(res, 404, { ok: false, error: "not found" }); }
  const head = { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=86400" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, st.size - Number(m[2]));
    let end = m[1] && m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1;
    if (start > end || start >= st.size) { res.writeHead(416, { "Content-Range": `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...head, "Content-Range": `bytes ${start}-${end}/${st.size}`, "Content-Length": end - start + 1 });
    return req.method === "HEAD" ? res.end() : fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...head, "Content-Length": st.size });
  return req.method === "HEAD" ? res.end() : fs.createReadStream(file).pipe(res);
}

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

// ---- Booking window: first bookable day is `businessDays` business days after today (US Eastern) ----
function etToday() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day, 12));
}
const ymd = d => d.toISOString().slice(0, 10);
function earliestDay() {
  const d = etToday(); let n = 0;
  while (n < shared.businessDays) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w > 0 && w < 6) n++; }
  return d;
}
// Unix seconds at 00:00 US Eastern on a given calendar day.
function etMidnight(day) {
  const guess = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
  const off = new Date(guess).toLocaleString("en-US", { timeZone: TZ, timeZoneName: "shortOffset" }).match(/GMT([+-]\d+)/);
  return Math.floor(guess / 1000) - (off ? +off[1] : -5) * 3600;
}

// ---- Roam public booking API (https://ro.am/<handle>.llm) ----
const slotCache = new Map();
async function openSlots(key) {
  const f = funnels[key], hit = slotCache.get(key);
  if (hit && Date.now() - hit.at < 60000) return hit.data;
  const first = earliestDay(), last = new Date(first); last.setUTCDate(last.getUTCDate() + (shared.bookingWindowDays || 28));
  const q = new URLSearchParams({ handle: f.roam.handle, slug: f.roam.slug || "", from: ymd(first), to: ymd(last), timeZone: TZ });
  const r = await fetch(`${ROAM}/availability?${q}`, { headers: { accept: "application/json" } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok || !Array.isArray(j.slots)) throw new Error(`Roam availability ${r.status} ${j.error || ""}`);
  const min = etMidnight(first);
  const data = { earliest: ymd(first), slots: j.slots.filter(s => Number.isInteger(s.start) && Number.isInteger(s.end) && s.start >= min) };
  slotCache.set(key, { at: Date.now(), data });
  return data;
}
let formCache = {};
async function notesField(key) {
  if (formCache[key]) return formCache[key];
  const f = funnels[key].roam;
  const page = await (await fetch(`https://ro.am/${f.handle}${f.slug ? "/" + f.slug : ""}.json`)).json();
  const fields = page.bookingForm?.fields || [];
  formCache[key] = { notes: fields.find(x => /note/i.test(x.name))?.id || "", duration: page.duration?.defaultMinutes || 0 };
  return formCache[key];
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname.replace(/\/+$/, "") || "/";
  if ((req.method === "GET" || req.method === "HEAD") && p.startsWith("/media/")) return serveMedia(req, res, p.slice(7));
  if (req.method === "GET") {
    if (p === "/health") return send(res, 200, { ok: true, sheetConfigured: !!WEBHOOK, funnels: Object.keys(funnels) });
    if (p === "/slots") {
      const key = url.searchParams.get("rep");
      if (!funnels[key]?.roam) return send(res, 404, { ok: false, error: "no booking api" });
      try {
        const [d, form] = await Promise.all([openSlots(key), notesField(key).catch(() => ({}))]);
        return send(res, 200, { ok: true, ...d, duration: form.duration || null });
      } catch (e) { console.error("Slots failed", key, e.message); return send(res, 502, { ok: false, error: "unavailable" }); }
    }
    if (p === "/" || p === "/index.html") return send(res, 302, "", "text/plain", { location: "/" + defaultFunnel });
    const key = p.slice(1).toLowerCase();
    if (pages[key]) return send(res, 200, pages[key], "text/html; charset=utf-8");
    return send(res, 404, "Not found", "text/plain");
  }
  if (req.method === "POST" && p === "/book") {
    let b;
    try { b = await readJson(req); } catch { return send(res, 400, { ok: false, error: "bad request" }); }
    const key = b.rep, f = funnels[key];
    const name = String(b.name || "").trim().slice(0, 200), email = String(b.email || "").trim().slice(0, 200);
    if (!f?.roam || !ID_RE.test(String(b.id || "")) || !name || !/^\S+@\S+\.\S+$/.test(email)) return send(res, 400, { ok: false, error: "bad request" });
    const tz = (() => { try { new Intl.DateTimeFormat("en-US", { timeZone: b.tz }); return String(b.tz); } catch { return TZ; } })();
    // Re-check against fresh availability: the slot must exist and respect the business-day window.
    slotCache.delete(key);
    let slot;
    try { slot = (await openSlots(key)).slots.find(s => s.start === b.start && s.end === b.end); }
    catch (e) { console.error("Book: availability failed", e.message); return send(res, 502, { ok: false, error: "unavailable" }); }
    if (!slot) return send(res, 409, { ok: false, error: "taken" });
    const form = await notesField(key).catch(() => ({}));
    const body = { handle: f.roam.handle, slug: f.roam.slug || "", bookingSlot: { start: slot.start, end: slot.end }, timeZone: tz, booker: { email, name }, responses: [] };
    const firm = String(b.firm || "").trim().slice(0, 200);
    if (form.notes) body.responses.push({ fieldId: form.notes, value: `Onboarding call (booked via onboarding funnel)${firm ? ". Firm: " + firm : ""}` });
    try {
      const r = await fetch(`${ROAM}/book`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) {
        console.error("Roam book failed", r.status, JSON.stringify(j).slice(0, 300));
        return send(res, r.status === 409 || /slot|avail|taken/i.test(j.error || "") ? 409 : 502, { ok: false, error: r.status === 409 ? "taken" : "booking failed" });
      }
      slotCache.delete(key);
      console.log("Booked", key, b.id, new Date(slot.start * 1000).toISOString());
      toSheet({ action: "update", id: b.id, callBookedFor: new Date(slot.start * 1000).toISOString() }).catch(() => {});
      return send(res, 200, { ok: true, start: slot.start, end: slot.end });
    } catch (e) { console.error("Roam book error", e.message); return send(res, 502, { ok: false, error: "booking failed" }); }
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
