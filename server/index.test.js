import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./index.js";
test("accounts, sessions, cross-account isolation, date toggling and task lifecycle", async () => {
  const origin = "http://localhost:5173";
  const { app, db } = createApp({
    origin,
    dbPath: ":memory:",
    googleClientId: "",
    googleClientSecret: "",
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = "http://127.0.0.1:" + server.address().port;
  async function req(
    path,
    { method = "GET", body, cookie, sendOrigin = true } = {},
  ) {
    const res = await fetch(base + "/api" + path, {
      method,
      headers: {
        ...(sendOrigin ? { Origin: origin } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return {
      status: res.status,
      data: await res.json(),
      cookie: res.headers.get("set-cookie")?.split(";")[0],
    };
  }
  try {
    assert.equal((await req("/tracker")).status, 401);
    assert.equal((await req("/session")).data.googleEnabled, false);
    const a = await req("/auth/register", {
      method: "POST",
      body: {
        name: "Romit",
        email: "romit@example.test",
        password: "correct horse battery",
      },
    });
    assert.equal(a.status, 201);
    assert.ok(a.cookie);
    const ac = a.cookie;
    assert.ok(!a.data.user.password_hash);
    assert.equal(
      (
        await req("/auth/register", {
          method: "POST",
          body: {
            name: "Duplicate",
            email: "ROMIT@example.test",
            password: "correct horse battery",
          },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await req("/auth/login", {
          method: "POST",
          body: { email: "romit@example.test", password: "wrong password" },
        })
      ).status,
      401,
    );
    const logged = await req("/auth/login", {
      method: "POST",
      body: { email: "romit@example.test", password: "correct horse battery" },
    });
    assert.equal(logged.status, 200);
    assert.equal(logged.data.user.id, a.data.user.id);
    const b = await req("/auth/register", {
      method: "POST",
      body: {
        name: "Second",
        email: "second@example.test",
        password: "another long password",
      },
    });
    assert.equal(b.status, 201);
    const bc = b.cookie;
    const tasks = await req("/tracker", { cookie: ac });
    assert.equal(tasks.data.habits.length, 5);
    const created = await req("/habits", {
      method: "POST",
      cookie: ac,
      body: { name: "DSA 3 problems", category: "Study", color: "blue" },
    });
    assert.equal(created.status, 201);
    const id = created.data.habit.id;
    assert.equal(
      (
        await req("/habits/" + id + "/completion", {
          method: "PUT",
          cookie: bc,
          body: { day: "2027-01-01", done: true },
        })
      ).status,
      404,
    );
    assert.equal(
      (await req("/habits/" + id, { method: "DELETE", cookie: bc })).status,
      404,
    );
    assert.equal(
      (
        await req("/habits/" + id + "/completion", {
          method: "PUT",
          cookie: ac,
          body: { day: "2027-02-29", done: true },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await req("/habits/" + id + "/completion", {
          method: "PUT",
          cookie: ac,
          body: { day: "2028-02-29", done: true },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await req("/habits/" + id + "/completion", {
          method: "PUT",
          cookie: ac,
          body: { day: "2027-01-31", done: true },
          sendOrigin: false,
        })
      ).status,
      403,
    );
    for (const day of ["2027-01-31", "2027-12-31"]) {
      assert.equal(
        (
          await req("/habits/" + id + "/completion", {
            method: "PUT",
            cookie: ac,
            body: { day, done: true },
          })
        ).status,
        200,
      );
    }
    assert.equal(
      (
        await req("/habits/" + id + "/completion", {
          method: "PUT",
          cookie: ac,
          body: { day: "2027-01-31", done: true },
        })
      ).status,
      200,
    );
    assert.equal(
      (await req("/tracker", { cookie: ac })).data.completions.length,
      3,
    );
    assert.equal(
      (await req("/tracker", { cookie: bc })).data.completions.length,
      0,
    );
    assert.equal(
      (
        await req("/habits/" + id, {
          method: "PATCH",
          cookie: ac,
          body: { name: "DSA 2 problems", color: "green", category: "Study" },
        })
      ).status,
      200,
    );
    assert.equal(
      (await req("/tracker", { cookie: ac })).data.completions.length,
      3,
    );
    assert.equal(
      (
        await req("/habits/" + id + "/completion", {
          method: "PUT",
          cookie: ac,
          body: { day: "2027-01-31", done: false },
        })
      ).status,
      200,
    );
    assert.equal(
      (await req("/tracker", { cookie: ac })).data.completions.length,
      2,
    );
    assert.equal(
      (await req("/habits/" + id, { method: "DELETE", cookie: ac })).status,
      200,
    );
    assert.equal(
      (await req("/tracker", { cookie: ac })).data.completions.length,
      0,
    );
    assert.equal(
      (await req("/auth/logout", { method: "POST", cookie: ac, body: {} }))
        .status,
      200,
    );
    assert.equal((await req("/tracker", { cookie: ac })).status, 401);
    assert.equal(
      (await req("/tracker", { cookie: logged.cookie })).status,
      200,
    );
    assert.equal((await req("/tracker", { cookie: bc })).status, 200);
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
  }
});

test("Google authorization starts with PKCE and state; bad callback is rejected", async () => {
  const { app, db } = createApp({
    origin: "http://localhost:5173",
    dbPath: ":memory:",
    googleClientId: "test-client-id",
    googleClientSecret: "test-secret",
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    const start = await fetch(base + "/api/auth/google", {
      redirect: "manual",
    });
    assert.equal(start.status, 302);
    const redirect = new URL(start.headers.get("location"));
    assert.equal(redirect.hostname, "accounts.google.com");
    assert.equal(
      redirect.searchParams.get("redirect_uri"),
      "http://localhost:5173/api/auth/google/callback",
    );
    assert.equal(redirect.searchParams.get("code_challenge_method"), "S256");
    assert.ok(redirect.searchParams.get("code_challenge"));
    assert.ok(redirect.searchParams.get("state"));
    assert.ok(start.headers.get("set-cookie").includes("dg_oauth_state"));
    const callback = await fetch(
      base + "/api/auth/google/callback?state=wrong&code=fake",
      { redirect: "manual" },
    );
    assert.equal(callback.status, 302);
    assert.equal(callback.headers.get("location"), "/?authError=google_failed");
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
  }
});
