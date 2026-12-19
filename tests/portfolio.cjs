// Regression test for the portfolio.
// Needs Playwright and axe-core. Serve site/ first, for example:
//   cd site && python3 -m http.server 8001
// Then: node tests/portfolio.cjs [chromium|firefox|webkit ...]
const pw = require("playwright");
const assert = require("node:assert/strict");
const url = process.env.BASE_URL || "http://127.0.0.1:8001/";
const screens = [
  [320, 568],
  [375, 812],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
];
const pages = ["", "projects/sre/", "projects/league/", "projects/library/"];
const failures = [];

async function test(engine) {
  const b = await pw[engine].launch(
    engine === "chromium" && process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] }
      : {},
  );
  const log = (...v) => console.log(engine, ...v);
  try {
    const ctx = await b.newContext({ reducedMotion: "reduce" });
    ctx.on("page", (page) => {
      page.on("pageerror", (e) => failures.push([engine, e.message]));
      page.on("console", (e) => {
        if (["warning", "error"].includes(e.type())) failures.push([engine, e.text().slice(0, 180)]);
      });
    });
    const p = await ctx.newPage();
    log(b.version());

    for (const slug of pages) {
      await p.goto(url + slug);
      await p.evaluate(() => document.fonts.ready);
      assert.equal(await p.locator("h1").count(), 1, slug + " has one h1");
      const og = await ctx.request.get(url + slug + "og.png");
      assert(og.ok(), slug + " og.png");
      const bytes = await og.body();
      assert.equal(bytes.readUInt32BE(16), 1200);
      assert.equal(bytes.readUInt32BE(20), 630);
      for (const theme of ["light", "dark"]) {
        await p.evaluate((t) => {
          localStorage.setItem("theme", t);
          document.documentElement.dataset.theme = t;
        }, theme);
        for (const [width, height] of screens) {
          await p.setViewportSize({ width, height });
          await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          const sw = await p.evaluate(() => document.documentElement.scrollWidth);
          if (sw > width + 1) failures.push(["overflow", engine, slug, width, theme, sw]);
          if (!slug && width >= 1080) {
            // Name, GPA and résumé must be visible on the first screen.
            const fold = await p.evaluate(() =>
              [".gpa", ".side .btn.primary", "h1"].map((s) => document.querySelector(s).getBoundingClientRect().bottom),
            );
            if (fold.some((y) => y > height)) failures.push(["fold", engine, width, height, fold]);
          }
          if (process.env.SHOTS && engine === "chromium" && !slug)
            await p.screenshot({ path: `${process.env.SHOTS}/${width}${theme}.png` });
        }
        if (engine === "chromium") {
          await p.setViewportSize({ width: 390, height: 844 });
          await p.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
          const issues = await p.evaluate(async () =>
            (await axe.run()).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
          );
          if (issues.length) failures.push(["axe", slug, theme, issues]);
        }
      }
      log(slug || "home", "matrix complete");
    }

    // Home interactions
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.goto(url);
    await p.evaluate(() => localStorage.removeItem("theme"));
    await p.reload();
    // Theme toggle persists
    const toggle = p.locator(".side [data-theme-toggle]");
    const before = await p.evaluate(() => document.documentElement.classList.contains("is-dark"));
    await toggle.click();
    const after = await p.evaluate(() => document.documentElement.classList.contains("is-dark"));
    assert.notEqual(before, after, "theme toggles");
    await p.reload();
    assert.equal(await p.evaluate(() => document.documentElement.classList.contains("is-dark")), after, "theme persists");
    // Command palette: open, filter, Enter navigates
    await p.keyboard.press("Control+k");
    await p.waitForSelector("#palette[open]");
    await p.keyboard.type("educ");
    assert.equal(await p.locator("#pal-list button").count(), 1);
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => location.hash === "#education");
    assert(!(await p.locator("#palette").evaluate((d) => d.open)));
    await p.keyboard.press("/");
    await p.waitForSelector("#palette[open]");
    await p.keyboard.press("Escape");
    assert(!(await p.locator("#palette").evaluate((d) => d.open)));
    // Recorded run: replay, skip
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await p.reload();
    await p.locator("#run").scrollIntoViewIfNeeded();
    // It starts playing on its own once visible; the button skips to the end.
    await p.waitForFunction(() => document.querySelector("#run").dataset.state !== "done");
    await p.click("#run [data-replay]");
    assert.equal(await p.getAttribute("#run", "data-state"), "done");
    assert.equal(await p.locator("#run .run li:not(.on)").count(), 0);
    // Clicking again replays it.
    await p.click("#run [data-replay]");
    await p.waitForFunction(() => document.querySelector("#run").dataset.state !== "done");
    await p.waitForFunction(() => document.querySelector("#run").dataset.state === "done", null, { timeout: 25000 });
    // Race demo ends with exactly one loan
    await p.click("[data-race]");
    await p.waitForFunction(() => !document.querySelector("[data-race]").disabled, null, { timeout: 5000 });
    assert.equal(await p.locator(".cells .won").count(), 1);
    // Lightbox opens and returns focus
    await p.locator("a.zoom").first().focus();
    await p.keyboard.press("Enter");
    await p.waitForSelector("#lightbox[open]");
    await p.keyboard.press("Escape");
    assert(await p.locator("a.zoom").first().evaluate((n) => n === document.activeElement));
    // Case study link
    await p.click("#sre h3 a");
    await p.waitForURL(/projects\/sre\/$/);
    assert(await p.isVisible("#run2"));
    await p.goBack();
    await p.waitForSelector("#about");

    // Without JavaScript everything is readable and nothing interactive is shown
    for (const mode of ["disabled", "blocked"]) {
      const fb = await b.newPage({ javaScriptEnabled: mode !== "disabled", viewport: { width: 320, height: 568 } });
      if (mode === "blocked") await fb.route("**/site.js", (r) => r.abort());
      await fb.goto(url);
      assert(await fb.isVisible("#sre h3 a"));
      assert.equal(await fb.locator("#run .run li:visible").count(), 13);
      assert(!(await fb.isVisible("[data-palette]")));
      assert(!(await fb.isVisible("[data-replay]")));
      assert(await fb.isVisible(".cells .won"));
      await fb.close();
    }
    log("complete", JSON.stringify(failures));
  } finally {
    await b.close();
  }
}

(async () => {
  const engines = process.argv.slice(2).length ? process.argv.slice(2) : ["chromium", "firefox", "webkit"];
  for (const e of engines) await test(e);
  assert.deepEqual(failures, []);
})();
