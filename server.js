#!/usr/bin/env node
/*
 * MR. Z KEY — Online backend (zero-dependency Node >= 22, node:sqlite).
 *
 * What it does:
 *  - Student accounts: register / login (scrypt-hashed passwords), bearer sessions.
 *  - Subscription status per student, cached-friendly JSON.
 *  - Activation by code — the SAME code system as the offline apps:
 *    format MRZ-XXXX-XXXX-XX with the two-character integrity seal (codeCheck)
 *    computed from the code body alone. The server additionally requires the
 *    code to exist in its database (codes are imported/published from the
 *    teacher panel), so a seal-valid but never-issued code is rejected.
 *  - Payment-gateway webhook (Paymob-style HMAC-SHA512) that activates a
 *    subscription automatically when a verified successful payment arrives.
 *  - Publishing: app version manifest + question-bank file + public config
 *    (wallet number, premiumAll, plans) — all set by the teacher via admin API.
 *  - Admin API + a small /admin page (students list, CSV/JSON exports, grants).
 *
 * Secrets live ONLY here (env or data dir), never in any client file:
 *  - ADMIN_TOKEN    : guards /api/admin/*  (auto-generated on first boot if unset)
 *  - WEBHOOK_SECRET : HMAC key shared with the payment gateway (auto-generated if unset)
 *  - PORT           : default 8791
 *  - DATA_DIR       : default ./data  (SQLite db + generated-secrets file)
 */
"use strict";
const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const PORT = parseInt(process.env.PORT || "8791", 10);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

function loadOrCreateSecret(name, envVal) {
  if (envVal) return envVal;
  const f = path.join(DATA_DIR, "secrets.json");
  let s = {};
  try { s = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) {}
  if (!s[name]) {
    s[name] = crypto.randomBytes(24).toString("hex");
    fs.writeFileSync(f, JSON.stringify(s, null, 2), { mode: 0o600 });
    console.log("[boot] generated " + name + " -> stored in " + f + " (set it via env in production)");
  }
  return s[name];
}
const ADMIN_TOKEN = loadOrCreateSecret("ADMIN_TOKEN", process.env.ADMIN_TOKEN);
const WEBHOOK_SECRET = loadOrCreateSecret("WEBHOOK_SECRET", process.env.WEBHOOK_SECRET);

