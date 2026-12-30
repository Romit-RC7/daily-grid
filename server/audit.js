import { randomUUID } from "node:crypto";

// Fixed event names and descriptions. Do not pass request data or exceptions to
// this logger. In particular, don't log raw URL paths, query strings or headers.
const operations = [
  ["GET", /^\/api\/session\/?$/i, "SESSION_CHECK", "Session checked"],
  [
    "POST",
    /^\/api\/auth\/register\/?$/i,
    "AUTH_REGISTER",
    "Account registered successfully",
  ],
  ["POST", /^\/api\/auth\/login\/?$/i, "AUTH_LOGIN", "Login successful"],
  ["POST", /^\/api\/auth\/logout\/?$/i, "AUTH_LOGOUT", "Logout successful"],
  [
    "GET",
    /^\/api\/auth\/google\/?$/i,
    "GOOGLE_OAUTH_START",
    "Google sign-in redirect started",
  ],
  [
    "GET",
    /^\/api\/auth\/google\/callback\/?$/i,
    "GOOGLE_OAUTH_CALLBACK",
    "Google sign-in successful",
  ],
  [
    "GET",
    /^\/api\/tracker\/?$/i,
    "TRACKER_LOAD",
    "Tracker loaded successfully",
  ],
  ["POST", /^\/api\/habits\/?$/i, "TASK_CREATE", "Task added successfully"],
  [
    "PATCH",
    /^\/api\/habits\/[^/]+\/?$/i,
    "TASK_UPDATE",
    "Task updated successfully",
  ],
  [
    "DELETE",
    /^\/api\/habits\/[^/]+\/?$/i,
    "TASK_DELETE",
    "Task deleted successfully",
  ],
  [
    "PUT",
    /^\/api\/habits\/[^/]+\/completion\/?$/i,
    "TASK_COMPLETION",
    "Task completion saved",
  ],
];

const reasons = Object.freeze({
  INVALID_INPUT: ["WARN", "Input validation failed"],
  INVALID_CREDENTIALS: ["WARN", "Login failed: invalid credentials"],
  ACCOUNT_UNAVAILABLE: ["WARN", "Registration failed: account unavailable"],
  AUTH_REQUIRED: ["WARN", "Authentication required"],
  ORIGIN_BLOCKED: ["WARN", "Request blocked: origin not allowed"],
  RATE_LIMITED: ["WARN", "Request blocked: authentication rate limit"],
  NOT_FOUND: ["WARN", "Requested resource not found"],
  TASK_LIMIT: ["WARN", "Task limit reached"],
  INVALID_REQUEST: ["WARN", "Invalid request"],
  REQUEST_TOO_LARGE: ["WARN", "Request body too large"],
  UNSUPPORTED_MEDIA: ["WARN", "Unsupported request encoding or media type"],
  INTERNAL_ERROR: ["ERROR", "Operation failed: internal server error"],
  GOOGLE_UNCONFIGURED: ["WARN", "Google OAuth not configured"],
  GOOGLE_CANCELLED: ["WARN", "Google sign-in cancelled or denied"],
  GOOGLE_CALLBACK_INVALID: [
    "WARN",
    "Google sign-in rejected: invalid callback or state",
  ],
  GOOGLE_ACCOUNT_CONFLICT: [
    "WARN",
    "Google sign-in rejected: account already registered",
  ],
  GOOGLE_PROVIDER_ERROR: [
    "ERROR",
    "Google sign-in failed: provider verification or server error",
  ],
  GOOGLE_NEW_ACCOUNT: ["INFO", "Google account registered and signed in"],
  GOOGLE_LOGIN: ["INFO", "Google sign-in successful"],
  SESSION_ACTIVE: ["INFO", "Session check: authenticated"],
  SESSION_GUEST: ["INFO", "Session check: not authenticated"],
  COMPLETION_SET: ["INFO", "Task marked complete"],
  COMPLETION_CLEARED: ["INFO", "Task marked incomplete"],
  STARTUP_DATABASE: ["INFO", "Database initialized successfully"],
  STARTUP_GOOGLE_ENABLED: ["INFO", "Google OAuth configured"],
  STARTUP_GOOGLE_DISABLED: [
    "INFO",
    "Google OAuth not configured; email/password login available",
  ],
  STARTUP_READY: ["INFO", "Backend server started"],
  STARTUP_FAILED: [
    "ERROR",
    "Backend startup failed; check environment configuration and database permissions",
  ],
  PORT_IN_USE: ["ERROR", "Backend startup failed: port already in use"],
  PORT_ACCESS_DENIED: ["ERROR", "Backend startup failed: port access denied"],
  REQUEST_ABORTED: ["WARN", "Request ended before a response completed"],
});

