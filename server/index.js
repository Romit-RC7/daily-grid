import express from "express";
import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OAuth2Client } from "google-auth-library";
import { createAuditLogger, auditReason } from "./audit.js";
const derive = promisify(scrypt),
  SESSION_MS = 30 * 86400 * 1000,
  root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const digest = (value) => createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("base64url");
const eq = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const dateOK = (v) =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v &&
  +v.slice(0, 4) >= 2000 &&
  +v.slice(0, 4) <= 2100;
const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name });
const cookieMap = (req) =>
  Object.fromEntries(
    (req.headers.cookie || "")
      .split(";")
      .map((v) => v.trim().split(/=(.*)/s).slice(0, 2))
      .filter((a) => a.length === 2),
  );
const fail = (res, status, message, reason) => {
  if (reason) auditReason(res, reason);
  return res.status(status).json({ error: message });
};
const validEmail = (v) =>
  typeof v === "string" &&
  v.length <= 254 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const normalizeEmail = (v) =>
  typeof v === "string" ? v.trim().toLowerCase() : "";
const cleanName = (v) => (typeof v === "string" ? v.trim().slice(0, 100) : "");
const COLORS = ["green", "blue", "purple", "orange", "pink", "slate"];
const starter = [
  ["DSA · 2 problems", "Study", "green"],
  ["Cybersecurity practice", "Study", "blue"],
  ["College studies", "Study", "purple"],
  ["Exercise / walking", "Health", "orange"],
  ["Read 10 pages", "Personal", "pink"],
];
async function passwordHash(password, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${(await derive(password, salt, 64)).toString("hex")}`;
}
async function passwordMatches(password, stored) {
  if (!stored) {
    await passwordHash(password);
    return false;
  }
  return eq(await passwordHash(password, stored.split(":")[0]), stored);
}
export function createApp(config = {}) {
  const app = express();
  const audit = createAuditLogger(config.logSink);
  app.disable("x-powered-by");
  app.use(audit.middleware);
  const origin = (
    config.origin ??
    process.env.APP_ORIGIN ??
    "http://localhost:5173"
  ).replace(/\/$/, "");
  const secure = origin.startsWith("https://");
  if (process.env.NODE_ENV === "production" && !secure)
    throw Error("Production APP_ORIGIN must use HTTPS.");
  const dbFile =
    config.dbPath ??
    process.env.DB_PATH ??
    path.join(root, "data", "daily-grid.sqlite");
  if (dbFile !== ":memory:")
    mkdirSync(path.dirname(path.resolve(dbFile)), { recursive: true });
  const db = new DatabaseSync(dbFile);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE COLLATE NOCASE NOT NULL, name TEXT NOT NULL, password_hash TEXT, google_sub TEXT UNIQUE, created_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS habits(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,category TEXT NOT NULL,color TEXT NOT NULL,created_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS completions(habit_id TEXT REFERENCES habits(id) ON DELETE CASCADE,day TEXT NOT NULL,PRIMARY KEY(habit_id,day));
 CREATE INDEX IF NOT EXISTS habits_user ON habits(user_id); CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);`);
  audit.startup("STARTUP_DATABASE");
  const clientId = config.googleClientId ?? process.env.GOOGLE_CLIENT_ID,
    secret = config.googleClientSecret ?? process.env.GOOGLE_CLIENT_SECRET;
  const google =
    clientId && secret
      ? new OAuth2Client(clientId, secret, `${origin}/api/auth/google/callback`)
      : null;
  audit.startup(google ? "STARTUP_GOOGLE_ENABLED" : "STARTUP_GOOGLE_DISABLED");
  const opts = { httpOnly: true, secure, sameSite: "lax", path: "/" };
  const sessionKey = secure ? "__Host-daily_session" : "daily_session";
  function setSession(res, u) {
    const t = token();
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
      digest(t),
      u.id,
      Date.now() + SESSION_MS,
    );
    res.cookie(sessionKey, t, { ...opts, maxAge: SESSION_MS });
  }
  function current(req) {
    const t = cookieMap(req)[sessionKey];
    return t
      ? db
          .prepare(
            "SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.hash=? AND s.expires_at>?",
          )
          .get(digest(t), Date.now())
      : null;
  }
  function requireUser(req, res, next) {
    const u = current(req);
    if (!u) return fail(res, 401, "Please sign in.", "AUTH_REQUIRED");
    req.user = u;
    next();
  }
  function seed(userId) {
    for (const [name, category, color] of starter)
      db.prepare("INSERT INTO habits VALUES(?,?,?,?,?,?)").run(
        randomUUID(),
        userId,
        name,
        category,
        color,
        Date.now(),
      );
  }
  function createUser(email, name, password, sub) {
    const u = { id: randomUUID(), email, name };
    db.exec("BEGIN");
    try {
      db.prepare("INSERT INTO users VALUES(?,?,?,?,?,?)").run(
        u.id,
        email,
        name,
        password,
        sub,
        Date.now(),
      );
      seed(u.id);
      db.exec("COMMIT");
      return u;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    });
    if (secure) res.set("Strict-Transport-Security", "max-age=31536000");
    if (req.path.startsWith("/api/")) res.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "32kb" }));
  app.use("/api", (req, res, next) => {
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.get("origin") !== origin
    )
      return fail(res, 403, "Request origin not allowed.", "ORIGIN_BLOCKED");
    next();
  });
  const attempts = new Map();
  function authLimit(req, res, next) {
    const key = req.ip;
    const now = Date.now();
    for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
    const r = attempts.get(key) || { count: 0, until: now + 15 * 60000 };
    if (r.count >= 20)
      return fail(
        res,
        429,
        "Too many attempts. Try again in 15 minutes.",
        "RATE_LIMITED",
      );
    r.count++;
    attempts.set(key, r);
    next();
  }
  app.get("/api/session", (req, res) => {
    const u = current(req);
    auditReason(res, u ? "SESSION_ACTIVE" : "SESSION_GUEST");
    res.json({ user: u ? publicUser(u) : null, googleEnabled: !!google });
  });
  app.post("/api/auth/register", authLimit, async (req, res) => {
    const { email, password, name } = req.body ?? {};
    if (
      !validEmail(normalizeEmail(email)) ||
      !cleanName(name) ||
      typeof password !== "string" ||
      password.length < 10 ||
      password.length > 128
    )
      return fail(
        res,
        400,
        "Enter your name, a valid email and a password of 10–128 characters.",
        "INVALID_INPUT",
      );
    const normalized = normalizeEmail(email);
    if (db.prepare("SELECT id FROM users WHERE email=?").get(normalized))
      return fail(
        res,
        409,
        "An account with this email already exists.",
        "ACCOUNT_UNAVAILABLE",
      );
    const hashed = await passwordHash(password);
    let u;
    try {
      u = createUser(normalized, cleanName(name), hashed, null);
    } catch (e) {
      if (String(e).includes("UNIQUE"))
        return fail(
          res,
          409,
          "An account with this email already exists.",
          "ACCOUNT_UNAVAILABLE",
        );
      throw e;
    }
    setSession(res, u);
    res.status(201).json({ user: publicUser(u) });
  });
  app.post("/api/auth/login", authLimit, async (req, res) => {
    const { email, password } = req.body ?? {};
    if (
      !validEmail(normalizeEmail(email)) ||
      typeof password !== "string" ||
      password.length > 128
    )
      return fail(
        res,
        400,
        "Enter a valid email and password.",
        "INVALID_INPUT",
      );
    const u = db
      .prepare("SELECT * FROM users WHERE email=?")
      .get(normalizeEmail(email));
    if (!(await passwordMatches(password, u?.password_hash)))
      return fail(
        res,
        401,
        "Invalid email or password.",
        "INVALID_CREDENTIALS",
      );
    setSession(res, u);
    res.json({ user: publicUser(u) });
  });
  app.post("/api/auth/logout", (req, res) => {
    const t = cookieMap(req)[sessionKey];
    if (t) db.prepare("DELETE FROM sessions WHERE hash=?").run(digest(t));
    res.clearCookie(sessionKey, opts);
    res.json({ ok: true });
  });
  app.get("/api/auth/google", authLimit, async (req, res) => {
    if (!google) {
      auditReason(res, "GOOGLE_UNCONFIGURED");
      return res.redirect("/?authError=google_not_configured");
    }
    const state = token(),
      { codeVerifier, codeChallenge } =
        await google.generateCodeVerifierAsync();
    res.cookie("dg_oauth_state", state, { ...opts, maxAge: 600000 });
    res.cookie("dg_oauth_verifier", codeVerifier, { ...opts, maxAge: 600000 });
    res.redirect(
      google.generateAuthUrl({
        scope: ["openid", "email", "profile"],
        state,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        access_type: "online",
        prompt: "select_account",
      }),
    );
  });
  app.get("/api/auth/google/callback", async (req, res) => {
    const cookies = cookieMap(req);
    res.clearCookie("dg_oauth_state", opts);
    res.clearCookie("dg_oauth_verifier", opts);
    if (!google) {
      auditReason(res, "GOOGLE_UNCONFIGURED");
      return res.redirect("/?authError=google_not_configured");
    }
    if (
      !eq(req.query.state, cookies.dg_oauth_state) ||
      !cookies.dg_oauth_verifier
    ) {
      auditReason(res, "GOOGLE_CALLBACK_INVALID");
      return res.redirect("/?authError=google_failed");
    }
    if (req.query.error === "access_denied") {
      auditReason(res, "GOOGLE_CANCELLED");
      return res.redirect("/?authError=google_failed");
    }
    if (typeof req.query.code !== "string") {
      auditReason(res, "GOOGLE_CALLBACK_INVALID");
      return res.redirect("/?authError=google_failed");
    }
    try {
      const { tokens } = await google.getToken({
        code: req.query.code,
        codeVerifier: cookies.dg_oauth_verifier,
      });
      const ticket = await google.verifyIdToken({
        idToken: tokens.id_token,
        audience: clientId,
      });
      const p = ticket.getPayload();
      if (!p?.email_verified || !validEmail(p.email) || !p.sub)
        throw Error("Invalid Google identity");
      let u = db.prepare("SELECT * FROM users WHERE google_sub=?").get(p.sub);
      const newAccount = !u;
      if (!u) {
        const email = p.email.toLowerCase();
        if (db.prepare("SELECT id FROM users WHERE email=?").get(email)) {
          auditReason(res, "GOOGLE_ACCOUNT_CONFLICT");
          return res.redirect("/?authError=account_exists");
        }
        u = createUser(
          email,
          cleanName(p.name) || email.split("@")[0],
          null,
          p.sub,
        );
      }
      setSession(res, u);
      auditReason(res, newAccount ? "GOOGLE_NEW_ACCOUNT" : "GOOGLE_LOGIN");
      return res.redirect("/");
    } catch {
      auditReason(res, "GOOGLE_PROVIDER_ERROR");
      return res.redirect("/?authError=google_failed");
    }
  });
  app.get("/api/tracker", requireUser, (req, res) => {
    const habits = db
      .prepare(
        "SELECT id,name,category,color FROM habits WHERE user_id=? ORDER BY created_at,rowid",
      )
      .all(req.user.id);
    const rows = db
      .prepare(
        "SELECT c.habit_id,c.day FROM completions c JOIN habits h ON h.id=c.habit_id WHERE h.user_id=?",
      )
      .all(req.user.id);
    res.json({ habits, completions: rows });
  });
  function habitFields(body) {
    const name = cleanName(body?.name),
      category = cleanName(body?.category) || "Personal",
      color = COLORS.includes(body?.color) ? body.color : "green";
    return { name, category: category.slice(0, 30), color };
  }
  app.post("/api/habits", requireUser, (req, res) => {
    const h = habitFields(req.body);
    if (!h.name) return fail(res, 400, "Enter a task name.", "INVALID_INPUT");
    if (
      db
        .prepare("SELECT count(*) AS n FROM habits WHERE user_id=?")
        .get(req.user.id).n >= 100
    )
      return fail(res, 400, "Maximum 100 tasks.", "TASK_LIMIT");
    const id = randomUUID();
    db.prepare("INSERT INTO habits VALUES(?,?,?,?,?,?)").run(
      id,
      req.user.id,
      h.name,
      h.category,
      h.color,
      Date.now(),
    );
    res.status(201).json({ habit: { id, ...h } });
  });
  app.patch("/api/habits/:id", requireUser, (req, res) => {
    const h = habitFields(req.body);
    if (!h.name)
      return fail(res, 400, "Task name is required.", "INVALID_INPUT");
    const r = db
      .prepare(
        "UPDATE habits SET name=?,category=?,color=? WHERE id=? AND user_id=?",
      )
      .run(h.name, h.category, h.color, req.params.id, req.user.id);
    if (!r.changes) return fail(res, 404, "Task not found.", "NOT_FOUND");
    res.json({ habit: { id: req.params.id, ...h } });
  });
  app.delete("/api/habits/:id", requireUser, (req, res) => {
    const r = db
      .prepare("DELETE FROM habits WHERE id=? AND user_id=?")
      .run(req.params.id, req.user.id);
    if (!r.changes) return fail(res, 404, "Task not found.", "NOT_FOUND");
    res.json({ ok: true });
  });
  app.put("/api/habits/:id/completion", requireUser, (req, res) => {
    const { day, done } = req.body ?? {};
    if (!dateOK(day) || typeof done !== "boolean")
      return fail(res, 400, "Invalid date or status.", "INVALID_INPUT");
    if (
      !db
        .prepare("SELECT id FROM habits WHERE id=? AND user_id=?")
        .get(req.params.id, req.user.id)
    )
      return fail(res, 404, "Task not found.", "NOT_FOUND");
    if (done)
      db.prepare("INSERT OR IGNORE INTO completions VALUES(?,?)").run(
        req.params.id,
        day,
      );
    else
      db.prepare("DELETE FROM completions WHERE habit_id=? AND day=?").run(
        req.params.id,
        day,
      );
    auditReason(res, done ? "COMPLETION_SET" : "COMPLETION_CLEARED");
    res.json({ done });
  });
  app.use("/api", (req, res) => fail(res, 404, "Not found.", "NOT_FOUND"));
  const dist = path.join(root, "dist");
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/.*/, (_, res) => res.sendFile(path.join(dist, "index.html")));
  }
  app.use((err, req, res, next) => {
    // An exception can embed SQL parameters, tokens or input. Never print it,
    // and never pass it to Express's default error logger.
    const status = [400, 413, 415].includes(err?.status) ? err.status : 500;
    const reason =
      status === 413
        ? "REQUEST_TOO_LARGE"
        : status === 415
          ? "UNSUPPORTED_MEDIA"
          : status === 400
            ? "INVALID_REQUEST"
            : "INTERNAL_ERROR";
    auditReason(res, reason);
    if (res.headersSent) return res.destroy();
    const message =
      status === 413
        ? "Request body too large."
        : status === 415
          ? "Unsupported media type."
          : status === 400
            ? "Invalid request."
            : "Something went wrong. Please try again.";
    return fail(res, status, message, reason);
  });
  return { app, db, audit };
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const boot = createAuditLogger();
  try {
    const port = Number(process.env.PORT || 3001);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw Error("Invalid port");
    const { app, db, audit } = createApp();
    const server = app.listen(port, () => audit.startup("STARTUP_READY", port));
    server.on("error", (error) => {
      audit.startup(
        error?.code === "EADDRINUSE"
          ? "PORT_IN_USE"
          : error?.code === "EACCES"
            ? "PORT_ACCESS_DENIED"
            : "STARTUP_FAILED",
      );
      db.close();
      process.exitCode = 1;
    });
  } catch {
    boot.startup("STARTUP_FAILED");
    process.exitCode = 1;
  }
}
