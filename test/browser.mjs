import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
const server = spawn(process.execPath, ["server.ts"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: "0", DB_PATH: ":memory:" },
});
try {
  const port = String((await once(server.stdout, "data"))[0])
    .trim()
    .split(" ")
    .pop();
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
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
    await click("Sign in");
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
    console.log("Browser signup, logout, login and layouts passed");
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
