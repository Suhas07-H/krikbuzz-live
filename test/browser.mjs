import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
const server = spawn(process.execPath, ["server.ts"], {
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: "0",
    DB_PATH: ":memory:",
    NODE_ENV: "test",
    MANUAL_BALLS: "1",
    ADMIN_EMAIL: "admin@example.test",
    ADMIN_PASSWORD: "local-only-test123",
  },
});
try {
  const port = String((await once(server.stdout, "data"))[0])
    .trim()
    .split(" ")
    .pop();
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({ baseURL: "http://127.0.0.1:" + port });
    page.setDefaultTimeout(8000);
    page.on("pageerror", (err) => console.error(err));
    await page.goto("http://127.0.0.1:" + port);
    await page.locator(".row").first().waitFor();
    for (const width of [1280, 375, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      await page.screenshot({ path: "dist/check-" + width + ".png" });
      await page.getByText("Scorecard", { exact: true }).click();
      assert.equal(await page.locator("tbody tr").count(), 11);
      await page.getByText("Live match", { exact: true }).click();
    }
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await click("Sign in to predict →");
    await click("New here? Create account");
    const fill = async () => {
      await page.getByLabel("Email").fill("test@example.test");
      await page.getByLabel("Password").fill("test-only-123");
    };
    await fill();
    await page.getByLabel("Name", { exact: true }).fill("Fan");
    await click("Create account");
    await click("Sign out");
    await click("Sign in");
    await fill();
    await page.locator("form button").click();
    await page.getByText("Fan", { exact: true }).waitFor();
    await click("6–10");
    await page.getByText("Locked in · 6-10 runs").waitFor();
    await page.reload();
    await page.getByText("Locked in · 6-10 runs").waitFor();
    const login = await page.request.post("/api/auth/login", {
      data: { email: "admin@example.test", password: "local-only-test123" },
    });
    const { token } = await login.json();
    for (let i = 0; i < 11; i++) {
      const res = await page.request.post("/api/matches/demo/simulate", {
        headers: { Authorization: "Bearer " + token },
        data: { outcome: "1" },
      });
      assert.ok(res.ok());
    }
    await page.getByText("+10 pts", { exact: true }).waitFor();
    await page.getByText("Your rank #1").waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      320,
    );
    console.log(
      "Browser auth, layouts, persisted prediction and live rank passed",
    );
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
