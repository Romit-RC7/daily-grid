const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const COLORS = ["green", "blue", "purple", "orange", "pink", "slate"];
const CATEGORIES = ["Study", "Work", "Health", "Personal", "Other"];
const pad = (x) => String(x).padStart(2, "0");
const dateKey = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const now = new Date();
const defaultYear = Math.max(2027, now.getFullYear());
const defaultMonth = defaultYear === now.getFullYear() ? now.getMonth() : 0;
const dateToday = dateKey(now.getFullYear(), now.getMonth(), now.getDate());
const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
const googleErrors = {
  google_not_configured: "Google sign-in is not configured on this server yet.",
  google_failed: "Google sign-in was cancelled or failed. Please try again.",
  account_exists:
    "This email already has a password account. Sign in with that password instead.",
};
async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
    credentials: "same-origin",
  });
  let data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const requestId = res.headers?.get("X-Request-ID");
    const reference =
      res.status >= 500 && /^[a-f0-9-]{36}$/i.test(requestId ?? "")
        ? " Support reference: " + requestId + "."
        : "";
    throw Error(
      (data.error ||
        "Unable to connect to the server. Make sure the backend is running.") +
        reference,
    );
  }
  return data;
}
const post = (path, body, method = "POST") =>
  api(path, { method, body: JSON.stringify(body) });

export {
  MONTHS,
  COLORS,
  CATEGORIES,
  pad,
  dateKey,
  daysIn,
  defaultYear,
  defaultMonth,
  dateToday,
  pct,
  googleErrors,
  api,
  post,
};
