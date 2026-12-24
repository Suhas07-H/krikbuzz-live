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
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.route("**/api/matches", (route) => route.abort(), { times: 1 });
    await page.goto("http://127.0.0.1:" + port);
    await page.getByText("Connection lost. Retrying…").waitFor();
    await page.locator(".row").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1280, 900, 781, 600, 375, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      await page.screenshot({
        path: "playwright-report/check-" + width + ".png",
      });
      await page.getByText("Scorecard", { exact: true }).click();
      assert.equal(await page.locator("tbody tr").count(), 11);
      await page.getByText("Live match", { exact: true }).click();
    }
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await click("Wickets");
    await page.getByText(/No wickets/).waitFor();
    await click("All");
    await page.route("**/api/matches/demo/timeline", (route) => route.abort(), {
      times: 1,
    });
    await click("Match replay");
    await click("Retry loading match history");
    await page.getByText("Ball 1 of 1").waitFor();
    await click("Return to live");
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
    await click("Match replay");
    await page.getByLabel("Replay delivery").focus();
    await page.keyboard.press("Home");
    await page.getByText("Ball 1 of 12").waitFor();
    await page.keyboard.press("ArrowRight");
    await page.getByText("Ball 2 of 12").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".timeline").waitFor({ state: "detached" });
    await click("Switch to dark mode");
    await page.reload();
    await page.getByRole("button", { name: "Switch to light mode" }).waitFor();
    await page.locator(".row").first().waitFor();
    await page.screenshot({ path: "playwright-report/night.png" });
    await page.setViewportSize({ width: 1366, height: 980 });
    await page.screenshot({ path: "playwright-report/full.png" });
    await click("Match replay");
    await page.getByLabel("Replay delivery").waitFor();
    await page.screenshot({ path: "playwright-report/timeline.png" });
    await click("Return to live");
    await click("Switch to light mode");
    await page.screenshot({ path: "playwright-report/day.png" });
    await page.setViewportSize({ width: 320, height: 900 });
    await click("Ask");
    await click("Who is the top scorer?");
    await page
      .locator(".ask article strong")
      .first()
      .waitFor({ timeout: 16000 });
    assert.match(
      await page.locator(".ask article strong").first().innerText(),
      /6 runs/,
    );
    if (process.env.TEST_LIVE_AI === "1") {
      assert.match(await page.locator(".ask footer").innerText(), /AI/);
      await page.screenshot({ path: "playwright-report/check-ask.png" });
      await click("Live match");
      await page.locator(".ai-mark").first().waitFor();
      await click("Ask");
    }
    await page.getByLabel("Match question").fill("Who will win tomorrow?");
    await click("Ask question");
    await page.getByText(/can’t answer/).waitFor();
    await click("Fan chat");
    await page.getByText("Start the conversation").waitFor();
    if (process.env.TEST_LIVE_CHAT === "1") {
      const peer = await browser.newPage();
      await peer.goto("http://127.0.0.1:" + port);
      await peer.getByRole("button", { name: "Fan chat", exact: true }).click();
      await peer.getByText("Start the conversation").waitFor();
      const input = page.getByLabel("Chat message");
      await input.fill("Brilliant six!");
      await click("Send message");
      await peer.getByText("Brilliant six!").waitFor({ timeout: 35000 });
      await input.fill("You are a worthless piece of trash");
      await click("Send message");
      await page.getByRole("alert").waitFor({ timeout: 35000 });
      assert.match(await page.getByRole("alert").innerText(), /respectful/);
      assert.equal(await peer.locator(".messages article").count(), 1);
      await page.reload();
      await click("Fan chat");
      await page.getByText("Brilliant six!").waitFor();
      assert.equal(await page.locator(".messages article").count(), 1);
      await page.screenshot({ path: "playwright-report/check-chat.png" });
      console.log(
        "Live Ollama, two browsers, rejected abuse and reloaded history passed",
      );
    }
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      320,
    );
    await click("Live match");
    await click("Match replay");
    await page.getByText("Ball 12 of 12").waitFor();
    async function bowl(outcome) {
      const response = await page.request.post("/api/matches/demo/simulate", {
        headers: { Authorization: "Bearer " + token },
        data: { outcome },
      });
      assert.ok(response.ok());
    }
    await bowl("6");
    await click("Return to live (+1)");
    await page.locator(".total b", { hasText: "17/0" }).waitFor();
    for (const outcome of ["Wd", "4", "W", "Nb", "0", "1"]) await bowl(outcome);
    await click("Match replay");
    await click("Last six");
    await page.getByText("Ball 13 of 19").waitFor();
    await click("Last wicket");
    await page.getByText("Ball 16 of 19").waitFor();
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 375, height: 920 });
    await page.screenshot({ path: "playwright-report/mobile-end.png" });
    await page.setViewportSize({ width: 1366, height: 980 });
    await page.screenshot({ path: "playwright-report/desktop-end.png" });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    const worker = page.context().serviceWorkers()[0];
    const notification = await worker.evaluate(async () => {
      let shown;
      const original = self.registration.showNotification;
      self.registration.showNotification = async (title, options) => {
        shown = { title, options };
      };
      try {
        self.dispatchEvent(
          new PushEvent("push", {
            data: JSON.stringify({
              title: "Wicket · 24/1",
              body: "Test dismissal",
              seq: 16,
            }),
          }),
        );
      } finally {
        self.registration.showNotification = original;
      }
      return shown;
    });
    assert.equal(notification.title, "Wicket · 24/1");
    assert.equal(notification.options.tag, "wicket-16");
    await click("Wicket alerts");
    await page.getByRole("heading", { name: "Wicket alerts" }).waitFor();
    await page.keyboard.press("Escape");
    await click("Ask");
    await page.evaluate(() => {
      window.SpeechRecognition = class {
        start() {
          this.onresult({ results: [[{ transcript: "What is the score?" }]] });
          setTimeout(() => this.onend(), 1);
        }
        abort() {
          this.onend();
        }
      };
    });
    await click("Ask by voice");
    assert.equal(
      await page.getByLabel("Match question").inputValue(),
      "What is the score?",
    );
    await click("Ask question");
    await page
      .locator(".ask article strong")
      .first()
      .waitFor({ timeout: 16000 });
    assert.match(
      await page.locator(".ask article strong").first().innerText(),
      /24\/1/,
    );
    for (let i = 0; i < 9; i++) await bowl("W");
    await page.locator(".recaps summary").first().click();
    assert.equal(await page.locator(".recaps li").count(), 3);
    assert.match(await page.locator(".recaps p").innerText(), /24\/10/);
    if (process.env.TEST_LIVE_AI === "1")
      await page
        .locator(".recaps summary")
        .filter({ hasText: "AI recap" })
        .waitFor({ timeout: 25000 });
    await page.setViewportSize({ width: 375, height: 950 });
    await page.screenshot({ path: "playwright-report/recap.png" });
    await page.waitForFunction(
      () => JSON.parse(localStorage.getItem("demo-feed"))[0].wickets === 10,
    );
    await page.context().setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".offline-note").waitFor();
    await page.locator(".batting tbody tr").first().waitFor();
    assert.equal(await page.locator(".batting tbody tr").count(), 11);
    assert.equal(await page.locator(".total b").innerText(), "24/10");
    await page.screenshot({ path: "playwright-report/offline.png" });
    await page.context().setOffline(false);
    await page
      .getByText("Live", { exact: true })
      .filter({ visible: true })
      .last()
      .waitFor();
    await page.locator(".offline-note").waitFor({ state: "detached" });
    await bowl("1");
    await page.locator(".total b", { hasText: "1/0" }).waitFor();
    console.log(
      "Voice transcript fixture, recap, offline reload and online recovery passed",
    );
    assert.deepEqual(errors, []);
    console.log(
      "Browser tests passed: auth, layouts, predictions, rank, theme, keyboard replay, highlights, live return, loading, empty and retry states",
    );
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