/* ---------------- DB ---------------- */
const db = new DatabaseSync(path.join(DATA_DIR, "mrzkey.db"));
db.exec(`
CREATE TABLE IF NOT EXISTS students(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY,
  student_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS codes(
  code TEXT PRIMARY KEY,
  type TEXT NOT NULL DEFAULT 'individual',
  plan TEXT DEFAULT '',
  plan_key TEXT DEFAULT '',
  student_label TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  used_by INTEGER,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS subscriptions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  plan TEXT DEFAULT '',
  plan_key TEXT DEFAULT '',
  source TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  ref TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS payments(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gateway TEXT NOT NULL,
  gateway_txn TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  amount_cents INTEGER DEFAULT 0,
  plan_key TEXT DEFAULT '',
  student_id INTEGER,
  raw TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);
function kvGet(k, dflt) {
  const r = db.prepare("SELECT value FROM kv WHERE key=?").get(k);
  if (!r) return dflt;
  try { return JSON.parse(r.value); } catch (e) { return dflt; }
}
function kvSet(k, v) {
  db.prepare("INSERT INTO kv(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .run(k, JSON.stringify(v));
}

/* ---------------- Activation-code seal (EXACT replica of the apps) ---------------- */
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function codeCheck(body) {
  let h = 5381; const s = "MRZ|" + body;
  for (let i = 0; i < s.length; i++) { h = (((h << 5) + h + s.charCodeAt(i)) >>> 0); }
  const n = CODE_CHARS.length;
  return CODE_CHARS.charAt(h % n) + CODE_CHARS.charAt(Math.floor(h / n) % n);
}
function validCodeFormat(c) {
  if (!/^MRZ-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{2}$/.test(c)) return false;
  const p = c.slice(4).replace(/-/g, "");
  for (let i = 0; i < p.length; i++) if (CODE_CHARS.indexOf(p[i]) < 0) return false;
  return true;
}
function validCodeCheck(c) {
  const seg = String(c).split("-");
  return seg.length === 4 && codeCheck(seg[1] + "-" + seg[2]) === seg[3];
}

/* ---------------- Helpers ---------------- */
function nowISO() { return new Date().toISOString(); }
function addDaysISO(days) { return new Date(Date.now() + days * 864e5).toISOString(); }
function normPhone(p) {
  let s = String(p || "").replace(/[\s-]/g, "");
  if (s.startsWith("+20")) s = "0" + s.slice(3);
  else if (s.startsWith("20") && s.length === 12) s = "0" + s.slice(2);
  return s;
}
function validPhone(p) { return /^01[0-9]{9}$/.test(p); }
function hashPass(pass, salt) {
  return crypto.scryptSync(String(pass), salt, 64).toString("hex");
}
function planDays(planKey) {
  const k = String(planKey || "");
  if (/شهر|month/i.test(k)) return 30;
  if (/ترم|term/i.test(k)) return 120;
  if (/سن|year|annual/i.test(k)) return 365;
  return 30;
}
function subStatus(studentId) {
  const cfg = kvGet("config", {});
  if (cfg.premiumAll) return { active: true, reason: "premiumAll", plan: "بريميوم للكل", expiresAt: null };
  const r = db.prepare(
    "SELECT * FROM subscriptions WHERE student_id=? AND expires_at>? ORDER BY expires_at DESC LIMIT 1"
  ).get(studentId, nowISO());
  if (r) return { active: true, reason: "subscription", plan: r.plan, planKey: r.plan_key, source: r.source, expiresAt: r.expires_at };
  return { active: false, reason: "none", plan: null, expiresAt: null };
}
function grantSub(studentId, plan, planKey, source, ref, days) {
  const d = days || planDays(planKey);
  const cur = db.prepare(
    "SELECT * FROM subscriptions WHERE student_id=? AND expires_at>? ORDER BY expires_at DESC LIMIT 1"
  ).get(studentId, nowISO());
  const start = cur ? cur.expires_at : nowISO();
  const exp = new Date(new Date(start).getTime() + d * 864e5).toISOString();
  db.prepare("INSERT INTO subscriptions(student_id,plan,plan_key,source,starts_at,expires_at,ref) VALUES(?,?,?,?,?,?,?)")
    .run(studentId, plan || "", planKey || "", source, nowISO(), exp, ref || "");
  return exp;
}
function publicStudent(s) { return { id: s.id, name: s.name, phone: s.phone, createdAt: s.created_at }; }

/* ---------------- HTTP plumbing ---------------- */
function send(res, code, obj, type) {
  const body = type === "text" ? String(obj) : JSON.stringify(obj);
  res.writeHead(code, {
    "Content-Type": type === "text" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, x-admin-token",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 8 * 1024 * 1024) req.destroy(); });
    req.on("end", () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch (e) { reject(new Error("bad json")); }
    });
    req.on("error", reject);
  });
}
function authStudent(req) {
  const h = req.headers["authorization"] || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!tok) return null;
  const s = db.prepare("SELECT * FROM sessions WHERE token=? AND expires_at>?").get(tok, nowISO());
  if (!s) return null;
  return db.prepare("SELECT * FROM students WHERE id=?").get(s.student_id) || null;
}
function authAdmin(req) {
  const h = req.headers["authorization"] || "";
  const tok = (h.startsWith("Bearer ") ? h.slice(7) : "") || req.headers["x-admin-token"] || "";
  return tok && crypto.timingSafeEqual(Buffer.from(tok.padEnd(64, " ")), Buffer.from(ADMIN_TOKEN.padEnd(64, " "))) && tok === ADMIN_TOKEN;
}

/* Paymob-style HMAC: SHA512 over the concatenation of the fixed field list. */
function paymobHmac(obj) {
  const o = obj || {};
  const sd = o.source_data || {};
  const ord = o.order || {};
  const fields = [
    o.amount_cents, o.created_at, o.currency, o.error_occured, o.has_parent_transaction,
    o.id, o.integration_id, o.is_3d_secure, o.is_auth, o.is_capture, o.is_refunded,
    o.is_standalone_payment, o.is_voided, ord.id, o.owner, o.pending,
    sd.pan, sd.sub_type, sd.type, o.success,
  ];
  const concat = fields.map((v) => (v === undefined || v === null) ? "" : String(v)).join("");
  return crypto.createHmac("sha512", WEBHOOK_SECRET).update(concat).digest("hex");
}

/* ---------------- Routes ---------------- */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  try {
    if (req.method === "OPTIONS") return send(res, 204, {}, "text");

    /* ---- public ---- */
    if (p === "/api/health") return send(res, 200, { ok: true, app: "MR. Z KEY online", time: nowISO() });

    if (p === "/api/config" && req.method === "GET") {
      const cfg = kvGet("config", {});
      return send(res, 200, {
        premiumAll: !!cfg.premiumAll,
        walletNumber: cfg.walletNumber || "",
        walletName: cfg.walletName || "",
        waNumber: cfg.waNumber || "",
        plans: cfg.plans || null,
        serverTime: nowISO(),
      });
    }

    if (p === "/api/version" && req.method === "GET") {
      const v = kvGet("version", { appVersion: "1.0.0", appUrl: "", notes: "" });
      const b = kvGet("bankmeta", { bankVersion: 0 });
      return send(res, 200, {
        appVersion: v.appVersion, appUrl: v.appUrl || "", notes: v.notes || "",
        bankVersion: b.bankVersion || 0, publishedAt: v.publishedAt || null,
      });
    }

    if (p === "/api/bank" && req.method === "GET") {
      const b = kvGet("bank", { bankVersion: 0, questions: [] });
      return send(res, 200, { app: "MR. Z KEY — Question Bank", bankVersion: b.bankVersion || 0, questions: b.questions || [] });
    }

    /* ---- accounts ---- */
    if (p === "/api/register" && req.method === "POST") {
      const b = await readBody(req);
      const name = String(b.name || "").trim();
      const phone = normPhone(b.phone);
      const pass = String(b.password || "");
      if (name.length < 2) return send(res, 400, { error: "name_short", msg: "اكتب اسمك كامل" });
      if (!validPhone(phone)) return send(res, 400, { error: "phone_bad", msg: "رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 01" });
      if (pass.length < 6) return send(res, 400, { error: "pass_short", msg: "كلمة المرور لازم 6 حروف أو أرقام على الأقل" });
      if (db.prepare("SELECT id FROM students WHERE phone=?").get(phone)) return send(res, 409, { error: "phone_exists", msg: "الرقم ده مسجل قبل كده — اعمل تسجيل دخول" });
      const salt = crypto.randomBytes(16).toString("hex");
      const info = db.prepare("INSERT INTO students(name,phone,pass_hash,salt,created_at) VALUES(?,?,?,?,?)")
        .run(name, phone, hashPass(pass, salt), salt, nowISO());
      const stu = db.prepare("SELECT * FROM students WHERE id=?").get(info.lastInsertRowid);
      const token = crypto.randomBytes(32).toString("hex");
      db.prepare("INSERT INTO sessions(token,student_id,created_at,expires_at) VALUES(?,?,?,?)")
        .run(token, stu.id, nowISO(), addDaysISO(90));
      return send(res, 201, { token, student: publicStudent(stu), subscription: subStatus(stu.id) });
    }

    if (p === "/api/login" && req.method === "POST") {
      const b = await readBody(req);
      const phone = normPhone(b.phone);
      const stu = db.prepare("SELECT * FROM students WHERE phone=?").get(phone);
      if (!stu) return send(res, 401, { error: "bad_login", msg: "الرقم أو كلمة المرور غلط" });
      const h = hashPass(String(b.password || ""), stu.salt);
      if (!crypto.timingSafeEqual(Buffer.from(h), Buffer.from(stu.pass_hash))) return send(res, 401, { error: "bad_login", msg: "الرقم أو كلمة المرور غلط" });
      const token = crypto.randomBytes(32).toString("hex");
      db.prepare("INSERT INTO sessions(token,student_id,created_at,expires_at) VALUES(?,?,?,?)")
        .run(token, stu.id, nowISO(), addDaysISO(90));
      return send(res, 200, { token, student: publicStudent(stu), subscription: subStatus(stu.id) });
    }

    if (p === "/api/logout" && req.method === "POST") {
      const h = req.headers["authorization"] || "";
      const tok = h.startsWith("Bearer ") ? h.slice(7) : "";
      if (tok) db.prepare("DELETE FROM sessions WHERE token=?").run(tok);
      return send(res, 200, { ok: true });
    }

    if ((p === "/api/me" || p === "/api/subscription") && req.method === "GET") {
      const stu = authStudent(req);
      if (!stu) return send(res, 401, { error: "unauthorized", msg: "سجّل دخولك الأول" });
      return send(res, 200, { student: publicStudent(stu), subscription: subStatus(stu.id) });
    }

    /* ---- activation by code (same seal system as the offline apps) ---- */
    if (p === "/api/activate" && req.method === "POST") {
      const stu = authStudent(req);
      if (!stu) return send(res, 401, { error: "unauthorized", msg: "سجّل دخولك الأول" });
      const b = await readBody(req);
      const code = String(b.code || "").trim().toUpperCase();
      if (!validCodeFormat(code)) return send(res, 400, { error: "format", msg: "الكود مش بالصيغة الصح MRZ-XXXX-XXXX-XX" });
      if (!validCodeCheck(code)) return send(res, 400, { error: "seal", msg: "ختم التحقق مش سليم — الكود مرفوض" });
      const row = db.prepare("SELECT * FROM codes WHERE code=?").get(code);
      if (!row) return send(res, 404, { error: "not_issued", msg: "الكود ده مش صادر من لوحة مستر صالح" });
      if (row.status === "revoked") return send(res, 403, { error: "revoked", msg: "الكود ده ملغي — كلّم مستر صالح" });
      if (row.type !== "public") {
        if (row.status === "used" && row.used_by !== stu.id) return send(res, 403, { error: "used", msg: "الكود ده اتستخدم قبل كده على حساب تاني" });
        if (row.status !== "used") {
          db.prepare("UPDATE codes SET status='used', used_by=?, used_at=? WHERE code=?").run(stu.id, nowISO(), code);
        }
      }
      const exp = grantSub(stu.id, row.plan, row.plan_key, row.type === "public" ? "public-code" : "code", code);
      return send(res, 200, { ok: true, subscription: subStatus(stu.id), expiresAt: exp });
    }

    /* ---- payment webhook (Paymob-style HMAC) ---- */
    if (p === "/api/webhook/paymob" && req.method === "POST") {
      const b = await readBody(req);
      const obj = b.obj || b;
      const given = String((b.hmac || url.searchParams.get("hmac") || "")).toLowerCase();
      const expect = paymobHmac(obj);
      if (!given || given !== expect) return send(res, 401, { error: "hmac", msg: "invalid hmac" });
      if (obj.success !== true && obj.success !== "true") return send(res, 200, { ok: true, ignored: "not_success" });
      const sd = obj.order && obj.order.shipping_data ? obj.order.shipping_data : {};
      let phone = normPhone(sd.phone_number || obj.phone || "");
      let planKey = "";
      const mo = String((obj.order && obj.order.merchant_order_id) || "");
      const m = mo.match(/MRZ-(\d{11})-([A-Za-z\u0600-\u06FF]+)/);
      if (m) { phone = normPhone(m[1]); planKey = m[2]; }
      const stu = phone ? db.prepare("SELECT * FROM students WHERE phone=?").get(phone) : null;
      db.prepare("INSERT INTO payments(gateway,gateway_txn,phone,amount_cents,plan_key,student_id,raw,created_at) VALUES(?,?,?,?,?,?,?,?)")
        .run("paymob", String(obj.id || ""), phone, parseInt(obj.amount_cents || 0, 10) || 0, planKey, stu ? stu.id : null, JSON.stringify(obj).slice(0, 4000), nowISO());
      if (!stu) return send(res, 200, { ok: true, warning: "no_student_for_phone", phone });
      const exp = grantSub(stu.id, "", planKey, "webhook", String(obj.id || ""));
      return send(res, 200, { ok: true, activated: stu.phone, expiresAt: exp });
    }

    /* ---- admin ---- */
    if (p.startsWith("/api/admin/")) {
      if (!authAdmin(req)) return send(res, 401, { error: "admin_auth", msg: "admin token required" });

      if (p === "/api/admin/students" && req.method === "GET") {
        const rows = db.prepare("SELECT * FROM students ORDER BY id DESC").all();
        return send(res, 200, { students: rows.map((s) => ({ ...publicStudent(s), subscription: subStatus(s.id) })) });
      }
      if (p === "/api/admin/export/students.json" && req.method === "GET") {
        const rows = db.prepare("SELECT * FROM students ORDER BY id").all();
        return send(res, 200, { app: "MR. Z KEY — Students Export", exported: nowISO(), students: rows.map((s) => ({ ...publicStudent(s), subscription: subStatus(s.id) })) });
      }
      if (p === "/api/admin/export/students.csv" && req.method === "GET") {
        const rows = db.prepare("SELECT * FROM students ORDER BY id").all();
        let csv = "id,name,phone,created_at,sub_active,plan,expires_at\n";
        rows.forEach((s) => {
          const st = subStatus(s.id);
          csv += [s.id, '"' + String(s.name).replace(/"/g, '""') + '"', s.phone, s.created_at, st.active ? 1 : 0, '"' + (st.plan || "") + '"', st.expiresAt || ""].join(",") + "\n";
        });
        res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=mrzkey-students.csv", "Access-Control-Allow-Origin": "*" });
        return res.end(csv);
      }
      if (p === "/api/admin/codes/import" && req.method === "POST") {
        const b = await readBody(req);
        const all = [].concat(b.codes || [], (b.publicCodes || []).map((c) => ({ ...c, type: "public" })));
        let n = 0;
        all.forEach((c) => {
          if (!c || !c.code || !validCodeFormat(String(c.code).toUpperCase())) return;
          db.prepare("INSERT INTO codes(code,type,plan,plan_key,student_label,status,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET status=excluded.status, plan=excluded.plan, plan_key=excluded.plan_key")
            .run(String(c.code).toUpperCase(), c.type === "public" ? "public" : "individual", c.plan || "", c.planKey || c.plan_key || "", c.student || "", c.status || "active", c.created || nowISO());
          n++;
        });
        return send(res, 200, { ok: true, imported: n });
      }
      if (p === "/api/admin/grant" && req.method === "POST") {
        const b = await readBody(req);
        const phone = normPhone(b.phone);
        const stu = db.prepare("SELECT * FROM students WHERE phone=?").get(phone);
        if (!stu) return send(res, 404, { error: "no_student", msg: "مفيش طالب مسجل بالرقم ده" });
        const exp = grantSub(stu.id, b.plan || "", b.planKey || "", "manual", "admin-grant", b.days ? parseInt(b.days, 10) : undefined);
        return send(res, 200, { ok: true, phone, expiresAt: exp, subscription: subStatus(stu.id) });
      }
      if (p === "/api/admin/revoke" && req.method === "POST") {
        const b = await readBody(req);
        const phone = normPhone(b.phone);
        const stu = db.prepare("SELECT * FROM students WHERE phone=?").get(phone);
        if (!stu) return send(res, 404, { error: "no_student" });
        db.prepare("UPDATE subscriptions SET expires_at=? WHERE student_id=? AND expires_at>?").run(nowISO(), stu.id, nowISO());
        return send(res, 200, { ok: true, subscription: subStatus(stu.id) });
      }
      if (p === "/api/admin/publish/config" && req.method === "POST") {
        const b = await readBody(req);
        const cfg = kvGet("config", {});
        ["premiumAll", "walletNumber", "walletName", "waNumber", "plans"].forEach((k) => { if (k in b) cfg[k] = b[k]; });
        kvSet("config", cfg);
        return send(res, 200, { ok: true, config: cfg });
      }
      if (p === "/api/admin/publish/version" && req.method === "POST") {
        const b = await readBody(req);
        kvSet("version", { appVersion: String(b.appVersion || "1.0.0"), appUrl: String(b.appUrl || ""), notes: String(b.notes || ""), publishedAt: nowISO() });
        return send(res, 200, { ok: true, version: kvGet("version", {}) });
      }
      if (p === "/api/admin/publish/bank" && req.method === "POST") {
        const b = await readBody(req);
        const qs = Array.isArray(b.questions) ? b.questions.filter((q) => q && q.les && q.q && Array.isArray(q.opts) && q.opts.length === 4 && typeof q.a === "number") : [];
        const ver = parseInt(b.bankVersion, 10) || ((kvGet("bankmeta", { bankVersion: 0 }).bankVersion || 0) + 1);
        kvSet("bank", { bankVersion: ver, questions: qs });
        kvSet("bankmeta", { bankVersion: ver, publishedAt: nowISO(), count: qs.length });
        return send(res, 200, { ok: true, bankVersion: ver, count: qs.length });
      }
      if (p === "/api/admin/payments" && req.method === "GET") {
        return send(res, 200, { payments: db.prepare("SELECT id,gateway,gateway_txn,phone,amount_cents,plan_key,student_id,created_at FROM payments ORDER BY id DESC LIMIT 200").all() });
      }
      return send(res, 404, { error: "no_admin_route" });
    }

    if (p === "/admin" && req.method === "GET") {
      const f = path.join(__dirname, "admin.html");
      if (fs.existsSync(f)) { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); return res.end(fs.readFileSync(f, "utf8")); }
      return send(res, 404, "no admin page", "text");
    }

    return send(res, 404, { error: "not_found", path: p });
  } catch (e) {
    return send(res, 500, { error: "server_error", msg: String(e && e.message || e) });
  }
});
server.listen(PORT, () => {
  console.log("MR. Z KEY online server on http://localhost:" + PORT + "  (data: " + DATA_DIR + ")");
});
