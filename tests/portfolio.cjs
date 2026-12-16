// With Playwright and axe-core installed, serve site/ at localhost:8001.
const pw = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const url = process.env.BASE_URL || "http://127.0.0.1:8001/";
const screens = [
  [320, 568],
  [375, 812],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
];
const failures = [];
async function test(engine) {
  const b = await pw[engine].launch(
      engine === "chromium" && process.env.CHROME_PATH
        ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] }
        : {},
    ),
    log = (...v) => console.log(engine, ...v);
  try {
    const ctx = await b.newContext({ reducedMotion: "reduce" });
    ctx.on("page", (page) => {
      page.on("pageerror", (e) => failures.push([engine, e.message]));
      page.on("console", (e) => {
        if (["warning", "error"].includes(e.type()))
          failures.push([engine, e.text().slice(0, 180)]);
      });
    });
    const p = await ctx.newPage();
    log(b.version());
    for (const slug of [
      "",
      "projects/sre/",
      "projects/league/",
      "projects/library/",
    ]) {
      await p.goto(url + slug);
      await p.waitForSelector("header select");
      await p.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(
          [...document.images]
            .filter((i) => i.hasAttribute("src"))
            .map((i) => {
              i.loading = "eager";
              return i.decode();
            }),
        );
      });
      assert.equal(await p.locator("h1").count(), 1);
      const art = await ctx.request.get(url + slug + "og.png");
      assert(art.ok());
      const bytes = await art.body();
      assert.equal(bytes.readUInt32BE(16), 1200);
      assert.equal(bytes.readUInt32BE(20), 630);
      for (const theme of ["light", "dark"]) {
        await p.selectOption("select", theme);
        for (let [width, height] of screens) {
          await p.setViewportSize({ width, height });
          const sizes = await p.evaluate(() => [
            document.documentElement.scrollWidth,
            document.querySelector(".outcomes")?.getBoundingClientRect().bottom,
          ]);
          if (sizes[0] > width + 1)
            failures.push([engine, slug, width, theme, ...sizes]);
          if (!slug && [390, 1024, 1440].includes(width) && sizes[1] > height)
            failures.push(["fold", engine, width, sizes[1]]);
          if (process.env.SHOTS && engine === "chromium" && !slug)
            await p.screenshot({
              path: process.env.SHOTS + "/" + width + theme + ".png",
            });
        }
        if (engine === "chromium") {
          await p.setViewportSize({ width: 390, height: 844 });
          await p.addScriptTag({
            path: require.resolve("axe-core/axe.min.js"),
          });
          const issues = await p.evaluate(async () =>
            (await axe.run()).violations.map((v) => [
              v.id,
              v.nodes.map((n) => n.target),
            ]),
          );
          if (issues.length) failures.push([slug, theme, issues]);
        }
      }
      log(slug || "home", "matrix complete");
      if (slug) {
        await p.evaluate(() =>
          Object.defineProperty(navigator, "clipboard", { value: undefined }),
        );
        await p.click("[data-copy]");
        assert.equal(
          await p.inputValue("input"),
          await p.getAttribute('link[rel="canonical"]', "href"),
        );
      }
      if (slug.includes("sre")) {
        await p.click('#player button:text-is("Next")');
        assert.match(await p.innerText("#player [role=status]"), /104s/);
        await p.click('#player button:text-is("Previous")');
        assert.match(await p.innerText("#player [role=status]"), /63s/);
        if (engine === "chromium" && process.env.SHOTS) {
          for (const id of ["benchmark", "incident"]) {
            await p.evaluate(
              (id) => document.getElementById(id).scrollIntoView(),
              id,
            );
            await p.screenshot({ path: process.env.SHOTS + "/" + id + ".png" });
          }
        }
        await p.emulateMedia({ reducedMotion: "no-preference" });
        await p.click('#player button:text-is("Replay")');
        await p.click('#player button:text-is("Pause")');
        await p.click('#player button:text-is("Resume")');
        await p.click('#player button:text-is("Restart")');
      } else if (slug) {
        await p.locator(".zoom").first().focus();
        await p.keyboard.press("Enter");
        await p.waitForSelector("dialog[open]");
        await p.keyboard.press("+");
        await p.keyboard.press("Escape");
        assert(
          await p
            .locator(".zoom")
            .first()
            .evaluate((n) => n === document.activeElement),
        );
      } else {
        await p.setViewportSize({ width: 390, height: 844 });
        await p.focus("summary");
        await p.keyboard.press("Enter");
        await p.keyboard.press("Escape");
        assert(!(await p.locator("details").evaluate((d) => d.open)));
        await p.reload();
        assert.equal(await p.inputValue("select"), "dark");
        await p.selectOption("select", "auto");
        if (engine === "chromium" && process.env.SHOTS)
          await p.pdf({ path: process.env.SHOTS + "/summary.pdf" });
        await p.click("#sre h3 a");
        await p.waitForSelector("#player");
        await p.goBack();
        await p.waitForSelector("header select");
        await p.goForward();
        await p.waitForSelector("#player");
        assert(p.url().endsWith("/projects/sre/"));
      }
    }
    for (const mode of ["disabled", "module", "blocked"]) {
      const fallback = await b.newPage({
        javaScriptEnabled: mode !== "disabled",
        viewport: { width: 320, height: 568 },
      });
      if (mode === "module")
        await fallback.route("**/site.js", (route) => route.abort());
      if (mode === "blocked")
        await fallback.addInitScript(() =>
          Object.defineProperty(window, "localStorage", {
            get() {
              throw Error("blocked");
            },
          }),
        );
      await fallback.goto(url);
      assert(await fallback.isVisible("#sre h3 a"));
      assert.equal(await fallback.isVisible("select"), mode === "blocked");
      await fallback.click("summary");
      assert(await fallback.isVisible("details nav"));
      await fallback.goto(url + "projects/sre/#incident");
      assert.equal(await fallback.locator(".events li:visible").count(), 4);
      if (engine === "chromium" && process.env.SHOTS && mode === "disabled")
        await fallback.screenshot({ path: process.env.SHOTS + "/static.png" });
      await fallback.close();
    }
    log("complete", JSON.stringify(failures));
  } finally {
    await b.close();
  }
}
(async () => {
  for (let e of process.argv.slice(2).length
    ? process.argv.slice(2)
    : ["chromium", "firefox", "webkit"])
    await test(e);
  assert.deepEqual(failures, []);
})();
