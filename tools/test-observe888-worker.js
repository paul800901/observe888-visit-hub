const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const siteRoot = path.join(__dirname, "..");
const rawBase = "https://raw.githubusercontent.com/paul800901/observe888-visit-hub/main";
const siteBase = "https://www.observe888.com";
const currentDirectories = [
  "/about", "/booking", "/comics", "/contact", "/data-deletion", "/east", "/east/line", "/faq",
  "/notes", "/notes/asymmetry-walking-load-overview", "/notes/bone-spur-observation",
  "/notes/butt-leg-numb-sciatica-observation", "/notes/carpal-tunnel-typing-hand-numb-observation",
  "/notes/disc-herniation-bending-leg-numb-observation", "/notes/hand-numbness-observation",
  "/notes/hand-wrist-forearm-overview", "/notes/hip-groin-walking-observation",
  "/notes/jaw-click-neck-breathing-observation", "/notes/knee-stairs-weight-bearing-observation",
  "/notes/low-back-butt-leg-overview", "/notes/lumbar-degeneration-observation",
  "/notes/neck-jaw-breathing-overview", "/notes/nerve-compression-observation",
  "/notes/one-side-walking-fatigue", "/notes/postpartum-pelvis-carrying-hip-observation",
  "/notes/scoliosis-shoulder-pelvis-walking-observation", "/notes/search-terms-overview",
  "/notes/shoulder-lift-frozen-observation", "/notes/shoulder-neck-stuck-observation",
  "/notes/sitting-low-back-soreness", "/notes/tennis-elbow-grip-forearm-observation",
  "/notes/tight-feet-observation", "/notes/wrist-thumb-overuse-observation", "/privacy",
  "/services/tainan-tuina", "/shorts", "/south", "/south/line", "/south/pricing", "/visit",
];

async function loadWorker() {
  const workerPath = path.join(siteRoot, "cloudflare", "observe888-legacy-redirects.js");
  const source = fs.readFileSync(workerPath, "utf8");
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
  return (await import(moduleUrl)).default;
}

