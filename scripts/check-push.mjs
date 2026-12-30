import { spawnSync } from "node:child_process";

// This is a lightweight local safety net, not a full secret scanner.
// It checks the Git index, never the contents of an ignored .env or database.
// Never print matching secret values, raw file contents, or command stderr.

function git(args) {
  const result = spawnSync("git", args, {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    throw new Error("Git command failed. Run this check from an initialized repository with a valid index.");
  }
  return result.stdout;
}

function blockedPath(filename) {
  const parts = filename.replaceAll("\\", "/").split("/");
  const base = parts.at(-1).toLowerCase();
  if (base === ".env.example") return filename !== ".env.example";
  return (
    parts.some((part) => ["data", "node_modules", "dist", "logs", "secrets", ".secrets"].includes(part.toLowerCase())) ||
    /^\.env(?:\.|$)/i.test(base) ||
    base === ".npmrc" ||
    /^(?:client[_-]secret|credentials|service[_-]account).*\.json$/i.test(base) ||
    /\.(?:sqlite\w*(?:-[\w]+)?|db(?:-wal|-shm|-journal)?|pem|key|p12|pfx|log|zip|bak)$/i.test(base)
  );
}

const secretPatterns = [
  /GOCSPX-[a-zA-Z0-9_-]{12,}/,
  /\b\d{8,}-[a-z0-9_-]{8,}\.apps\.googleusercontent\.com\b/i,
  /\b(?:gh[pousr]_[a-zA-Z0-9]{20,}|github_pat_[a-zA-Z0-9_]{20,})\b/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /\bAIza[a-zA-Z0-9_-]{35}\b/,
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/,
];

function containsSecret(contents, filename) {
  if (secretPatterns.some((pattern) => pattern.test(contents))) return true;
  if (filename === ".env.example") {
    // OAuth example fields should be blank: no credentials, even dummy ones
    // that people might mistake for working credentials.
    return /^[ \t]*GOOGLE_CLIENT_(?:ID|SECRET)[ \t]*=[ \t]*[^\s#]/m.test(contents);
  }
  return false;
}

try {
  const files = git(["ls-files", "-z", "--cached"])
    .split("\0")
    .filter(Boolean);
  if (!files.length) {
    console.error("[FAIL] No tracked/staged files found. Stage your project source files first.");
    process.exitCode = 1;
  } else {
    const forbidden = files.filter(blockedPath);
    let detected = 0;
    for (const filename of files) {
      if (blockedPath(filename)) continue;
      const contents = git(["show", ":" + filename]);
      if (containsSecret(contents, filename)) detected++;
    }
    if (forbidden.length || detected) {
      console.error(`[FAIL] Push check blocked: ${forbidden.length} sensitive file path(s), ${detected} file(s) with possible credentials.`);
      console.error("Review the staged file list privately. Remove sensitive files from the index and rotate any exposed real secrets. No values were printed.");
      process.exitCode = 1;
    } else {
      console.log(`[PASS] Checked ${files.length} tracked/staged files. No blocked filenames or recognized secret patterns found.`);
      console.log("This does not inspect prior commit contents or guarantee that every possible secret is detected.");
    }
  }
} catch {
  console.error("[FAIL] Push check could not complete. Verify the repository and index; do not push until this passes.");
  process.exitCode = 1;
}
