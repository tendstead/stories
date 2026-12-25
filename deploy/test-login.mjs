import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const origin = "https://127.0.0.1:18443";
  const story = origin + "/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/index.html";
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 375, height: 720 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const p = await context.newPage();
  p.setDefaultTimeout(5000);
  await p.goto(story);
  assert.equal(await p.locator("input[type=password]").count(), 1);
  assert.equal(await p.locator("input[type=text]").count(), 0);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  const tab = await context.newPage();
  await tab.goto(origin + "/login");
  await tab.evaluate(() => navigator.clipboard.writeText("synthetic"));
  await p.bringToFront();
  await p.getByLabel("Passwort", { exact: true }).focus();
  await p.keyboard.press("Control+v");
  await p.getByText("Weiterlesen").click();
  await p.waitForURL(story);
  assert.equal((await p.locator("body").innerText()).trim(), "example");
  console.log("Password paste after tab switch returned to the original story");
} finally {
  await browser.close();
}