const knownReason = (code) =>
  typeof code === "string" && Object.hasOwn(reasons, code)
    ? reasons[code]
    : null;

export function auditReason(res, code) {
  if (knownReason(code)) res.locals.auditReason = code;
}

export function createAuditLogger(
  sink = (line, level) => {
    if (level === "ERROR") console.error(line);
    else if (level === "WARN") console.warn(line);
    else console.log(line);
  },
) {
  function write(level, event, description, meta = {}) {
    // Every string is from the fixed definitions above, with system-generated
    // timestamp and request ID; only bounded numeric metadata is added.
    const details = [
      Number.isInteger(meta.status) ? `HTTP ${meta.status}` : "",
      Number.isFinite(meta.duration)
        ? `${Math.max(0, Math.round(meta.duration))}ms`
        : "",
      meta.requestId ? `request=${meta.requestId}` : "",
      meta.reason ? `reason=${meta.reason}` : "",
      Number.isInteger(meta.port) && meta.port > 0 && meta.port <= 65535
        ? `port=${meta.port}`
        : "",
    ].filter(Boolean);
    try {
      sink(
        `[${new Date().toISOString()}] [${level}] ${event} | ${description}${details.length ? " | " + details.join(" | ") : ""}`,
        level,
      );
    } catch {
      // A failed log sink must not stop account or tracker operations.
    }
  }

  function startup(code, port) {
    const entry = knownReason(code);
    if (entry && (code.startsWith("STARTUP_") || code.startsWith("PORT_")))
      write(entry[0], "SYSTEM", entry[1], { port, reason: code });
  }

  function middleware(req, res, next) {
    const pathname = req.path;
    if (!/^\/api(?:\/|$)/i.test(pathname)) return next();
    const matched = operations.find(
      ([method, pattern]) => req.method === method && pattern.test(pathname),
    );
    const event = matched?.[2] ?? "API_REQUEST";
    const description = matched?.[3] ?? "API request completed";
    // Do not reuse a supplied correlation header or generate an identifier from
    // any user, session, device or address. This ID applies to one request only.
    const requestId = randomUUID();
    const start = performance.now();
    res.set("X-Request-ID", requestId);
    let recorded = false;
    const finish = (aborted = false) => {
      if (recorded) return;
      recorded = true;
      const status = res.statusCode;
      const code = aborted ? "REQUEST_ABORTED" : res.locals.auditReason;
      const fallback =
        status >= 500
          ? "INTERNAL_ERROR"
          : status === 401
            ? "AUTH_REQUIRED"
            : status === 404
              ? "NOT_FOUND"
              : status === 429
                ? "RATE_LIMITED"
                : status >= 400
                  ? "INVALID_REQUEST"
                  : null;
      const safeCode = knownReason(code) ? code : fallback;
      const entry = knownReason(safeCode);
      let level = entry?.[0] ?? "INFO";
      let message = entry?.[1] ?? description;
      // A failure must never display a success message, even if a handler
      // marked a success before a later exception.
      if (!aborted && status >= 500) {
        level = "ERROR";
        message = reasons.INTERNAL_ERROR[1];
      } else if (!aborted && status >= 400 && level === "INFO") {
        level = "WARN";
        message = "Operation rejected";
      }
      write(level, event, message, {
        status: aborted && !res.headersSent ? undefined : status,
        duration: performance.now() - start,
        requestId,
        reason: !aborted && status >= 500 ? "INTERNAL_ERROR" : safeCode,
      });
    };
    res.once("finish", () => finish());
    res.once("close", () => {
      if (!res.writableFinished) finish(true);
    });
    next();
  }

  return { middleware, startup };
}
