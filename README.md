# Daily Grid

An Excel-inspired full-stack habit tracker built with React and Node.js. Daily Grid turns recurring tasks into a simple, clickable monthly sheet, with a yearly overview and persistent progress for each account.

## Features

- January–December calendar sheets with accurate month lengths and leap-year support.
- Daily completion checkmarks for every recurring task.
- Add, edit, delete, and search custom habits.
- Monthly completion statistics, best active streaks, daily activity chart, and annual overview.
- CSV export of the selected month.
- Email/password registration, sign-in, and logout.
- Optional **Continue with Google** using OAuth 2.0 authorization code flow and PKCE.
- Per-account SQLite storage and privacy-safe terminal diagnostics.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite, Lucide icons, responsive CSS |
| Backend | Node.js, Express 5 |
| Database | SQLite via `node:sqlite` |
| Authentication | Server-side scrypt password hashing, HttpOnly session cookies, Google OAuth 2.0 |
| Testing | Node test runner, Vitest, React Testing Library |
| CI | GitHub Actions |

## Getting started

**Prerequisites:** Node.js 22.13+ (24 LTS recommended), npm, Git.

Clone the repository, open the project folder in VS Code, and run these commands in PowerShell:

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

Open **http://localhost:5173**. Vite proxies requests to the Express backend at port 3001.

Create an email/password account to get started; the five starter tasks are editable. The SQLite database is created automatically at `data/daily-grid.sqlite`.

### Environment variables

| Variable | Local default / purpose |
| --- | --- |
| `PORT` | `3001` — backend port |
| `APP_ORIGIN` | `http://localhost:5173` — frontend origin and OAuth redirect base |
| `DB_PATH` | `./data/daily-grid.sqlite` — persistent SQLite database |
| `GOOGLE_CLIENT_ID` | Optional Google OAuth web client ID |
| `GOOGLE_CLIENT_SECRET` | Optional Google OAuth web client secret (server-only) |

Keep `.env` private. Commit only the blank `.env.example`. Do not commit a real database, Google client credential JSON, private keys, or logs.

## Google OAuth setup (optional)

Email/password login works without Google credentials. To enable **Continue with Google**:

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/) and configure Google Auth Platform branding and audience.
2. Create an OAuth client of type **Web application**. If testing, add your Google account to the test audience as applicable.
3. Register this authorized redirect URI:

   ```text
   http://localhost:5173/api/auth/google/callback
   ```

4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in your local `.env`. Restart the backend.

Use the exact `APP_ORIGIN` in your browser. A different hostname or port requires corresponding configuration. When deployed, add the actual HTTPS production callback URL to your Google OAuth client.

Accounts created via Google and accounts created via email/password are not automatically linked. Use the sign-in method used during registration.

## Architecture

```text
React/Vite UI
    |
    | same-origin API requests through Vite proxy
    v
Express API
    |-- email/password authentication
    |-- Google OAuth authorization and callback
    |-- session & ownership checks
    |-- privacy-safe request diagnostics
    v
SQLite database
    |-- users and hashed session tokens
    |-- recurring habits
    |-- date-specific completions
```

## Project structure

```text
daily-grid/
├── src/
│   ├── components/       # React interface
│   ├── lib.js            # API client and calendar utilities
│   ├── main.jsx
│   ├── styles.css
│   └── App.test.jsx
├── server/
│   ├── index.js          # Express API, SQLite, authentication
│   ├── audit.js          # Fixed-message privacy-safe logger
│   ├── index.test.js     # API integration tests
│   └── privacy.test.js   # Login and log privacy tests
├── scripts/
│   └── check-push.mjs    # Git index safety check
├── .github/workflows/
│   └── ci.yml
├── .env.example
├── .gitignore
├── package.json
└── vite.config.js
```

## Privacy and security

The application uses server-side scrypt with random salts, cryptographically random session tokens stored as SHA-256 hashes, HttpOnly SameSite cookies (Secure on HTTPS), origin checks for state-changing requests, OAuth state and PKCE, input validation, authentication rate limits and per-user database checks.

Terminal records allowlisted operation names, outcomes, timestamps, HTTP statuses, durations and fresh random per-request IDs. It does not intentionally record credentials, email addresses, account/session/task IDs, Google OAuth codes or tokens, raw request bodies/headers/URLs, task content, or raw provider/database exceptions. Vite proxy errors are sanitized to avoid exposing OAuth callback URLs.

Example diagnostic messages:

```text
[INFO] AUTH_REGISTER | Account registered successfully | HTTP 201
[INFO] AUTH_LOGIN | Login successful | HTTP 200
[WARN] AUTH_LOGIN | Login failed: invalid credentials | HTTP 401
[INFO] TASK_COMPLETION | Task marked complete | HTTP 200
[INFO] AUTH_LOGOUT | Logout successful | HTTP 200
```

Logs still contain operation timing and should remain private. Configure production reverse-proxy and platform logs to exclude sensitive fields, and avoid verbose OAuth or HTTP debug logging with real user traffic.

## Tests and build

```powershell
npm run test:all
npm run build
```

The API suite tests registration, password login after restart, session invalidation, account isolation, date validation, task lifecycle, OAuth redirect/state handling and privacy-safe logging. React interaction tests use jsdom with a mocked API, not a live browser or a real Google account.

Before committing new source, stage the intended files and run:

```powershell
node scripts/check-push.mjs
```

The check scans the Git index for blocked paths and several common secret formats. It is a safety net, not a comprehensive secret scanner or a review of previous commits. Always review staged changes and any existing Git history. GitHub Actions also runs the check, API tests, UI tests and build on pushes and pull requests to `main`.

## Deployment

For a production deployment, build the React app with `npm run build`, host the Express server with a persistent writable SQLite volume, set `NODE_ENV=production`, `APP_ORIGIN=https://YOUR-DOMAIN`, and private runtime OAuth variables, and use `npm start`. Register the HTTPS callback URL with Google. Configure HTTPS, backups, trusted proxies, rate limiting and private log retention before sharing with real users.

**Project status:** learning/portfolio MVP. Email verification, password recovery, MFA, account linking and account deletion are not yet implemented. Live Google OAuth depends on your own credentials. No production security audit or live-hosting guarantee is claimed.

## Author

Romit Chaudhuri · [GitHub](https://github.com/Romit-RC7)
