const securityHeaders = {
  "Content-Security-Policy": [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "img-src 'self' https: data:",
    "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com https://static.cloudflareinsights.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://connect.facebook.net",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "connect-src 'self' https://script.google.com https://script.googleusercontent.com https://www.google-analytics.com https://analytics.google.com https://region1.google-analytics.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://ad.doubleclick.net https://www.google.com https://static.cloudflareinsights.com https://cloudflareinsights.com https://connect.facebook.net https://www.facebook.com",
    "frame-src https://www.google.com https://maps.google.com",
    "form-action 'self' https://docs.google.com https://liff.line.me https://line.me",
    "upgrade-insecure-requests",
  ].join("; "),
  "Permissions-Policy": "accelerometer=(), autoplay=(), camera=(), encrypted-media=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), geolocation=(self)",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);

  for (const [headerName, headerValue] of Object.entries(securityHeaders)) {
    headers.set(headerName, headerValue);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const githubRawBase =
  "https://raw.githubusercontent.com/paul800901/observe888-visit-hub/main";

const contentTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".gif", "image/gif"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".map", "application/json; charset=utf-8"],
  [".mp4", "video/mp4"],
  [".pdf", "application/pdf"],
  [".png", "image/png"],
  [".svg", "image/svg+xml; charset=utf-8"],
  [".txt", "text/plain; charset=utf-8"],
  [".webm", "video/webm"],
  [".webp", "image/webp"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
  [".xml", "application/xml; charset=utf-8"],
]);

function sourceCandidates(pathname) {
  if (pathname === "/") {
    return ["/index.html"];
  }

  if (pathname.endsWith("/")) {
    return [`${pathname}index.html`];
  }

  const lastSegment = pathname.slice(pathname.lastIndexOf("/") + 1);
  return lastSegment.includes(".")
    ? [pathname]
    : [pathname, `${pathname}/index.html`];
}

function contentTypeFor(pathname) {
  const filename = pathname.toLowerCase();
  const extensionIndex = filename.lastIndexOf(".");
  const extension = extensionIndex === -1 ? "" : filename.slice(extensionIndex);
  return contentTypes.get(extension);
}

// Use one path for access checks, legacy redirects and the upstream request.
function canonicalPath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (/[%\\\u0000-\u001f\u007f]/.test(decoded)) return null;
  const parts = decoded.split(/\/+/);
  if (parts.some((part) => part === "." || part === "..")) return null;
  return parts.map(encodeURIComponent).join("/");
}

function isInternalPath(path) {
  if (path.split("/").some((part) => part.startsWith(".") && part !== ".well-known")) return true;
  if (path.endsWith(".md") || path === "/cname" || path === "/booking/priority-slots.json") return true;
  if (["/tools", "/cloudflare", "/_local"].some((dir) => path === dir || path.startsWith(dir + "/"))) return true;
  if (/^\/assets\/gmb\/storefront-source-photos-2026-05-20(?:\/|$)/.test(path)) return true;
  if (/^\/assets\/gmb\/south-(single-30-40|workstudio)-card-(148x100|s0)\.png$/.test(path)) return true;
  if (/^\/assets\/gmb\/photo-refresh-2026-05-19(?:\/|$)/.test(path)) {
    const south = "/assets/gmb/photo-refresh-2026-05-19/south/";
    return path !== south + "01-south-storefront-building.jpg" &&
      path !== south + "02-south-storefront-front.jpg";
  }
  return false;
}

async function publishedResponse(request, upstreamResponse, sourcePath) {
  if (request.method === "HEAD") await upstreamResponse.body?.cancel();
  const headers = new Headers(upstreamResponse.headers);
  const contentType = sourcePath && contentTypeFor(sourcePath);
  if (contentType) {
    headers.set("Content-Type", contentType);
  }
  headers.set("X-Observe-Origin", "github-raw-main");

  return new Response(request.method === "HEAD" ? null : upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers,
  });
}

