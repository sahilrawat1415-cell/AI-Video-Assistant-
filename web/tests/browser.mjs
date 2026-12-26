import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 850 },
  });
  page.on("pageerror", (e) => console.log("error", e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 300));
  });
  page.on("response", (r) => {
    if (r.url().endsWith("/api/captions"))
      console.log("caption response", r.status());
  });
  const click = (label) =>
    page.getByRole("button", { name: label, exact: true }).click();
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    const path = join(tmpdir(), "ava-" + name + ".png");
    await page.screenshot({ path, fullPage: true });
    console.log(path);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  };
  await page.goto(process.argv[2] || "http://127.0.0.1:4173");
  await page.waitForSelector("h1");
  const resources = () =>
    page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map((entry) => new URL(entry.name).pathname),
    );
  assert(
    !(await resources()).some((path) =>
      /\/(speech|whisper|video-chat)-.*\.js$|\.wasm$/.test(path),
    ),
  );
  await shot("desktop");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("mobile");
  await page.locator(".sample").first().click();
  await click("Insights");
  await click("Transcript");
  await page.getByLabel("Search transcript").fill("countdown");
  assert((await page.locator(".segment").count()) > 0);
  await click("Chat");
  await page.route("**/api/chat", async (route) => {
    const body = route.request().postDataJSON();
    assert.equal(body.question, "How can I build confidence?");
    assert(body.passages.length > 0);
    assert.equal(body.key, undefined);
    await route.fulfill({
      json: { answer: "Start small and practise every day.", sources: [0] },
    });
  });
  await page.getByLabel("Question").fill("How can I build confidence?");
  await click("Ask");
  await page.locator(".answer").waitFor();
  assert((await resources()).some((path) => /\/video-chat-.*\.js$/.test(path)));
  assert(
    !(await resources()).some((path) =>
      /\/(speech|whisper)-.*\.js$|\.wasm$/.test(path),
    ),
  );
  assert.equal(
    await page.locator(".answer").innerText(),
    "Start small and practise every day.",
  );
  assert.equal(
    await page.locator("article .segment").first().isVisible(),
    false,
  );
  await page.locator("summary").click();
  assert(await page.locator("article .segment").first().isVisible());
  await page.unroute("**/api/chat");
  await page.route("**/api/chat", (route) =>
    route.fulfill({ status: 429, json: { error: "limit" } }),
  );
  await page.getByLabel("Question").fill("Can you give an example?");
  await click("Ask");
  await page.getByRole("alert").waitFor();
  assert.equal(
    await page.getByLabel("Question").inputValue(),
    "Can you give an example?",
  );
  assert.equal(await page.locator("article").count(), 1);
  await page.unroute("**/api/chat");
  await click("New analysis");
  await click("Paste transcript");
  await page
    .getByLabel("Transcript", { exact: true })
    .fill("[00:07] We decided to ship on Friday.");
  await click("Analyse video");
  await click("Insights");
  assert((await page.innerText("main")).includes("ship on Friday"));
  await page.reload();
  await click("Library");
  assert((await page.innerText("main")).includes("ship on Friday"));
  await click("Workspace");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page
    .getByLabel("YouTube URL")
    .fill("https://youtu.be/jNQXAC9IVRw?si=test");
  await click("Analyse video");
  await page.waitForSelector(".results,[role=alert]", { timeout: 42000 });
  console.log((await page.innerText("main")).slice(0, 200));
  await shot("result");
  await click("Transcript");
  assert((await page.locator(".segment a").count()) > 0);
  const link = page.locator(".segment a").last();
  const start = parseInt(
    new URL(await link.getAttribute("href")).searchParams.get("t"),
    10,
  );
  await link.click();
  const player = page.locator(".video-frame iframe");
  await player.waitFor();
  assert.equal(
    new URL(await player.getAttribute("src")).searchParams.get("start"),
    String(start),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const player = document.querySelector(".video-frame iframe");
    return (
      player &&
      player.clientWidth > 0 &&
      player.getAttribute("src").includes("start=")
    );
  });
  await shot("player");
  console.log("YouTube caption and player flow passed");
} finally {
  await browser.close();
}
