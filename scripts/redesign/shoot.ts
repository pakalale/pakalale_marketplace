/**
 * Screenshots a page at the redesign's widths, in light and dark, next to the
 * matching design PNGs, so each phase can be checked against the design.
 *
 *   npm run dev
 *   npx tsx scripts/redesign/shoot.ts /customer/orders 2-buying/Orders
 *   npx tsx scripts/redesign/shoot.ts /dev/components
 *
 * Uses the installed Google Chrome (playwright-core downloads no browser).
 * Every non-GET request is answered with an empty 204 here, so shooting a
 * page never writes to the shared database. Output goes to .redesign-shots/,
 * which is git-ignored; the design PNGs stay in design/ and are only linked.
 */
import { mkdirSync, existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const BASE = process.env.SHOOT_BASE_URL ?? "http://localhost:3000";
const WIDTHS = [360, 390, 768, 1280, 1440];
const THEMES = ["light", "dark"] as const;
const OUT = path.resolve(".redesign-shots");

const [route, screen] = process.argv.slice(2);
if (!route?.startsWith("/")) {
  console.error("Usage: npx tsx scripts/redesign/shoot.ts <route> [<group>/<Screen>]");
  process.exit(1);
}

const slug = route === "/" ? "home" : route.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-");

async function main() {
  mkdirSync(path.join(OUT, slug), { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  const rows: string[] = [];

  try {
    for (const theme of THEMES) {
      for (const width of WIDTHS) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
        // Set the saved preference before the page's theme script runs.
        await context.addInitScript((t) => localStorage.setItem("pakalale-theme", t), theme);
        await context.route("**/*", (r) =>
          r.request().method() === "GET" ? r.continue() : r.fulfill({ status: 204, body: "" })
        );
        const page = await context.newPage();
        await page.goto(BASE + route, { waitUntil: "networkidle" });
        await page.emulateMedia({ reducedMotion: "reduce" });
        // Full-page shots do not scroll, so lazy images below the fold would
        // stay blank: walk down the page once to load them.
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 100));
          }
          window.scrollTo(0, 0);
        });
        await page.waitForLoadState("networkidle");
        const file = `${width}-${theme}.png`;
        await page.screenshot({ path: path.join(OUT, slug, file), fullPage: true });
        await context.close();

        const device = width >= 1024 ? "desktop" : "phone";
        const design = screen ? path.resolve("design/screens", path.dirname(screen), "png", `${path.basename(screen)}-${device}-${theme}.png`) : null;
        rows.push(
          `<tr><th>${width} · ${theme}</th><td><img src="${slug}/${file}"></td>` +
            `<td>${design && existsSync(design) ? `<img src="file://${design}">` : "No design"}</td></tr>`
        );
        console.log(`shot ${slug}/${file}`);
      }
    }
  } finally {
    await browser.close();
  }

  const html = `<!doctype html><meta charset="utf-8"><title>${route}</title>
<style>body{font:14px system-ui;margin:24px}td{vertical-align:top;padding:8px}img{max-width:620px;border:1px solid #ccc}th{text-align:left;white-space:nowrap}</style>
<h1>${route}${screen ? ` vs ${screen}` : ""}</h1><table><tr><th></th><th>Built</th><th>Design</th></tr>${rows.join("")}</table>`;
  writeFileSync(path.join(OUT, `${slug}.html`), html);
  console.log(`report ${path.join(OUT, `${slug}.html`)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
