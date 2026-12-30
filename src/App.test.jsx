import React from "react";
import { test, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
test("React sign-up, task add, click/un-click, months, and logout", async () => {
  vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
  const { App } = await import("./main.jsx");
  vi.useRealTimers();
  let user = null,
    account = null,
    habits = [
      {
        id: "dsa",
        name: "DSA · 2 problems",
        category: "Study",
        color: "green",
      },
    ],
    completions = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, opts = {}) => {
      const body = opts.body ? JSON.parse(opts.body) : {};
      let payload;
      if (url === "/api/session") payload = { user, googleEnabled: false };
      else if (url === "/api/auth/register") {
        user = { id: "u", name: body.name, email: body.email };
        account = { ...user, password: body.password };
        payload = { user };
      } else if (url === "/api/auth/login") {
        if (
          body.email !== account?.email ||
          body.password !== account?.password
        )
          return {
            ok: false,
            status: 401,
            json: async () => ({ error: "Invalid email or password." }),
          };
        user = { id: account.id, name: account.name, email: account.email };
        payload = { user };
      } else if (url === "/api/tracker") payload = { habits, completions };
      else if (url === "/api/habits") {
        const habit = { id: "new", ...body };
        habits = [...habits, habit];
        payload = { habit };
      } else if (url.includes("/completion")) {
        const id = url.split("/")[3];
        completions = completions.filter(
          (c) => !(c.habit_id === id && c.day === body.day),
        );
        if (body.done) completions.push({ habit_id: id, day: body.day });
        payload = { done: body.done };
      } else if (url === "/api/auth/logout") {
        user = null;
        payload = { ok: true };
      } else throw Error("Unexpected request " + url);
      return { ok: true, json: async () => payload };
    }),
  );
  const u = userEvent.setup();
  render(<App />);
  await screen.findByRole("heading", { name: "Welcome back" });
  await u.click(
    screen.getByRole("button", { name: "Create account", exact: true }),
  );
  await u.type(screen.getByLabelText("Full name"), "Romit Test");
  await u.type(screen.getByLabelText("Email address"), "test@example.test");
  await u.type(
    screen.getByLabelText("Password", { exact: true }),
    "long secure password",
  );
  await u.click(
    screen.getByRole("button", { name: "Create account", exact: true }),
  );
  await screen.findByRole("heading", { name: /January 2027/ });
  await u.click(
    await screen.findByRole("button", {
      name: "DSA · 2 problems, January 1, not completed",
    }),
  );
  expect(
    await screen.findByRole("button", {
      name: "DSA · 2 problems, January 1, completed",
    }),
  ).toBeTruthy();
  await u.click(
    screen.getByRole("button", {
      name: "DSA · 2 problems, January 1, completed",
    }),
  );
  expect(
    await screen.findByRole("button", {
      name: "DSA · 2 problems, January 1, not completed",
    }),
  ).toBeTruthy();
  await u.click(screen.getByRole("button", { name: "New task" }));
  const dialog = screen.getByRole("dialog");
  await u.type(
    within(dialog).getByRole("textbox", { name: "Task name" }),
    "Wireshark practice",
  );
  await u.click(within(dialog).getByRole("button", { name: "Add to tracker" }));
  expect(
    await screen.findByText("Wireshark practice", { exact: true }),
  ).toBeTruthy();
  await u.click(screen.getByRole("button", { name: "February", exact: true }));
  expect(
    await screen.findByRole("heading", { name: "February 2027" }),
  ).toBeTruthy();
  expect(screen.getByText("Wireshark practice", { exact: true })).toBeTruthy();
  expect(
    screen.queryByRole("button", {
      name: "Wireshark practice, February 29, not completed",
    }),
  ).toBeNull();
  await u.click(screen.getByRole("button", { name: "Year overview" }));
  expect(
    await screen.findByRole("heading", { name: "2027 overview" }),
  ).toBeTruthy();
  await u.click(
    screen.getAllByRole("button", { name: "Log out", exact: true })[0],
  );
  expect(
    await screen.findByRole("heading", { name: "Welcome back" }),
  ).toBeTruthy();
  await u.type(screen.getByLabelText("Email address"), "test@example.test");
  await u.type(
    screen.getByLabelText("Password", { exact: true }),
    "wrong password",
  );
  await u.click(screen.getByRole("button", { name: "Sign in", exact: true }));
  expect(await screen.findByText("Invalid email or password.")).toBeTruthy();
  await u.clear(screen.getByLabelText("Password", { exact: true }));
  await u.type(
    screen.getByLabelText("Password", { exact: true }),
    "long secure password",
  );
  await u.click(screen.getByRole("button", { name: "Sign in", exact: true }));
  expect(
    await screen.findByRole("heading", { name: /January 2027/ }),
  ).toBeTruthy();
  expect(
    await screen.findByText("Wireshark practice", { exact: true }),
  ).toBeTruthy();
}, 30000);
