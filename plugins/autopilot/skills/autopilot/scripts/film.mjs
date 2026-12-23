/**
 * Film a flow in a real browser, with captions, as an MP4 that plays on phones.
 *
 *   import { film } from "<this file>";
 *   await film({ url: "http://localhost:3000", out: "/tmp/demo.mp4" },
 *     async ({ page, caption, hold }) => {
 *       await caption("1. Sign up with a weak password");
 *       await page.getByLabel("Password").fill("Password12");
 *       await hold(2);
 *     });
 *
 * Options: url, out, width (390), height (844), scale (2), maxSeconds (120),
 * captionAt ("bottom" or "top"), hosts (extra hostnames the page may load from). `url` must be on this
 * machine, and every request to any other host is refused, so a wrong setting
 * cannot film, or write to, a live site. If the flow throws, no MP4 is written.
 *
 * Needs ffmpeg and Playwright (any install Node can resolve, NODE_PATH too).
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

function loadPlaywright() {
  for (const from of [path.join(process.cwd(), "x.js"), import.meta.url]) {
    for (const name of ["playwright", "playwright-core", "@playwright/test"]) {
      try {
        return createRequire(from)(name);
      } catch {}
    }
  }
  throw new Error("Playwright not found. Install it in a temp folder and point NODE_PATH at its node_modules.");
}

export async function film(options, flow) {
  const { url, out, width = 390, height = 844, scale = 2, maxSeconds = 120, captionAt = "bottom", hosts = [] } = options;
  if (!LOCAL.has(new URL(url).hostname)) throw new Error(`Refusing to film ${url}: not on this machine.`);
  if (spawnSync("ffmpeg", ["-version"]).status !== 0) throw new Error("ffmpeg not found.");

  const { chromium } = loadPlaywright();
  const dir = mkdtempSync(path.join(tmpdir(), "film-"));
  const browser = await chromium.launch();
  const blocked = new Set();
  try {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: scale,
      isMobile: width < 600,
      hasTouch: width < 600,
      reducedMotion: "no-preference",
    });
    await context.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (!/^https?:$/.test(u.protocol) || LOCAL.has(u.hostname) || hosts.includes(u.hostname)) return route.continue();
      blocked.add(u.hostname);
      return route.abort();
    });

    // The caption is redrawn after every page load, from the last text given.
    let text = "";
    const draw = (page) =>
      page
        .evaluate(([t, at]) => {
          let el = document.getElementById("film-caption");
          if (!el) {
            el = document.createElement("div");
            el.id = "film-caption";
            el.setAttribute("aria-hidden", "true");
            el.style.cssText =
              "position:fixed;left:8px;right:8px;z-index:2147483647;padding:10px 14px;border-radius:10px;background:rgba(17,17,17,.92);color:#fff;font:600 15px/1.35 system-ui,sans-serif;text-align:center;pointer-events:none";
            el.style[at] = "8px";
            document.documentElement.append(el);
          }
          el.textContent = t;
          el.style.display = t ? "" : "none";
        }, [text, captionAt === "top" ? "top" : "bottom"])
        .catch(() => {});

    const page = await context.newPage();
    page.on("load", () => draw(page));
    await page.goto(url, { waitUntil: "networkidle" });

    const frames = [];
    const cdp = await context.newCDPSession(page);
    cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
      const file = path.join(dir, `${String(frames.length).padStart(6, "0")}.jpg`);
      writeFileSync(file, Buffer.from(data, "base64"));
      frames.push({ file, at: metadata.timestamp });
      cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: 90,
      maxWidth: width * scale,
      maxHeight: height * scale,
    });

    const hold = (seconds) => page.waitForTimeout(seconds * 1000);
    const caption = async (t) => {
      text = t;
      await draw(page);
      await hold(1.2);
    };
    const started = Date.now();
    await flow({ page, caption, hold });
    await hold(1.5);
    await cdp.send("Page.stopScreencast");
    const seconds = (Date.now() - started) / 1000;
    if (seconds > maxSeconds) throw new Error(`The flow ran ${Math.round(seconds)}s; the limit is ${maxSeconds}s.`);
    if (!frames.length) throw new Error("The browser sent no frames.");

    // Frames arrive only when the page changes, so each is shown until the next.
    const end = frames[0].at + seconds;
    const list = frames.map((f, i) => {
      const next = i + 1 < frames.length ? frames[i + 1].at : Math.max(end, f.at + 0.5);
      return `file '${f.file}'\nduration ${Math.max(next - f.at, 0.001).toFixed(3)}`;
    });
    const listFile = path.join(dir, "frames.txt");
    writeFileSync(listFile, [...list, `file '${frames.at(-1).file}'`].join("\n"));
    const w = Math.round((width * scale) / 2) * 2;
    const h = Math.round((height * scale) / 2) * 2;
    const enc = spawnSync(
      "ffmpeg",
      ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", listFile,
        "-vf", `fps=30,scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-movflags", "+faststart", out],
      { encoding: "utf8" },
    );
    if (enc.status !== 0) throw new Error(`ffmpeg failed: ${enc.stderr}`);
    return { out, seconds: Math.round(seconds), blocked: [...blocked] };
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
