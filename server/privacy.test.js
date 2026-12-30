import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "./index.js";

test("email login survives restarts and private data never enters app logs", async () => {
  const origin = "http://localhost:5173";
  const dir = mkdtempSync(path.join(tmpdir(), "daily-grid-privacy-"));
  const dbPath = path.join(dir, "test.sqlite");
  const logs = [];
  const email = "private-sentinel-email@example.test";
  const password = "PRIVATE_PASSWORD_SENTINEL";
  const name = "PRIVATE_NAME_SENTINEL\nFORGED ADMIN LOG";
  const task = "PRIVATE_TASK_SENTINEL\nFORGED TASK LOG";
  const oauthCode = "PRIVATE_OAUTH_CODE_SENTINEL";
  const oauthState = "PRIVATE_OAUTH_STATE_SENTINEL";
  const clientId = "PRIVATE_CLIENT_ID_SENTINEL";
  const clientSecret = "PRIVATE_CLIENT_SECRET_SENTINEL";
  const fakeIP = "198.51.100.79";
  const fakeRequestId = "PRIVATE_REQUEST_ID_SENTINEL";
  const sentinels = [
    email,
    password,
    "PRIVATE_NAME_SENTINEL",
    "FORGED ADMIN LOG",
    "PRIVATE_TASK_SENTINEL",
    "FORGED TASK LOG",
    oauthCode,
    oauthState,
    clientId,
    clientSecret,
    fakeIP,
    fakeRequestId,
    dir,
  ];
  let running;
  async function start() {
    const result = createApp({
      origin,
      dbPath,
      googleClientId: clientId,
      googleClientSecret: clientSecret,
      logSink: (line) => logs.push(line),
    });
    const server = result.app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    running = {
      ...result,
      server,
      base: "http://127.0.0.1:" + server.address().port,
    };
  }
  async function stop() {
    if (!running) return;
    const current = running;
    running = undefined;
    await new Promise((resolve) => current.server.close(resolve));
    current.db.close();
  }
  async function req(
    url,
    { method = "GET", body, raw, cookie, badOrigin = false } = {},
  ) {
    const res = await fetch(running.base + url, {
      method,
      redirect: "manual",
      headers: {
        Origin: badOrigin ? "https://private-origin-sentinel.example" : origin,
        "X-Forwarded-For": fakeIP,
        "X-Request-ID": fakeRequestId,
        ...(body !== undefined || raw !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(raw !== undefined
        ? { body: raw }
        : body !== undefined
          ? { body: JSON.stringify(body) }
          : {}),
    });
    const requestId = res.headers.get("x-request-id");
    assert.match(requestId, /^[\da-f-]{36}$/);
    assert.notEqual(requestId, fakeRequestId);
    const data = await res.json().catch(() => ({}));
    return {
      status: res.status,
      data,
      requestId,
      cookie: res.headers.get("set-cookie")?.split(";")[0],
    };
  }
  try {
    await start();
    assert.equal((await req("/api/session")).data.googleEnabled, true);
    const reg = await req("/api/auth/register", {
      method: "POST",
      body: { email: " " + email.toUpperCase() + " ", password, name },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.email, email);
    sentinels.push(reg.data.user.id, reg.cookie.split("=")[1]);
    const hash = running.db
      .prepare("SELECT password_hash FROM users WHERE id=?")
      .get(reg.data.user.id).password_hash;
    assert.notEqual(hash, password);
    sentinels.push(hash);
    assert.equal(
      (
        await req("/api/auth/logout", {
          method: "POST",
          cookie: reg.cookie,
          body: {},
        })
      ).status,
      200,
    );
    assert.equal(
      (await req("/api/tracker", { cookie: reg.cookie })).status,
      401,
    );
    await stop();
    await start();
    const wrong = await req("/api/auth/login", {
      method: "POST",
      body: { email, password: "PRIVATE_WRONG_PASSWORD_SENTINEL" },
    });
    assert.equal(wrong.status, 401);
    const unknown = await req("/api/auth/login", {
      method: "POST",
      body: { email: "PRIVATE_UNKNOWN_EMAIL@example.test", password },
    });
    assert.equal(unknown.status, 401);
    assert.deepEqual(unknown.data, wrong.data);
    sentinels.push(
      "PRIVATE_WRONG_PASSWORD_SENTINEL",
      "PRIVATE_UNKNOWN_EMAIL@example.test",
    );
    const login = await req("/api/auth/login", {
      method: "POST",
      body: { email: " " + email.toUpperCase() + " ", password },
    });
    assert.equal(login.status, 200);
    assert.equal(login.data.user.id, reg.data.user.id);
    const cookie = login.cookie;
    sentinels.push(cookie.split("=")[1]);
    assert.equal(
      (await req("/api/session", { cookie })).data.user.id,
      reg.data.user.id,
    );
    const add = await req("/api/habits", {
      method: "POST",
      cookie,
      body: { name: task, category: "PRIVATE_CATEGORY_SENTINEL" },
    });
    assert.equal(add.status, 201);
    const id = add.data.habit.id;
    sentinels.push(id, "PRIVATE_CATEGORY_SENTINEL");
    const update = await req("/api/habits/" + id, {
      method: "PATCH",
      cookie,
      body: { name: "PRIVATE_EDIT_SENTINEL" },
    });
    assert.equal(update.status, 200);
    sentinels.push("PRIVATE_EDIT_SENTINEL", "2027-06-17");
    assert.equal(
      (
        await req("/api/habits/" + id + "/completion", {
          method: "PUT",
          cookie,
          body: { day: "2027-06-17", done: true },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await req("/api/habits/" + id + "/completion", {
          method: "PUT",
          cookie,
          body: { day: "2027-06-17", done: false },
        })
      ).status,
      200,
    );
    assert.equal((await req("/api/tracker", { cookie })).status, 200);
    assert.equal(
      (await req("/api/habits/" + id, { method: "DELETE", cookie })).status,
      200,
    );
    assert.equal(
      (
        await req("/api/auth/login", {
          method: "POST",
          badOrigin: true,
          body: { email, password },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await req("/api/auth/login", {
          method: "POST",
          raw: '{"password":"PRIVATE_MALFORMED_SENTINEL"',
        })
      ).status,
      400,
    );
    sentinels.push("PRIVATE_MALFORMED_SENTINEL");
    assert.equal(
      (
        await req("/api/habits", {
          method: "POST",
          cookie,
          body: { name: "PRIVATE_OVERSIZE_SENTINEL" + "X".repeat(40000) },
        })
      ).status,
      413,
    );
    sentinels.push("PRIVATE_OVERSIZE_SENTINEL");
    assert.equal(
      (await req("/api/PRIVATE_PATH_SENTINEL?token=PRIVATE_QUERY_SENTINEL"))
        .status,
      404,
    );
    sentinels.push(
      "PRIVATE_PATH_SENTINEL",
      "PRIVATE_QUERY_SENTINEL",
      "private-origin-sentinel.example",
    );
    assert.equal(
      (
        await req(
          "/api/auth/google/callback?code=" +
            oauthCode +
            "&state=" +
            oauthState,
        )
      ).status,
      302,
    );
    // Force a database exception; its raw exception must not be logged.
    running.db.exec("DROP INDEX IF EXISTS habits_user");
    running.db.exec("DROP TABLE IF EXISTS completions");
    assert.equal((await req("/api/tracker", { cookie })).status, 500);

    const output = logs.join("\n");
    for (const expected of [
      "Account registered successfully",
      "Login successful",
      "Login failed: invalid credentials",
      "Logout successful",
      "Tracker loaded successfully",
      "Task added successfully",
      "Task updated successfully",
      "Task marked complete",
      "Task marked incomplete",
      "Task deleted successfully",
      "origin not allowed",
      "Request body too large",
      "invalid callback or state",
      "Operation failed: internal server error",
    ])
      assert.ok(output.includes(expected), "Missing log: " + expected);
    assert.ok(output.includes("request=" + login.requestId));
    for (const value of sentinels) {
      assert.ok(
        !output.toLowerCase().includes(value.toLowerCase()),
        "Private sentinel appeared in logs",
      );
    }
    assert.ok(!output.includes("no such table"));
    assert.ok(
      logs.every((line) => !line.includes("\n") && !line.includes("\r")),
    );
  } finally {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("logging failure does not stop normal registration or login", async () => {
  const { app, db } = createApp({
    origin: "http://localhost:5173",
    dbPath: ":memory:",
    googleClientId: "",
    googleClientSecret: "",
    logSink: () => {
      throw Error("simulated log sink failure");
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    const url = "http://127.0.0.1:" + server.address().port + "/api/auth/";
    const headers = {
      "Content-Type": "application/json",
      Origin: "http://localhost:5173",
    };
    const body = JSON.stringify({
      name: "Test",
      email: "test@example.test",
      password: "random test password",
    });
    assert.equal(
      (await fetch(url + "register", { method: "POST", headers, body })).status,
      201,
    );
    assert.equal(
      (await fetch(url + "login", { method: "POST", headers, body })).status,
      200,
    );
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
  }
});