async function notFoundResponse(request, originalResponse) {
  try {
    const page = await fetch(`${githubRawBase}/404.html`, {
      cf: { cacheEverything: true, cacheTtl: 300 },
      method: "GET",
      redirect: "manual",
    });
    if (page.status === 200) {
      await originalResponse?.body?.cancel();
      if (request.method === "HEAD") await page.body?.cancel();
      const headers = new Headers(page.headers);
      headers.set("Content-Type", "text/html; charset=utf-8");
      headers.set("X-Observe-Origin", "github-raw-main");
      return new Response(request.method === "HEAD" ? null : page.body, {
        status: 404,
        headers,
      });
    }
    await page.body?.cancel();
  } catch {
    // Keep the original 404 if the custom page cannot be fetched.
  }

  if (originalResponse) {
    return publishedResponse(request, originalResponse);
  }
  return new Response(request.method === "HEAD" ? null : "404: Not Found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

async function fetchPublishedSource(request, pathname) {
  let upstreamResponse;
  let sourcePath;
  const candidates = sourceCandidates(pathname);

  for (const candidate of candidates) {
    sourcePath = candidate;
    upstreamResponse = await fetch(`${githubRawBase}${candidate}`, {
      cf: { cacheEverything: true, cacheTtl: 300 },
      method: "GET",
      redirect: "manual",
    });

    if (upstreamResponse.status >= 300 && upstreamResponse.status < 400) {
      await upstreamResponse.body?.cancel();
      return notFoundResponse(request);
    }
    if (upstreamResponse.status !== 404) {
      break;
    }
    if (candidate !== candidates.at(-1)) await upstreamResponse.body?.cancel();
  }

  if (upstreamResponse.status === 404) {
    return notFoundResponse(request, upstreamResponse);
  }

  if (candidates.length === 2 && sourcePath === candidates[1] && upstreamResponse.status === 200) {
    await upstreamResponse.body?.cancel();
    const target = new URL(request.url);
    target.pathname = pathname + "/";
    return Response.redirect(target.toString(), 301);
  }

  return publishedResponse(request, upstreamResponse, sourcePath);
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const pathname = canonicalPath(url.pathname);
    const path = pathname?.toLowerCase();

    if (url.hostname === "observe888.com") {
      url.protocol = "https:";
      url.hostname = "www.observe888.com";
      return withSecurityHeaders(Response.redirect(url.toString(), 301));
    }

    if (!path || isInternalPath(path)) {
      return withSecurityHeaders(await notFoundResponse(request));
    }

    const redirect = (targetPath) => {
      const target = new URL(targetPath, url.origin);
      const passthroughKeys = new Set(["gclid", "gbraid", "wbraid", "fbclid", "msclkid"]);

      for (const [key, value] of url.searchParams) {
        const lowerKey = key.toLowerCase();
        if (lowerKey.startsWith("utm_") || passthroughKeys.has(lowerKey)) {
          target.searchParams.append(key, value);
        }
      }

      return withSecurityHeaders(Response.redirect(target.toString(), 301));
    };

    if (path === "/index.php") {
      return redirect("/");
    }

    if (path === "/north" || path === "/north/" || path === "/north/index.html") {
      return redirect("/visit/");
    }

    if (
      path === "/north/pricing" ||
      path === "/north/pricing/" ||
      path === "/north/pricing/index.html"
    ) {
      return redirect("/south/pricing/");
    }

    if (path === "/products/car.php") {
      return redirect("/services/tainan-tuina/");
    }

    if (path === "/album" || path === "/album/" || path.startsWith("/album/")) {
      return redirect("/notes/");
    }

    if (path === "/observations" || path === "/observations/" || path.startsWith("/observations/")) {
      return redirect("/notes/");
    }

    if (path === "/news" || path === "/news/" || path.startsWith("/news/")) {
      return redirect("/notes/");
    }

    if (path === "/paper/other_page.php") {
      return redirect(url.searchParams.get("id") === "11272" ? "/about/" : "/visit/");
    }

    if (path === "/paper/other_select_index.php") {
      return redirect(url.searchParams.get("id") === "3718" ? "/south/pricing/" : "/visit/");
    }

    if (path === "/paper/promotions_index.php") {
      return redirect("/visit/");
    }

    if (path === "/paper" || path === "/paper/" || path.startsWith("/paper/")) {
      return redirect("/notes/");
    }

    if (path.endsWith(".php")) {
      return redirect("/visit/");
    }

    return withSecurityHeaders(await fetchPublishedSource(request, pathname));
  },
};