function assertSecurityHeaders(response) {
  for (const header of [
    "Content-Security-Policy", "Permissions-Policy", "Referrer-Policy",
    "Strict-Transport-Security", "X-Content-Type-Options", "X-Frame-Options",
  ]) {
    assert.ok(response.headers.get(header), `missing ${header}`);
  }
  assert.equal(response.headers.get("Strict-Transport-Security"), "max-age=31536000; includeSubDomains");
  assert.equal(response.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(response.headers.get("X-Frame-Options"), "DENY");
  assert.doesNotMatch(response.headers.get("Content-Security-Policy"), /nominatim/i);
}

async function main() {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  const calls = [];
  const overrides = new Map();

  global.fetch = async (input, init = {}) => {
    const url = String(input);
    assert.ok(url.startsWith(`${rawBase}/`), `unexpected origin: ${url}`);
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "manual");
    assert.deepEqual(init.cf, { cacheEverything: true, cacheTtl: 300 });
    const sourcePath = url.slice(rawBase.length);
    calls.push({ sourcePath, init });

    const override = overrides.get(sourcePath);
    if (override && override.error) throw new Error("simulated upstream failure");
    if (override) {
      return new Response(override.body, {
        status: override.status,
        headers: { "Content-Type": "text/plain", "Cache-Control": "public, max-age=300" },
      });
    }

    const file = path.join(siteRoot, ...sourcePath.split("/").filter(Boolean));
    let body;
    try {
      if (fs.statSync(file).isFile()) body = fs.readFileSync(file);
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
    }
    return new Response(body === undefined ? "raw 404" : body, {
      status: body === undefined ? 404 : 200,
      headers: { "Content-Type": "text/plain", "Cache-Control": "public, max-age=300" },
    });
  };

  try {
    assert.equal(currentDirectories.length, 40);
    const query = "?utm_source=google&store=east&gclid=a%2Bb&dup=x&dup=y";
    for (const directory of currentDirectories) {
      calls.length = 0;
      const redirect = await worker.fetch(new Request(`${siteBase}${directory}${query}`));
      assert.equal(redirect.status, 301, directory);
      assert.equal(redirect.headers.get("Location"), `${siteBase}${directory}/${query}`);
      assertSecurityHeaders(redirect);
      assert.deepEqual(calls.map((call) => call.sourcePath), [directory, `${directory}/index.html`]);

      calls.length = 0;
      const page = await worker.fetch(new Request(`${siteBase}${directory}/${query}`));
      assert.equal(page.status, 200, directory);
      assert.equal(page.headers.get("Content-Type"), "text/html; charset=utf-8");
      assert.equal(page.headers.get("X-Observe-Origin"), "github-raw-main");
      assert.equal(page.headers.get("Cache-Control"), "public, max-age=300");
      assert.deepEqual(calls.map((call) => call.sourcePath), [`${directory}/index.html`]);
      assert.deepEqual(Buffer.from(await page.arrayBuffer()), fs.readFileSync(path.join(siteRoot, directory, "index.html")));
    }

    const headRedirect = await worker.fetch(new Request(`${siteBase}/south${query}`, { method: "HEAD" }));
    assert.equal(headRedirect.status, 301);
    assert.equal(headRedirect.headers.get("Location"), `${siteBase}/south/${query}`);
    assert.equal(await headRedirect.text(), "");

    const rootHead = await worker.fetch(new Request(`${siteBase}/`, { method: "HEAD" }));
    assert.equal(rootHead.status, 200);
    assert.equal(rootHead.headers.get("Content-Type"), "text/html; charset=utf-8");
    assert.equal(await rootHead.text(), "");
    assertSecurityHeaders(rootHead);

    for (const [file, contentType] of [
      ["/404.html", "text/html; charset=utf-8"],
      ["/google3b9430423206dc2c.html", "text/html; charset=utf-8"],
      ["/robots.txt", "text/plain; charset=utf-8"],
      ["/observe888-design-system.css", "text/css; charset=utf-8"],
      ["/assets/gmb/photo-refresh-2026-05-19/south/01-south-storefront-building.jpg", "image/jpeg"],
      ["/assets/gmb/photo-refresh-2026-05-19/south/02-south-storefront-front.jpg", "image/jpeg"],
    ]) {
      const response = await worker.fetch(new Request(`${siteBase}${file}${query}`));
      assert.equal(response.status, 200, file);
      assert.equal(response.headers.get("Content-Type"), contentType);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(siteRoot, file)));
    }

    overrides.set("/real-extensionless-file", { status: 200, body: "file" });
    const extensionlessFile = await worker.fetch(new Request(`${siteBase}/real-extensionless-file${query}`));
    assert.equal(extensionlessFile.status, 200);
    assert.equal(await extensionlessFile.text(), "file");
    overrides.delete("/real-extensionless-file");

    for (const missing of ["/does-not-exist", "/south/not-a-page", "/south123", "/missing.png"]) {
      const response = await worker.fetch(new Request(`${siteBase}${missing}${query}`));
      assert.equal(response.status, 404, missing);
      assert.equal(response.headers.get("Content-Type"), "text/html; charset=utf-8");
      assert.equal(response.headers.get("X-Observe-Origin"), "github-raw-main");
      assert.equal(response.headers.get("Cache-Control"), "public, max-age=300");
      assertSecurityHeaders(response);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(siteRoot, "404.html")));
    }

    const missingHead = await worker.fetch(new Request(`${siteBase}/does-not-exist`, { method: "HEAD" }));
    assert.equal(missingHead.status, 404);
    assert.equal(missingHead.headers.get("Content-Type"), "text/html; charset=utf-8");
    assert.equal(await missingHead.text(), "");

    const nestedMissing = await worker.fetch(new Request(`${siteBase}/nested/missing/page`));
    assert.equal(nestedMissing.status, 404);
    const errorPage = await nestedMissing.text();
    for (const match of errorPage.matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/gi)) {
      const reference = match[1];
      if (/^(?:#|https?:|data:|mailto:|tel:)/i.test(reference)) continue;
      assert.ok(/^\/(?!\/)/.test(reference), `404 reference is not root-relative: ${reference}`);
      const linkedResponse = await worker.fetch(new Request(new URL(reference, siteBase)));
      assert.equal(linkedResponse.status, 200, `404 reference is not available: ${reference}`);
    }

    for (const internal of [
      "/.gitignore", "/.gitattributes", "/.nojekyll", "/CNAME", "/_local/report.txt",
      "//tools/test.js", "/%2ftools/test.js", "/a/..//tools/test.js", "//cloudflare/worker.js",
      "/booking//priority-slots.json", "/assets//gmb/photo-refresh-2026-05-19/manifest.csv",
      "/AGENTS.md", "/README.md", "/tools", "/tools/test-observe888-worker.js",
      "/cloudflare/observe888-legacy-redirects.js", "/booking/priority-slots.json",
      "/assets/gmb/photo-refresh-2026-05-19/manifest.csv",
      "/assets/gmb/storefront-source-photos-2026-05-20/manifest.csv",
      "/assets/gmb/storefront-source-photos-2026-05-20/south/01-south-storefront-building-real.jpg",
      "/assets/gmb/photo-refresh-2026-05-19/north/01-north-storefront-night.jpg",
      "/assets/gmb/photo-refresh-2026-05-19/south/03-south-interior-entry.jpg",
      "/assets/gmb/photo-refresh-2026-05-19/south-contact-sheet.jpg",
      "/assets/gmb/south-single-30-40-card-148x100.png",
      "/assets/gmb/south-single-30-40-card-s0.png",
      "/assets/gmb/south-workstudio-card-148x100.png",
      "/assets/gmb/south-workstudio-card-s0.png",
      "/%41GENTS%2Emd", "/t%6Fols%2Ftest.js", "/t%6Fols%2Ftest%bad.js",
      "/%2574ools%252Ftest.js",
      "/assets%2Fgmb%2Fphoto-refresh-2026-05-19%2Fnorth%2F01-north-storefront-night.jpg",
    ]) {
      calls.length = 0;
      const response = await worker.fetch(new Request(`${siteBase}${internal}`));
      assert.equal(response.status, 404, internal);
      assert.deepEqual(calls.map((call) => call.sourcePath), ["/404.html"]);
      assertSecurityHeaders(response);
    }

    for (const allowed of [
      "/toolshed/allowed.js",
      "/assets/gmb/photo-refresh-2026-05-19-extra/test.jpg",
      "/.well-known/verification.txt",
    ]) {
      overrides.set(allowed, { status: 200, body: "public file" });
      const response = await worker.fetch(new Request(`${siteBase}${allowed}`));
      assert.equal(response.status, 200, allowed);
      assert.equal(await response.text(), "public file");
      overrides.delete(allowed);
    }

    const encodedPhoto = await worker.fetch(new Request(siteBase + "/assets/gmb/photo-refresh-2026-05-19/south/01-south-storefront%2dbuilding.jpg"));
    assert.equal(encodedPhoto.status, 200);
    assert.equal(encodedPhoto.headers.get("Content-Type"), "image/jpeg");

    overrides.set("/old.jpg", { status: 307, body: "redirect" });
    const redirectingFile = await worker.fetch(new Request(siteBase + "/old.jpg"));
    assert.equal(redirectingFile.status, 404);
    assert.equal(redirectingFile.headers.get("Location"), null);
    overrides.delete("/old.jpg");

    overrides.set("/404.html", { status: 503, body: "unavailable" });
    const noTemplate = await worker.fetch(new Request(`${siteBase}/missing-template-test`));
    assert.equal(noTemplate.status, 404);
    assert.equal(await noTemplate.text(), "raw 404");
    assert.equal(noTemplate.headers.get("Content-Type"), "text/plain");
    assertSecurityHeaders(noTemplate);

    overrides.set("/404.html", { error: true });
    const noTemplateForInternal = await worker.fetch(new Request(`${siteBase}/tools/test.js`));
    assert.equal(noTemplateForInternal.status, 404);
    assert.equal(await noTemplateForInternal.text(), "404: Not Found");
    assert.equal(noTemplateForInternal.headers.get("X-Observe-Origin"), null);
    overrides.delete("/404.html");

    overrides.set("/upstream-error", { status: 503, body: "upstream unavailable" });
    calls.length = 0;
    const upstreamError = await worker.fetch(new Request(`${siteBase}/upstream-error`));
    assert.equal(upstreamError.status, 503);
    assert.equal(await upstreamError.text(), "upstream unavailable");
    assert.deepEqual(calls.map((call) => call.sourcePath), ["/upstream-error"]);
    overrides.delete("/upstream-error");

    overrides.set("/directory-error/index.html", { status: 503, body: "index unavailable" });
    const indexError = await worker.fetch(new Request(`${siteBase}/directory-error`));
    assert.equal(indexError.status, 503);
    assert.equal(await indexError.text(), "index unavailable");
    overrides.delete("/directory-error/index.html");

    calls.length = 0;
    const apex = await worker.fetch(new Request(`http://observe888.com/south${query}`));
    assert.equal(apex.status, 301);
    assert.equal(apex.headers.get("Location"), `${siteBase}/south${query}`);
    assertSecurityHeaders(apex);
    assert.equal(calls.length, 0);

    for (const [source, target] of [
      ["//north/", "/visit/"], ["/%2fnorth//pricing/", "/south/pricing/"],
      ["//album/", "/notes/"], ["//observations/", "/notes/"], ["//paper/", "/notes/"],
      ["/news", "/notes/"], ["/news/", "/notes/"], ["/paper/promotions_index.php", "/visit/"],
      ["/index.php", "/"], ["/north", "/visit/"], ["/north/", "/visit/"],
      ["/north/index.html", "/visit/"], ["/north/pricing", "/south/pricing/"],
      ["/north/pricing/", "/south/pricing/"], ["/north/pricing/index.html", "/south/pricing/"],
      ["/products/car.php", "/services/tainan-tuina/"],
      ["/album", "/notes/"], ["/album/", "/notes/"], ["/album/index.html", "/notes/"],
      ["/observations", "/notes/"], ["/observations/", "/notes/"], ["/observations/index.html", "/notes/"],
      ["/news/old", "/notes/"], ["/paper", "/notes/"], ["/paper/", "/notes/"],
      ["/paper/index.html", "/notes/"],
      ["/unknown.php", "/visit/"],
    ]) {
      calls.length = 0;
      const response = await worker.fetch(new Request(`${siteBase}${source}?utm_source=google&private=drop&gclid=ok`));
      assert.equal(response.status, 301, source);
      assert.equal(response.headers.get("Location"), `${siteBase}${target}?utm_source=google&gclid=ok`);
      assert.equal(calls.length, 0);
      assertSecurityHeaders(response);
    }

    for (const [source, target] of [
      ["/paper/other_page.php?id=11272", "/about/"],
      ["/paper/other_page.php?id=0", "/visit/"],
      ["/paper/other_select_index.php?id=3718", "/south/pricing/"],
      ["/paper/other_select_index.php?id=0", "/visit/"],
    ]) {
      const response = await worker.fetch(new Request(`${siteBase}${source}&utm_medium=test`));
      assert.equal(response.status, 301);
      assert.equal(response.headers.get("Location"), `${siteBase}${target}?utm_medium=test`);
    }
  } finally {
    global.fetch = originalFetch;
  }

  console.log("Observe888 Worker tests passed (40 current directories, legacy, assets, errors and headers).");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
