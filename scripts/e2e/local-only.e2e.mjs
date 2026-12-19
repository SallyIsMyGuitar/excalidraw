// End-to-end checks of a local-only build (`pnpm build:app:local-only`), as
// served from a sub path such as GitHub Pages' `/<repo>/`:
//
//   VITE_APP_BASE_PATH=/excalidraw/ pnpm build:app:local-only
//   E2E_BASE_PATH=/excalidraw/ pnpm test:e2e:local-only
//
// E2E_BUILD_DIR (default `excalidraw-app/build`) and E2E_BASE_PATH (default
// `/`) say what to serve where. Needs Playwright's Chromium
// (`pnpm exec playwright install chromium`) or E2E_CHROMIUM_PATH.

import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { after, afterEach, before, describe, test } from "node:test";
import assert from "node:assert/strict";

import { chromium } from "playwright";

const BUILD_DIR = path.resolve(
  process.env.E2E_BUILD_DIR || "excalidraw-app/build",
);
const BASE_PATH = `/${(process.env.E2E_BASE_PATH || "")
  .split("/")
  .filter(Boolean)
  .join("/")}/`.replace(/^\/\/$/, "/");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

/** serves BUILD_DIR under BASE_PATH, like GitHub Pages */
const startServer = () =>
  new Promise((resolve) => {
    const server = createServer((req, res) => {
      const { pathname } = new URL(req.url, "http://localhost");
      let file = null;
      if (pathname.startsWith(BASE_PATH)) {
        file = path.join(
          BUILD_DIR,
          decodeURIComponent(pathname.slice(BASE_PATH.length)),
        );
        if (!file.startsWith(BUILD_DIR)) {
          file = null;
        } else if (existsSync(file) && statSync(file).isDirectory()) {
          file = path.join(file, "index.html");
        }
      }
      if (!file || !existsSync(file)) {
        res.writeHead(404).end("not found");
        return;
      }
      res.writeHead(200, {
        "Content-Type":
          MIME_TYPES[path.extname(file)] || "application/octet-stream",
      });
      createReadStream(file).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });

describe(`local-only build at ${BASE_PATH}`, () => {
  let server;
  let browser;
  let context;
  let page;
  let appUrl;
  /** requests to any host but the app's own */
  const externalRequests = [];
  /** responses >= 400 and page errors */
  const failures = [];

  before(async () => {
    assert.ok(
      existsSync(path.join(BUILD_DIR, "index.html")),
      `no build in ${BUILD_DIR}`,
    );
    server = await startServer();
    appUrl = `http://127.0.0.1:${server.address().port}${BASE_PATH}`;
    browser = await chromium.launch({
      // a Chromium other than Playwright's own, if set
      executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
    });
    context = await browser.newContext({
      acceptDownloads: true,
      viewport: { width: 1400, height: 850 },
    });
    // save files through a download, not the native file picker
    await context.addInitScript(() => {
      delete window.showSaveFilePicker;
      delete window.showOpenFilePicker;
    });
    context.on("request", (request) => {
      const { protocol, host } = new URL(request.url());
      if (
        (protocol === "http:" || protocol === "https:") &&
        host !== new URL(appUrl).host
      ) {
        externalRequests.push(request.url());
      }
    });
    context.on("response", (response) => {
      if (response.status() >= 400) {
        failures.push(`${response.status()} ${response.url()}`);
      }
    });
    page = await context.newPage();
    page.on("pageerror", (error) => failures.push(`error: ${error.message}`));
    await page.goto(appUrl, { waitUntil: "networkidle" });
    await page.locator(".excalidraw").waitFor();
  });

  afterEach(async (t) => {
    if (process.env.E2E_SCREENSHOTS && page) {
      await page.screenshot({
        path: path.join(
          process.env.E2E_SCREENSHOTS,
          `${t.name.replace(/\W+/g, "-")}.png`,
        ),
      });
    }
  });

  after(async () => {
    await browser?.close();
    server?.close();
  });

  const openMainMenu = async () => {
    await page.getByTestId("main-menu-trigger").click();
    await page.locator(".main-menu").first().waitFor();
  };

  /** closes menus and dialogs */
  const closeMenus = async () => {
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("Escape");
    }
    await page.locator(".Dialog").waitFor({ state: "detached" });
  };

  const drawRectangle = async () => {
    await page.getByTestId("toolbar-rectangle").first().click();
    await page.mouse.move(400, 300);
    await page.mouse.down();
    await page.mouse.move(600, 450, { steps: 5 });
    await page.mouse.up();
  };

  const savedElementCount = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("excalidraw") || "[]").filter(
          (element) => !element.isDeleted,
        ).length,
    );

  test("runs under the base path, with its service worker", async () => {
    assert.equal(new URL(page.url()).pathname, BASE_PATH);
    const scopes = await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      return (await navigator.serviceWorker.getRegistrations()).map(
        (registration) => new URL(registration.scope).pathname,
      );
    });
    assert.deepEqual(scopes, [BASE_PATH]);
  });

  test("offers no cloud features", async () => {
    // welcome screen
    for (const text of ["Sign up", "Live collaboration", "Excalidraw+"]) {
      assert.equal(
        await page.locator(".welcome-screen-center").getByText(text).count(),
        0,
        `welcome screen shows "${text}"`,
      );
    }
    // top right
    assert.equal(await page.getByTestId("collab-button").count(), 0);

    await openMainMenu();
    const menu = page.locator(".main-menu").first();
    for (const text of [
      "Live collaboration",
      "Excalidraw+",
      "Sign up",
      "Sign in",
      "GitHub",
      "Follow us",
      "Discord",
    ]) {
      assert.equal(
        await menu.getByText(text, { exact: true }).count(),
        0,
        `main menu shows "${text}"`,
      );
    }
    await closeMenus();

    await page.keyboard.press("Control+/");
    const input = page.locator(".command-palette-dialog input");
    await input.waitFor();
    for (const query of [
      "collaboration",
      "shareable",
      "plus",
      "github",
      "discord",
      "youtube",
      "follow",
    ]) {
      await input.fill(query);
      assert.deepEqual(
        await page
          .locator(".command-palette-dialog .command-item")
          .allInnerTexts(),
        [],
        `command palette finds "${query}"`,
      );
    }
    await closeMenus();
  });

  test("keeps a drawing across reloads", async () => {
    await drawRectangle();
    await page.waitForFunction(
      () => JSON.parse(localStorage.getItem("excalidraw") || "[]").length > 0,
    );
    assert.equal(await savedElementCount(), 1);

    await page.reload({ waitUntil: "networkidle" });
    await page.locator(".excalidraw").waitFor();
    assert.equal(await savedElementCount(), 1);
  });

  test("doesn't offer to publish library items", async () => {
    await page.keyboard.press("Control+a");
    await page.mouse.click(500, 375, { button: "right" });
    await page.getByText("Add to library", { exact: true }).click();
    await page.locator(".default-sidebar-trigger").click();
    // the item, not the "add to library" placeholder before it
    const item = page.locator(".library-unit__active").last();
    await item.waitFor();
    await item
      .locator(".library-unit__dragger")
      .click({ modifiers: ["Shift"] });
    await page.locator(".library-actions-counter").waitFor();
    await page
      .locator(".library-menu-dropdown-container button")
      .first()
      .click();
    const menu = page.locator(".library-menu-dropdown-container");
    // the menu is open, with the actions on the selected item
    await page.getByTestId("lib-dropdown--export").waitFor();
    assert.equal(await menu.getByText("Rename or publish").count(), 0);
    await closeMenus();
  });

  test("exports PNG, SVG and .excalidraw files", async () => {
    await page.keyboard.press("Control+Shift+E");
    const dialog = page.locator(".Dialog");
    await dialog.waitFor();

    for (const type of ["PNG", "SVG"]) {
      await dialog.getByLabel(type, { exact: true }).check({ force: true });
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        dialog.getByRole("button", { name: `Export to ${type}` }).click(),
      ]);
      assert.match(
        download.suggestedFilename(),
        new RegExp(`\\.${type.toLowerCase()}$`),
      );
    }
    await closeMenus();

    await openMainMenu();
    await page.getByTestId("json-export-button").click();
    const saveDialog = page.locator(".Dialog");
    await saveDialog.waitFor();
    // no exporting to a shareable link
    assert.equal(await saveDialog.getByText("Shareable link").count(), 0);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      saveDialog.getByRole("button", { name: "Save to file" }).click(),
    ]);
    assert.match(download.suggestedFilename(), /\.excalidraw$/);
    await closeMenus();
  });

  test("ignores collaboration links", async () => {
    await page.goto(
      `${appUrl}#room=abcdefghijklmnopqrst,abcdefghijklmnopqrstuv`,
      { waitUntil: "networkidle" },
    );
    await page.reload({ waitUntil: "networkidle" });
    await page.locator(".excalidraw").waitFor();
    assert.equal(
      await page.locator(".excalidraw-app.is-collaborating").count(),
      0,
    );
    // clearing the canvas isn't offered while collaborating
    await openMainMenu();
    assert.equal(await page.getByTestId("clear-canvas-button").count(), 1);
    await closeMenus();
    assert.equal(await savedElementCount(), 1);
  });

  test("works offline", async () => {
    await context.setOffline(true);
    try {
      await page.goto(appUrl, { waitUntil: "load" });
      await page.locator(".excalidraw").waitFor();
      assert.equal(await savedElementCount(), 1);
    } finally {
      await context.setOffline(false);
    }
  });

  test("sends no requests to other hosts", () => {
    assert.deepEqual(externalRequests, []);
  });

  test("loads without errors", () => {
    assert.deepEqual(failures, []);
  });
});
